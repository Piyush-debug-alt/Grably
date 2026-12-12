const express = require('express');
const cron = require('node-cron');
const { Listing, Message } = require('./models');
const { sql, transaction, lockListing, cache, notify } = require('./database');
const { authenticate, listingOwner, customer } = require('./auth');
const { invalidate, listingTerms } = require('./listings');
const { fail, mongoId, sqlId } = require('./validation');

const router = express.Router();
router.use(authenticate, customer);

function checkAvailable(item) {
  if (!item || item.status !== 'available' || item.expiresAt <= new Date()) {
    fail(409, 'This listing is no longer available.');
  }
}

async function requestById(id, connection) {
  const [request] = await sql('SELECT * FROM requests WHERE id=?', [id], connection);
  if (!request) fail(404, 'Request not found.');
  return request;
}

async function forRequest(id, work) {
  const request = await requestById(id);
  return transaction(async connection => {
    // Recheck the request after acquiring the listing lock shared by all decisions.
    await lockListing(connection, request.listing_id);
    const current = await requestById(id, connection);
    return work(current, connection);
  });
}

const listingStates = {
  approved: { next: 'reserved', from: ['available'] },
  collected: { next: 'collected', from: ['available', 'reserved', 'expired'] },
  expired: { next: 'expired', from: ['available', 'reserved'] },
  cancelled: { next: 'withdrawn', from: ['available', 'reserved', 'expired'] },
};

async function syncListing(id, fallbackStatus) {
  let status = fallbackStatus;
  try {
    await transaction(async connection => {
      await lockListing(connection, id);
      const [order] = await sql('SELECT status FROM orders WHERE listing_id=?', [id], connection);
      status = order?.status || fallbackStatus;
      const state = listingStates[status];
      await Listing.updateOne({ _id: id, status: { $in: state.from } }, { $set: { status: state.next } });
      if (order) await sql('UPDATE orders SET needs_sync=FALSE WHERE listing_id=?', [id], connection);
    });
  } catch {
    console.warn('Listing status will be reconciled on the next expiry pass.');
  }
  await invalidate(id);
  if (status !== 'approved') await cache(client => client.del('grably:listing:expiry:' + id));
}

const requestColumns = `SELECT r.id, r.listing_id AS listingId, r.listing_name AS listingName,
  r.status, r.created_at AS createdAt, owner.name AS ownerName, receiver.name AS receiverName,
  o.id AS orderId, o.status AS orderStatus, o.approved_at AS approvedAt, o.collected_at AS collectedAt, o.quantity, o.unit,
  o.price AS orderPrice, o.audience AS orderAudience, o.listing_type AS orderType
  FROM requests r JOIN users owner ON owner.id=r.owner_id JOIN users receiver ON receiver.id=r.receiver_id
  LEFT JOIN orders o ON o.request_id=r.id`;

async function requestList(field, id) {
  const rows = await sql(requestColumns + ' WHERE ' + field + '=? ORDER BY r.created_at DESC', [id]);
  if (!rows.length) return rows;
  // Request cards need historical food details even when public discovery hides the listing.
  const listings = await Listing.find({ _id: { $in: rows.map(item => item.listingId) } })
    .select('area quantity unit expiresAt category type audience price imageUrl mediaHidden status pickupWindow').lean();
  const byId = new Map(listings.map(item => [String(item._id), item]));
  const now = new Date();
  return rows.map(({ orderStatus, orderPrice, orderAudience, orderType, ...row }) => {
    const item = byId.get(row.listingId);
    if (!item) {
      if (row.status === 'pending' || row.status === 'approved') row.status = 'cancelled';
      return row.orderId ? { ...row, listing: { type: orderType, audience: orderAudience, price: orderPrice, status: row.status } } : row;
    }
    let status = item.status;
    if (status !== 'withdrawn') {
      if (orderStatus === 'cancelled') status = 'withdrawn';
      else if (orderStatus === 'collected') status = 'collected';
      else if (item.expiresAt <= now) status = 'expired';
      else if (orderStatus === 'approved') status = 'reserved';
    }
    if (row.status === 'pending' || row.status === 'approved') {
      if (status === 'withdrawn') row.status = 'cancelled';
      if (status === 'expired') row.status = 'expired';
    }
    return {
      ...row, area: item.area, expiresAt: item.expiresAt, listingQuantity: item.quantity, listingUnit: item.unit,
      listing: {
        category: item.category, type: row.orderId ? orderType : item.type,
        audience: row.orderId ? orderAudience : item.audience || 'people',
        price: row.orderId && orderPrice != null ? Number(orderPrice) : row.orderId ? null : item.price, status,
        imageUrl: item.mediaHidden || status === 'withdrawn' ? null : item.imageUrl,
        pickupWindow: item.pickupWindow,
      },
    };
  });
}

function requestLink(id, incoming = false) {
  return (incoming ? '/incoming' : '/requests') + '#request-' + id;
}

router.get('/mine', async (req, res) => {
  res.json(await requestList('r.receiver_id', req.user.id));
});

router.get('/incoming', listingOwner, async (req, res) => {
  res.json(await requestList('r.owner_id', req.user.id));
});

router.get('/messages/recent', async (req, res) => {
  const id = req.user.id;
  const rows = await sql('SELECT id, listing_name FROM requests WHERE owner_id=? OR receiver_id=?', [id, id]);
  if (!rows.length) return res.json([]);
  const names = new Map(rows.map(row => [row.id, row.listing_name]));
  const messages = await Message.find({
    requestId: { $in: [...names.keys()] }, $or: [{ senderId: id }, { receiverId: id }],
  }).sort({ createdAt: -1 }).limit(5).select('requestId senderId text createdAt').lean();
  res.json(messages.map(message => ({
    id: String(message._id), requestId: message.requestId, name: names.get(message.requestId),
    text: message.text, sent: message.senderId === id, createdAt: message.createdAt,
  })));
});

router.post('/', async (req, res) => {
  const id = mongoId(req.body?.listingId);
  const requestId = await transaction(async connection => {
    await lockListing(connection, id);
    const item = await Listing.findById(id).select('+imageKey +pickupAddress +pickupPoint');
    checkAvailable(item);
    if (req.body.listingUpdatedAt && req.body.listingUpdatedAt !== item.updatedAt?.toISOString()) {
      fail(409, 'This listing was updated. Review the current details before requesting it.');
    }
    if (item.audience === 'animal_shelters') {
      if (req.user.role !== 'ngo' || req.user.ngoType !== 'animal_shelter') fail(403, 'Only animal shelter NGOs can request this donation.');
      if (req.body.suitabilityConfirmed !== true) fail(400, 'Confirm that your shelter has assessed the food for suitability.');
    }
    const [order] = await sql('SELECT id FROM orders WHERE listing_id=?', [id], connection);
    if (order) fail(409, 'This lot is already assigned.');
    if (item.ownerId === req.user.id) fail(400, 'You cannot request your own listing.');
    try {
      const result = await sql('INSERT INTO requests (listing_id, owner_id, receiver_id, listing_name, terms_hash) VALUES (?, ?, ?, ?, ?)',
        [id, item.ownerId, req.user.id, item.name, listingTerms(item)], connection);
      await notify(item.ownerId, 'New request for ' + item.name, requestLink(result.insertId, true), connection);
      return result.insertId;
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') fail(409, 'You already requested this listing.');
      throw error;
    }
  });
  res.status(201).json({ id: requestId, status: 'pending' });
});

router.post('/:id/approve', listingOwner, async (req, res) => {
  const id = sqlId(req.params.id);
  const listingId = await forRequest(id, async (request, connection) => {
    if (request.owner_id !== req.user.id) fail(404, 'Request not found.');
    const item = await Listing.findById(request.listing_id).select('+imageKey +pickupAddress +pickupPoint');
    if (!item || item.expiresAt <= new Date() || item.status === 'withdrawn') fail(409, 'This listing is no longer available.');
    if (request.status === 'approved') return request.listing_id;
    if (request.status !== 'pending') fail(409, 'Only pending requests can be approved.');
    checkAvailable(item);
    if (request.terms_hash !== listingTerms(item)) {
      fail(409, 'The original listing terms cannot be confirmed. Reject this request before proceeding.');
    }
    try {
      // The unique listing ID in orders is the final guard against double allocation.
      await sql(`INSERT INTO orders (request_id, listing_id, quantity, unit, price, listing_type, audience, demo, approved_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
        [id, request.listing_id, item.quantity, item.unit, item.price ?? null, item.type, item.audience || 'people', item.demo === true], connection);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') fail(409, 'This lot is already assigned.');
      throw error;
    }
    await sql("UPDATE requests SET status='approved' WHERE id=?", [id], connection);
    const rejected = await sql("SELECT id, receiver_id FROM requests WHERE listing_id=? AND status='pending'", [request.listing_id], connection);
    await sql("UPDATE requests SET status='rejected' WHERE listing_id=? AND status='pending'", [request.listing_id], connection);
    await notify(request.receiver_id, 'Request approved for ' + request.listing_name, requestLink(id), connection);
    for (const other of rejected) await notify(other.receiver_id, 'Another receiver was approved for ' + request.listing_name, requestLink(other.id), connection);
    return request.listing_id;
  });
  await syncListing(listingId, 'approved');
  res.json({ status: 'approved' });
});

router.post('/:id/reject', listingOwner, async (req, res) => {
  const id = sqlId(req.params.id);
  await forRequest(id, async (request, connection) => {
    if (request.owner_id !== req.user.id) fail(404, 'Request not found.');
    if (request.status !== 'pending') fail(409, 'Only pending requests can be rejected.');
    await sql("UPDATE requests SET status='rejected' WHERE id=?", [id], connection);
    await notify(request.receiver_id, 'Request declined for ' + request.listing_name, requestLink(id), connection);
  });
  res.json({ status: 'rejected' });
});

router.post('/:id/collect', async (req, res) => {
  const id = sqlId(req.params.id);
  const listingId = await forRequest(id, async (request, connection) => {
    if (![request.owner_id, request.receiver_id].includes(req.user.id)) fail(404, 'Request not found.');
    if (request.status === 'collected') return request.listing_id;
    if (request.status !== 'approved') fail(409, 'This request has no active approval.');
    const item = await Listing.findById(request.listing_id);
    if (!item || item.status === 'withdrawn' || item.expiresAt <= new Date()) fail(409, 'Expired or withdrawn food cannot be collected.');
    const order = await sql("UPDATE orders SET status='collected', needs_sync=TRUE, collected_at=UTC_TIMESTAMP() WHERE request_id=? AND status='approved'",
      [id], connection);
    if (!order.affectedRows) fail(409, 'This order is no longer active.');
    await sql("UPDATE requests SET status='collected' WHERE id=?", [id], connection);
    await notify(request.owner_id, 'Collection completed for ' + request.listing_name, requestLink(id, true), connection);
    await notify(request.receiver_id, 'Collection completed for ' + request.listing_name, requestLink(id), connection);
    return request.listing_id;
  });
  await syncListing(listingId, 'collected');
  res.json({ status: 'collected' });
});

router.get('/pickup/:listingId', async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const id = mongoId(req.params.listingId);
  const listing = await Listing.findById(id).select('+pickupAddress +pickupPoint');
  if (!listing) fail(404, 'Listing not found.');
  if (listing.ownerId !== req.user.id) {
    // Exact pickup details require a current approval for this receiver.
    const [order] = await sql(`SELECT o.id FROM orders o JOIN requests r ON r.id=o.request_id
      WHERE o.listing_id=? AND o.status='approved' AND r.status='approved' AND r.receiver_id=?`, [id, req.user.id]);
    if (!order || listing.status === 'withdrawn' || listing.expiresAt <= new Date()) fail(403, 'Pickup details require an active approval.');
  }
  const pickup = { pickupAddress: listing.pickupAddress };
  const point = listing.pickupPoint;
  if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180) {
    pickup.pickupPoint = { lat: point.lat, lng: point.lng };
  }
  res.json(pickup);
});

async function requestParticipant(id, userId) {
  const request = await requestById(sqlId(id));
  if (request.owner_id !== userId && request.receiver_id !== userId) fail(403, 'This chat belongs to the request participants.');
  return request;
}

async function conversationOpen(request) {
  if (!['pending', 'approved'].includes(request.status)) return false;
  return !!await Listing.exists({ _id: request.listing_id, status: { $in: ['available', 'reserved'] }, expiresAt: { $gt: new Date() } });
}

async function withOpenConversation(id, userId, work) {
  return forRequest(sqlId(id), async (request, connection) => {
    if (request.owner_id !== userId && request.receiver_id !== userId) fail(403, 'This chat belongs to the request participants.');
    if (!await conversationOpen(request)) fail(409, 'This conversation is closed. You can still read its messages.');
    return work(request, connection);
  });
}

async function reconcileOrders() {
  let cursor = 0;
  while (true) {
    const orders = await sql('SELECT id, listing_id, status FROM orders WHERE needs_sync=TRUE AND id>? ORDER BY id LIMIT 100', [cursor]);
    if (!orders.length) return;
    cursor = orders.at(-1).id;
    const listings = await Listing.find({ _id: { $in: orders.map(order => order.listing_id) } }).select('status').lean();
    const statuses = new Map(listings.map(item => [String(item._id), item.status]));
    for (const order of orders) {
      const current = statuses.get(order.listing_id);
      if (listingStates[order.status].from.includes(current)) await syncListing(order.listing_id, order.status);
      else await sql('UPDATE orders SET needs_sync=FALSE WHERE id=? AND status=?', [order.id, order.status]);
    }
  }
}

async function expireListings() {
  await sql('DELETE FROM revoked_sessions WHERE expires_at <= UTC_TIMESTAMP()');
  let cursor = '';
  while (true) {
    const open = await sql("SELECT DISTINCT listing_id FROM requests WHERE listing_id>? AND status IN ('pending','approved') ORDER BY listing_id LIMIT 100", [cursor]);
    if (!open.length) break;
    cursor = open.at(-1).listing_id;
    const withdrawn = await Listing.find({ _id: { $in: open.map(item => item.listing_id) }, status: 'withdrawn' }).select('_id');
    for (const item of withdrawn) {
      await transaction(async connection => {
        await lockListing(connection, item.id);
        await sql("UPDATE orders SET status='cancelled', needs_sync=FALSE WHERE listing_id=? AND status='approved'", [item.id], connection);
        await sql("UPDATE requests SET status='cancelled' WHERE listing_id=? AND status IN ('pending','approved')", [item.id], connection);
      });
    }
  }
  const due = Listing.find({ status: { $in: ['available', 'reserved'] }, expiresAt: { $lte: new Date() } }).select('_id').cursor({ batchSize: 100 });
  for await (const item of due) {
    const id = item.id;
    const status = await transaction(async connection => {
      await lockListing(connection, id);
      const current = await Listing.findById(id);
      if (!current || current.expiresAt > new Date() || !['available', 'reserved'].includes(current.status)) return null;
      const [order] = await sql('SELECT status FROM orders WHERE listing_id=?', [id], connection);
      if (order?.status === 'collected') return 'collected';
      const link = '/listings/manage?expired=' + id;
      const [already] = await sql('SELECT id FROM notifications WHERE user_id=? AND link=? LIMIT 1', [current.ownerId, link], connection);
      if (!already) await notify(current.ownerId, 'Your listing expired: ' + current.name, link, connection);
      const interested = await sql("SELECT receiver_id FROM requests WHERE listing_id=? AND status IN ('pending','approved')", [id], connection);
      for (const receiver of interested) await notify(receiver.receiver_id, 'Listing expired: ' + current.name, '/requests', connection);
      if (!already) {
        const saved = await sql('SELECT user_id FROM saved_listings WHERE listing_id=?', [id], connection);
        for (const user of saved) {
          if (user.user_id !== current.ownerId && !interested.some(receiver => receiver.receiver_id === user.user_id)) {
            await notify(user.user_id, 'Saved listing expired: ' + current.name, '/saved', connection);
          }
        }
      }
      await sql("UPDATE orders SET status='expired', needs_sync=TRUE WHERE listing_id=? AND status='approved'", [id], connection);
      await sql("UPDATE requests SET status='expired' WHERE listing_id=? AND status IN ('pending','approved')", [id], connection);
      return order?.status === 'cancelled' ? 'cancelled' : 'expired';
    });
    if (status) await syncListing(id, status);
  }
  await reconcileOrders();
}

function scheduleExpiry() {
  let running = false;
  cron.schedule('* * * * *', async () => {
    if (running) return;
    running = true;
    try {
      await expireListings();
    } catch {
      console.warn('Expiry check will retry in one minute.');
    } finally {
      running = false;
    }
  });
}

module.exports = { router, requestParticipant, conversationOpen, withOpenConversation, expireListings, scheduleExpiry };
