const express = require('express');
const { Event } = require('./models');
const { authenticate, allow, customer, userFromCookie } = require('./auth');
const { fail, text, date, number, mongoId } = require('./validation');
const { sql, transaction, notify } = require('./database');

const router = express.Router();
const organisers = allow('organiser');

function publicEvent(item, userId) {
  const joined = item.participants.includes(userId);
  return {
    id: String(item._id), organiserId: item.organiserId, organiserName: item.organiserName, name: item.name, description: item.description,
    area: item.area, startsAt: item.startsAt, endsAt: item.endsAt, maxSeats: item.maxSeats,
    remainingSeats: item.maxSeats - item.participants.length, cancelled: item.cancelled,
    joined, joinedCount: item.participants.length,
    ...(userId != null && (userId === item.organiserId || joined) ? { venue: item.venue } : {}),
  };
}

function eventFields(body) {
  const startsAt = date(body.startsAt, 'start date');
  const endsAt = date(body.endsAt, 'end date');
  const maxSeats = number(body.maxSeats, 'seat limit', 1, 10000);
  if (startsAt <= new Date() || endsAt <= startsAt) fail(400, 'Use a future start and a later end time.');
  if (!Number.isInteger(maxSeats)) fail(400, 'Use a whole number of seats.');
  return {
    name: text(body.name, 'Event name', 100), description: text(body.description, 'Description', 1000),
    area: text(body.area, 'Area', 100), startsAt, endsAt, maxSeats,
    ...(body.venue === undefined ? {} : { venue: text(body.venue, 'Venue address', 250) }),
  };
}

async function viewer(req) {
  if (!req.headers.cookie) return;
  try {
    return await userFromCookie(req.headers.cookie);
  } catch (error) {
    if (error.status !== 401) throw error;
  }
}

router.get('/', async (req, res) => {
  const user = await viewer(req);
  const filters = { cancelled: false, endsAt: { $gt: new Date() } };
  if (req.query.excludeDemo === '1') filters.demo = { $ne: true };
  const events = await Event.find(filters).sort({ startsAt: 1 }).limit(100).lean();
  res.json(events.map(item => publicEvent(item, user?.id)));
});

router.get('/mine', authenticate, organisers, async (req, res) => {
  const events = await Event.find({ organiserId: req.user.id }).sort({ startsAt: -1 }).lean();
  res.json(events.map(item => publicEvent(item, req.user.id)));
});

router.get('/joined', authenticate, customer, async (req, res) => {
  const events = await Event.find({ participants: req.user.id }).sort({ startsAt: -1 }).limit(100).lean();
  res.json(events.map(item => publicEvent(item, req.user.id)));
});

router.get('/:id', async (req, res) => {
  const item = await Event.findById(mongoId(req.params.id)).lean();
  if (!item) fail(404, 'Event not found.');
  const user = await viewer(req);
  if (item.cancelled && item.organiserId !== user?.id && !item.participants.includes(user?.id)) fail(404, 'Event not found.');
  if (!item.organiserName) {
    const [organiser] = await sql('SELECT name FROM users WHERE id=?', [item.organiserId]);
    item.organiserName = organiser?.name;
  }
  res.json(publicEvent(item, user?.id));
});

async function notifyParticipants(item, action) {
  try {
    await transaction(async connection => {
      for (const userId of item.participants) {
        await notify(userId, item.name + ' was ' + action + '.', '/events/' + item.id, connection);
      }
    });
  } catch {
    console.warn('Could not send event notifications.');
  }
}

router.post('/', authenticate, organisers, async (req, res) => {
  const fields = eventFields(req.body || {});
  if (!fields.venue) fail(400, 'Enter a venue address.');
  const item = await Event.create({ ...fields, organiserId: req.user.id, organiserName: req.user.name });
  res.status(201).json(publicEvent(item, req.user.id));
});

router.patch('/:id', authenticate, organisers, async (req, res) => {
  const fields = eventFields(req.body || {});
  const item = await Event.findOneAndUpdate({
    _id: mongoId(req.params.id), organiserId: req.user.id, cancelled: false, startsAt: { $gt: new Date() },
    $expr: { $lte: [{ $size: '$participants' }, fields.maxSeats] },
  }, { $set: fields }, { returnDocument: 'before', runValidators: true });
  if (!item) fail(409, 'This event cannot be edited, or the seat limit is below the number already joined.');
  const changed = item.area !== fields.area || item.name !== fields.name || item.description !== fields.description ||
    +item.startsAt !== +fields.startsAt || +item.endsAt !== +fields.endsAt || item.maxSeats !== fields.maxSeats ||
    (fields.venue !== undefined && item.venue !== fields.venue);
  if (changed) await notifyParticipants(item, 'updated');
  res.json(publicEvent(await Event.findById(item.id), req.user.id));
});

router.delete('/:id', authenticate, organisers, async (req, res) => {
  const item = await Event.findOneAndUpdate({
    _id: mongoId(req.params.id), organiserId: req.user.id, cancelled: false, startsAt: { $gt: new Date() },
  }, { $set: { cancelled: true } });
  if (!item) fail(404, 'Upcoming event not found.');
  await notifyParticipants(item, 'cancelled');
  res.status(204).end();
});

router.post('/:id/join', authenticate, customer, async (req, res) => {
  // Ownership, availability, duplicates and capacity are checked in one atomic update.
  const item = await Event.findOneAndUpdate({
    _id: mongoId(req.params.id), organiserId: { $ne: req.user.id }, cancelled: false,
    startsAt: { $gt: new Date() }, participants: { $ne: req.user.id },
    $expr: { $lt: [{ $size: '$participants' }, '$maxSeats'] },
  }, { $addToSet: { participants: req.user.id } }, { returnDocument: 'after' });
  if (!item) fail(409, 'This event is full, unavailable, organised by you, or you already joined.');
  res.json(publicEvent(item, req.user.id));
});

module.exports = { router };
