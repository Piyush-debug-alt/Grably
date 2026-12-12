const express = require('express');
const { Listing, Event } = require('./models');
const { sql } = require('./database');
const { authenticate, allow } = require('./auth');
const { publicListing, withdraw } = require('./listings');
const { mongoId } = require('./validation');

const admin = express.Router();
admin.use(authenticate, allow('admin'));

async function stats(excludeDemo = false) {
  const filters = excludeDemo ? { demo: { $ne: true } } : {};
  const [listings, orders, events] = await Promise.all([
    Listing.aggregate([{ $match: filters }, { $group: {
      _id: { type: '$type', audience: { $ifNull: ['$audience', 'people'] } }, count: { $sum: 1 },
    } }]),
    sql("SELECT listing_id, unit, quantity FROM orders WHERE status='collected'"),
    Event.countDocuments(filters),
  ]);
  const count = (type, audience) => listings.find(row => row._id.type === type && row._id.audience === audience)?.count || 0;
  const donations = count('donation', 'people');
  const sales = count('sale', 'people');
  // A collected SQL order counts once. Its Mongo listing retains its original type.
  const collectedListings = await Listing.find({ ...filters, _id: { $in: orders.map(order => order.listing_id) } }).select('type audience').lean();
  const shelterIds = new Set(collectedListings.filter(item => item.audience === 'animal_shelters').map(item => String(item._id)));
  let completed = orders;
  if (excludeDemo) {
    const listingIds = new Set(collectedListings.map(item => String(item._id)));
    completed = orders.filter(order => listingIds.has(order.listing_id));
  }
  const shelterOrders = completed.filter(order => shelterIds.has(order.listing_id));
  const peopleOrders = completed.filter(order => !shelterIds.has(order.listing_id));
  return {
    totalListings: donations + sales, donations, sales, completedCollections: peopleOrders.length,
    completedOrders: peopleOrders.length, totalEvents: events,
    completedDonations: collectedListings.filter(item => item.type === 'donation' && item.audience !== 'animal_shelters').length,
    completedSales: collectedListings.filter(item => item.type === 'sale').length,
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
  res.json(await stats(req.query.excludeDemo === '1'));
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
  await sql("UPDATE listing_reports SET status='removed' WHERE listing_id=? AND status='open'", [id]);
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

module.exports = { admin, impact };
