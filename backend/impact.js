const express = require('express');
const { Listing, Event } = require('./models');
const { sql } = require('./database');
const { authenticate, allow } = require('./auth');
const { publicListing, withdraw } = require('./listings');
const { mongoId } = require('./validation');

const admin = express.Router();
admin.use(authenticate, allow('admin'));

async function stats() {
  const [listings, orders, events] = await Promise.all([
    Listing.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
    sql("SELECT unit, SUM(quantity) AS quantity, COUNT(*) AS count FROM orders WHERE status='collected' GROUP BY unit"),
    Event.countDocuments(),
  ]);
  const donations = listings.find(row => row._id === 'donation')?.count || 0;
  const sales = listings.find(row => row._id === 'sale')?.count || 0;
  const completed = orders.reduce((total, row) => total + Number(row.count), 0);
  return {
    totalListings: donations + sales, donations, sales, completedCollections: completed,
    completedOrders: completed, totalEvents: events,
    quantities: orders.map(row => ({ unit: row.unit, quantity: Number(row.quantity) })),
  };
}

async function impact(req, res) {
  res.json(await stats());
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
