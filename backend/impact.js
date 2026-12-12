const express = require('express');
const { Listing, Event } = require('./models');
const { sql } = require('./database');
const { authenticate, allow } = require('./auth');
const { publicListing, withdraw } = require('./listings');
const { mongoId } = require('./validation');

const admin = express.Router();
admin.use(authenticate, allow('admin'));

async function backfillOrderClassifications() {
  let cursor = 0;
  while (true) {
    const orders = await sql('SELECT id, listing_id FROM orders WHERE id>? AND (audience IS NULL OR listing_type IS NULL OR demo IS NULL) ORDER BY id LIMIT 100', [cursor]);
    if (!orders.length) return;
    cursor = orders.at(-1).id;
    const listings = await Listing.find({ _id: { $in: orders.map(order => order.listing_id) } }).select('type audience demo').lean();
    const byId = new Map(listings.map(item => [String(item._id), item]));
    for (const order of orders) {
      const item = byId.get(order.listing_id);
      if (!item) continue;
      await sql(`UPDATE orders SET audience=COALESCE(audience, ?), listing_type=COALESCE(listing_type, ?), demo=COALESCE(demo, ?)
        WHERE id=?`, [item.audience || 'people', item.type, item.demo === true, order.id]);
    }
  }
}

async function stats(excludeDemo = false, demoOnly = false) {
  const filters = demoOnly ? { demo: true } : excludeDemo ? { demo: { $ne: true } } : {};
  const [listings, orders, events] = await Promise.all([
    Listing.aggregate([{ $match: filters }, { $group: {
      _id: { type: '$type', audience: { $ifNull: ['$audience', 'people'] } }, count: { $sum: 1 },
    } }]),
    sql("SELECT audience, listing_type, demo, unit, quantity FROM orders WHERE status='collected'" +
      (demoOnly ? ' AND demo=TRUE' : excludeDemo ? ' AND (demo=FALSE OR demo IS NULL)' : '')),
    Event.countDocuments(filters),
  ]);
  const count = (type, audience) => listings.find(row => row._id.type === type && row._id.audience === audience)?.count || 0;
  const donations = count('donation', 'people');
  const sales = count('sale', 'people');
  const classified = orders.filter(order => order.audience && order.listing_type && order.demo != null);
  const shelterOrders = classified.filter(order => order.audience === 'animal_shelters');
  const peopleOrders = classified.filter(order => order.audience === 'people');
  return {
    totalListings: donations + sales, donations, sales, completedCollections: peopleOrders.length,
    completedOrders: peopleOrders.length, totalEvents: events,
    completedDonations: peopleOrders.filter(item => item.listing_type === 'donation').length,
    completedSales: peopleOrders.filter(item => item.listing_type === 'sale').length,
    unresolvedCollections: orders.length - classified.length,
    quantities: quantities(peopleOrders),
    animalShelters: { donations: count('donation', 'animal_shelters'), completedCollections: shelterOrders.length, quantities: quantities(shelterOrders) },
  };
}

function quantities(orders) {
  const totals = new Map();
  for (const order of orders) {
    totals.set(order.unit, (totals.get(order.unit) || 0) + Math.round(Number(order.quantity) * 100));
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([unit, quantity]) => ({ unit, quantity: quantity / 100 }));
}

async function impact(req, res) {
  res.json(await stats(req.query.excludeDemo === '1', req.query.demoOnly === '1'));
}

admin.get('/users', async (req, res) => {
  res.json(await sql('SELECT id, name, email, role, created_at AS createdAt FROM users ORDER BY id DESC'));
});
admin.get('/listings', async (req, res) => {
  const items = await Listing.find().select('+mediaRemoved').sort({ createdAt: -1 }).lean();
  res.json(items.map(item => ({ ...publicListing(item), mediaRemovalPending: !!item.mediaHidden && !item.mediaRemoved })));
});
admin.delete('/listings/:id', async (req, res) => {
  const id = mongoId(req.params.id);
  await withdraw(id, req.user);
  res.status(204).end();
});
admin.get('/stats', async (req, res) => {
  const [figures, [users], [reports], orders, upcoming] = await Promise.all([
    stats(),
    sql('SELECT COUNT(*) AS total FROM users'),
    sql("SELECT COUNT(DISTINCT listing_id) AS listings, COUNT(CASE WHEN status='open' THEN 1 END) AS pending FROM listing_reports"),
    sql('SELECT listing_id FROM orders'),
    Event.countDocuments({ cancelled: false, startsAt: { $gt: new Date() } }),
  ]);
  const active = await Listing.countDocuments({ status: 'available', expiresAt: { $gt: new Date() }, _id: { $nin: orders.map(order => order.listing_id) } });
  res.json({ ...figures, totalUsers: Number(users.total), activeListings: active,
    reportedListings: Number(reports.listings), openReports: Number(reports.pending), upcomingEvents: upcoming });
});

module.exports = { admin, impact, backfillOrderClassifications };
