const express = require('express');
const { Event, Listing } = require('./models');
const { sql, transaction, lockListing } = require('./database');
const { publicListing, withdraw } = require('./listings');
const { authenticate, allow, customer } = require('./auth');
const { fail, text, mongoId, sqlId } = require('./validation');

const router = express.Router();
const admins = allow('admin');
router.use(authenticate);

function optional(value, label, max) {
  return value === '' || value === undefined ? '' : text(value, label, max);
}

router.get('/profile', async (req, res) => {
  const [profile] = await sql('SELECT organisation, bio, area FROM profiles WHERE user_id=?', [req.user.id]);
  res.json({ ...req.user, ...profile });
});

router.patch('/profile', async (req, res) => {
  const { id } = req.user;
  const body = req.body || {};
  const name = text(body.name, 'Display name', 80);
  const organisation = ['donor', 'ngo', 'organiser'].includes(req.user.role) ? optional(body.organisation, 'Organisation', 100) : '';
  const bio = optional(body.bio, 'About you', 350);
  const area = optional(body.area, 'Service area', 100);
  await transaction(async connection => {
    await sql('UPDATE users SET name=? WHERE id=?', [name, id], connection);
    await sql('INSERT INTO profiles (user_id, organisation, bio, area) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE organisation=?, bio=?, area=?',
      [id, organisation, bio, area, organisation, bio, area], connection);
  });
  // This is a public display-name snapshot. The account remains the source of truth.
  await Listing.updateMany({ ownerId: id }, { $set: { ownerName: name } }).catch(() => console.warn('Could not refresh listing display names.'));
  await Event.updateMany({ organiserId: id }, { $set: { organiserName: name } }).catch(() => console.warn('Could not refresh event display names.'));
  res.json({ ...req.user, name, organisation, bio, area });
});

router.get('/saved', customer, async (req, res) => {
  const rows = await sql('SELECT listing_id FROM saved_listings WHERE user_id=? ORDER BY created_at DESC', [req.user.id]);
  const ids = rows.map(row => row.listing_id);
  if (!ids.length) return res.json([]);
  const items = await Listing.find({ _id: { $in: ids } }).lean();
  const orders = await sql('SELECT listing_id, status FROM orders WHERE listing_id IN (' + ids.map(() => '?').join(',') + ')', ids);
  const listingsById = new Map(items.map(item => [String(item._id), item]));
  const ordersByListing = new Map(orders.map(order => [order.listing_id, order]));
  const now = new Date();
  res.json(ids.map(id => {
    const item = listingsById.get(id);
    if (!item) return { id, name: 'Unavailable listing', status: 'unavailable' };
    const saved = publicListing(item);
    const order = ordersByListing.get(id);
    if (saved.status === 'withdrawn') return { id, name: saved.name, status: 'withdrawn' };
    if (saved.status === 'collected' || order?.status === 'collected') saved.status = 'collected';
    else if (item.expiresAt <= now || order?.status === 'expired') saved.status = 'expired';
    else if (order) saved.status = order.status === 'approved' ? 'reserved' : 'unavailable';
    return saved;
  }));
});

router.put('/saved/:id', customer, async (req, res) => {
  const id = mongoId(req.params.id);
  if (!await Listing.exists({ _id: id, status: { $ne: 'withdrawn' } })) fail(404, 'Listing not found.');
  await sql('INSERT IGNORE INTO saved_listings (user_id, listing_id) VALUES (?, ?)', [req.user.id, id]);
  res.status(204).end();
});

router.delete('/saved/:id', customer, async (req, res) => {
  await sql('DELETE FROM saved_listings WHERE user_id=? AND listing_id=?', [req.user.id, mongoId(req.params.id)]);
  res.status(204).end();
});

router.get('/notifications', async (req, res) => {
  const rows = await sql('SELECT id, message, link, read_at AS readAt, created_at AS createdAt FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50', [req.user.id]);
  const [count] = await sql('SELECT COUNT(*) AS unread FROM notifications WHERE user_id=? AND read_at IS NULL', [req.user.id]);
  res.json({ items: rows, unread: Number(count.unread) });
});

router.patch('/notifications/read', async (req, res) => {
  await sql('UPDATE notifications SET read_at=UTC_TIMESTAMP() WHERE user_id=? AND read_at IS NULL', [req.user.id]);
  res.status(204).end();
});

router.patch('/notifications/:id/read', async (req, res) => {
  await sql('UPDATE notifications SET read_at=UTC_TIMESTAMP() WHERE id=? AND user_id=? AND read_at IS NULL',
    [sqlId(req.params.id), req.user.id]);
  res.status(204).end();
});

router.post('/reports', async (req, res) => {
  const body = req.body || {};
  const id = mongoId(body.listingId);
  if (!['misleading', 'inappropriate', 'unsafe food', 'incorrect category', 'other'].includes(body.reason)) fail(400, 'Choose a report reason.');
  const item = await Listing.findById(id).select('ownerId status');
  if (!item || item.status === 'withdrawn') fail(404, 'Listing not found.');
  if (item.ownerId === req.user.id) fail(400, 'Withdraw your own listing from Manage listings.');
  const result = await sql('INSERT IGNORE INTO listing_reports (user_id, listing_id, reason, notes) VALUES (?, ?, ?, ?)',
    [req.user.id, id, body.reason, optional(body.notes, 'Notes', 350)]);
  if (!result.affectedRows) fail(409, 'You already reported this listing.');
  res.status(201).json({ id: result.insertId });
});

router.get('/reports', admins, async (req, res) => {
  const reports = await sql('SELECT id, listing_id AS listingId, reason, notes, status, created_at AS createdAt FROM listing_reports ORDER BY id DESC LIMIT 100');
  if (!reports.length) return res.json([]);
  const items = await Listing.find({ _id: { $in: reports.map(report => report.listingId) } }).select('name').lean();
  const names = new Map(items.map(item => [String(item._id), item.name]));
  res.json(reports.map(report => ({ ...report, listingName: names.get(report.listingId) })));
});

router.patch('/reports/:id', admins, async (req, res) => {
  const id = sqlId(req.params.id);
  const [report] = await sql('SELECT listing_id, status FROM listing_reports WHERE id=?', [id]);
  if (!report) fail(404, 'Report not found.');
  if (report.status !== 'open') fail(409, 'This report was already resolved.');
  if (req.body?.action === 'remove') {
    await withdraw(report.listing_id, req.user, id);
  } else if (req.body?.action === 'dismiss') {
    await transaction(async connection => {
      await lockListing(connection, report.listing_id);
      const result = await sql("UPDATE listing_reports SET status='dismissed' WHERE id=? AND status='open'", [id], connection);
      if (!result.affectedRows) fail(409, 'This report was already resolved.');
    });
  } else fail(400, 'Choose a moderation action.');
  res.status(204).end();
});

module.exports = router;
