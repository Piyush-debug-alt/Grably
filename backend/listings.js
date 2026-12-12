const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, createHmac, randomUUID } = require('node:crypto');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { Listing, Event, categories, units, countUnits } = require('./models');
const { sql, transaction, lockListing, cache } = require('./database');
const { authenticate, listingOwner } = require('./auth');
const { fail, text, number, date, mongoId } = require('./validation');

const router = express.Router();
const mediaFolder = path.resolve(process.env.MEDIA_DIR || path.join(__dirname, 'media'));
const localMedia = (process.env.MEDIA_DRIVER || 'local') === 'local';
const upload = multer({ storage: multer.memoryStorage(), limits: {
  fileSize: 2 * 1024 * 1024, files: 1, fields: 24, fieldSize: 2048,
} }).single('photo');

function publicListing(item) {
  return {
    id: String(item._id), ownerId: item.ownerId, ownerName: item.ownerName, donorKind: item.donorKind,
    name: item.name, description: item.description, category: item.category, quantity: item.quantity,
    unit: item.unit, type: item.type, price: item.price, area: item.area, location: item.location,
    audience: item.audience || 'people', foodCondition: item.foodCondition, intendedAnimals: item.intendedAnimals,
    imageUrl: item.mediaHidden ? null : item.imageUrl, mediaHidden: item.mediaHidden,
    demo: item.demo === true,
    capturedAt: item.capturedAt, expiresAt: item.expiresAt,
    diet: item.diet, ingredients: item.ingredients, allergens: item.allergens,
    storage: item.storage, preparedAt: item.preparedAt, pickupWindow: item.pickupWindow,
    status: item.status, updatedAt: item.updatedAt, eventId: item.eventId,
  };
}

function requireFutureExpiry(expiresAt) {
  if (expiresAt <= new Date()) fail(400, 'Expiry must be in the future.');
}

function requireWholeQuantity(fields, existing) {
  if (fields.unit === existing?.unit && fields.quantity === existing.quantity) return;
  if (countUnits.includes(fields.unit) && !Number.isInteger(fields.quantity)) {
    fail(400, 'Enter a whole number for ' + fields.unit + '.');
  }
}

function listingTerms(item) {
  const fields = ['name', 'category', 'description', 'type', 'quantity', 'unit', 'price', 'foodCondition',
    'intendedAnimals', 'ingredients', 'diet', 'allergens', 'storage', 'preparedAt', 'expiresAt',
    'area', 'pickupAddress', 'pickupWindow', 'imageKey'];
  const values = fields.map(field => item[field] ?? '');
  values.push(item.audience || 'people', item.pickupPoint?.lat ?? '', item.pickupPoint?.lng ?? '');
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

function listingFields(input) {
  if (!categories.includes(input.category) || !units.includes(input.unit)) fail(400, 'Choose a category and quantity unit.');
  if (!['donation', 'sale'].includes(input.type)) fail(400, 'Choose donation or sale.');
  const quantity = number(input.quantity, 'quantity', 0.01, 100000);
  const price = input.type === 'sale' ? number(input.price, 'price', 0.01, 100000) : null;
  if (+quantity.toFixed(2) !== quantity || (price !== null && +price.toFixed(2) !== price)) {
    fail(400, 'Use up to two decimal places.');
  }
  const expiresAt = date(input.expiresAt, 'expiry date and time');
  requireFutureExpiry(expiresAt);
  const diet = input.diet || 'unspecified';
  if (!['unspecified', 'vegetarian', 'vegan', 'non-vegetarian'].includes(diet)) fail(400, 'Choose a valid food type.');
  const preparedAt = input.category === 'Cooked food' && input.preparedAt ? date(input.preparedAt, 'preparation time') : null;
  if (preparedAt && preparedAt > new Date()) fail(400, 'Preparation time cannot be in the future.');
  const audience = input.audience ?? 'people';
  if (!['people', 'animal_shelters'].includes(audience)) fail(400, 'Choose a donation audience.');
  const area = text(input.area, 'Public area', 100);
  const pickupAddress = text(input.pickupAddress, 'Pickup address', 250);
  const normalise = value => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const privateAddress = normalise(pickupAddress);
  if ((privateAddress && normalise(area).includes(privateAddress)) || /-?\d+\.\d+\s*[,;]\s*-?\d+\.\d+/.test(area)) {
    fail(400, 'Use a neighbourhood or town for the public area. Enter the exact address only in private pickup details.');
  }
  let shelterFields = {};
  if (audience === 'animal_shelters') {
    if (input.type !== 'donation') fail(400, 'Animal shelter listings must be free donations.');
    if (input.shelterFoodConfirmed !== 'yes') fail(400, 'Confirm the food is unexpired and shows no signs of spoilage.');
    shelterFields = {
      foodCondition: text(input.foodCondition, 'Food condition', 400),
      intendedAnimals: text(input.intendedAnimals, 'Intended animals', 150),
      ingredients: text(input.ingredients, 'Ingredients or product label', 400),
    };
  }
  return {
    name: text(input.name, 'Item name', 100),
    description: input.description === undefined || (typeof input.description === 'string' && !input.description.trim())
      ? '' : text(input.description, 'Description', 1000),
    category: input.category, quantity, unit: input.unit, type: input.type, price,
    area, pickupAddress, audience, expiresAt, diet, preparedAt,
    ingredients: input.ingredients ? text(input.ingredients, 'Ingredients', 400) : '',
    allergens: input.allergens ? text(input.allergens, 'Allergens', 250) : '',
    storage: input.storage ? text(input.storage, 'Storage instructions', 250) : '',
    pickupWindow: input.pickupWindow ? text(input.pickupWindow, 'Pickup window', 120) : '',
    ...shelterFields,
  };
}

function photoBuffer(file) {
  const bytes = file && file.buffer;
  if (!bytes || file.mimetype !== 'image/jpeg' || bytes.length < 8 ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
    fail(400, 'Capture a JPEG photo with the camera.');
  }
  // Keep only the image tables, frame and a single scan. Drop all APP and comment segments.
  const parts = [bytes.subarray(0, 2)];
  let offset = 2;
  let hasFrame = false;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length - 2) break;
    // Canvas JPEGs have a frame with dimensions before the first scan.
    if (marker >= 0xe0 && marker <= 0xef || marker === 0xfe) {
      offset = end;
      continue;
    }
    if (marker === 0xc0 || marker === 0xc1) {
      if (length < 11 || !bytes.readUInt16BE(offset + 5) || !bytes.readUInt16BE(offset + 7)) break;
      const components = bytes[offset + 9];
      if (!components || length !== 8 + 3 * components) break;
      hasFrame = true;
    }
    if (marker === 0xda) {
      const components = bytes[offset + 4];
      if (!hasFrame || !components || length !== 6 + 2 * components || end >= bytes.length - 2) break;
      // A camera JPEG has only stuffed bytes, restart markers and the final EOI after SOS.
      // Reject hidden segments, multiple scans and trailing payloads.
      for (let i = end; i < bytes.length - 1; i++) {
        if (bytes[i] !== 0xff) continue;
        const next = bytes[++i];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) continue;
        if (next === 0xd9 && i === bytes.length - 1) {
          parts.push(bytes.subarray(offset));
          return Buffer.concat(parts);
        }
        break;
      }
      break;
    }
    if (![0xc0, 0xc1, 0xc4, 0xdb, 0xdd].includes(marker)) break;
    parts.push(bytes.subarray(offset, end));
    offset = end;
  }
  fail(400, 'This JPEG cannot be used safely. Retake the photo with the in-app camera.');
}

function readPickupPoint(input) {
  if (input.pickupLat === undefined && input.pickupLng === undefined) return;
  return {
    lat: number(input.pickupLat, 'pickup latitude', -90, 90),
    lng: number(input.pickupLng, 'pickup longitude', -180, 180),
  };
}

function approximateLocation({ lat, lng }) {
  return { type: 'Point', coordinates: [Math.round(lng * 50) / 50, Math.round(lat * 50) / 50] };
}

async function capture(req) {
  const bytes = photoBuffer(req.file);
  const lat = number(req.body.lat, 'latitude', -90, 90);
  const lng = number(req.body.lng, 'longitude', -180, 180);
  const captureHash = createHmac('sha256', process.env.LOCATION_SECRET)
    .update(req.user.id + ':' + lat.toFixed(6) + ',' + lng.toFixed(6)).digest('hex');
  const publicCaptureArea = approximateLocation({ lat, lng });
  const capturedAt = new Date();
  if (localMedia) {
    const imageKey = randomUUID() + '.jpg';
    await fs.mkdir(mediaFolder, { recursive: true });
    await fs.writeFile(path.join(mediaFolder, imageKey), bytes, { flag: 'wx' });
    return { photo: { captureHash, capturedAt, imageKey, imageUrl: '/media/' + imageKey }, publicCaptureArea };
  }
  if (!process.env.CLOUDINARY_URL) fail(503, 'Photo storage is unavailable.');
  const result = await new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream({ folder: 'grably', resource_type: 'image', format: 'jpg' },
      (error, image) => error ? reject(error) : resolve(image)).end(bytes);
  }).catch(() => fail(502, 'Photo upload failed. Try again.'));
  return { photo: { captureHash, capturedAt, imageKey: result.public_id, imageUrl: result.secure_url }, publicCaptureArea };
}

async function removeMedia(key) {
  if (/^[a-f0-9-]{36}\.jpg$/.test(key)) {
    await fs.unlink(path.join(mediaFolder, key)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  } else {
    if (!process.env.CLOUDINARY_URL) throw new Error('Photo storage is unavailable.');
    const result = await cloudinary.uploader.destroy(key, { invalidate: true });
    if (!['ok', 'not found'].includes(result.result)) throw new Error('Media not removed.');
  }
}

function publicKey(id) {
  return 'grably:listing:public:' + id;
}

async function invalidate(id) {
  await cache(client => client.del(publicKey(id)));
}

async function rememberExpiry(item) {
  const ttl = item.expiresAt.getTime() - Date.now();
  if (ttl > 0) await cache(client => client.set('grably:listing:expiry:' + item.id, '1', { PX: ttl }));
}

router.get('/', async (req, res) => {
  const filters = { status: 'available', expiresAt: { $gt: new Date() } };
  const audience = req.query.audience ?? 'people';
  if (!['people', 'animal_shelters'].includes(audience)) fail(400, 'Choose a donation audience.');
  filters.audience = audience === 'animal_shelters' ? audience : { $ne: 'animal_shelters' };
  if (req.query.excludeDemo === '1') filters.demo = { $ne: true };
  const orders = await sql('SELECT listing_id FROM orders');
  if (orders.length) filters._id = { $nin: orders.map(order => order.listing_id) };
  if (req.query.category) {
    if (!categories.includes(req.query.category)) fail(400, 'Invalid category.');
    filters.category = req.query.category;
  }
  if (req.query.diet) {
    if (!['vegetarian', 'vegan', 'non-vegetarian', 'unspecified'].includes(req.query.diet)) fail(400, 'Invalid dietary preference.');
    filters.diet = req.query.diet;
  }
  if (req.query.area) {
    const area = text(req.query.area, 'Area', 80).replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
    filters.area = new RegExp(area, 'i');
  }
  if (req.query.expiresWithin !== undefined) {
    const hours = number(req.query.expiresWithin, 'expiry window', 1, 48);
    filters.expiresAt.$lte = new Date(Date.now() + hours * 60 * 60 * 1000);
  }
  if (req.query.type) {
    if (!['donation', 'sale'].includes(req.query.type)) fail(400, 'Invalid listing type.');
    filters.type = req.query.type;
  }
  if (req.query.minPrice || req.query.maxPrice) {
    const min = number(req.query.minPrice || 0, 'minimum price', 0, 100000);
    const max = number(req.query.maxPrice || 100000, 'maximum price', min, 100000);
    if (!filters.type) filters.type = 'sale';
    filters.price = { $gte: min, $lte: max };
  }
  if (req.query.q) {
    const keyword = text(req.query.q, 'Search', 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const search = new RegExp(keyword, 'i');
    filters.$or = [{ name: search }, { description: search }, { area: search }];
  }
  const nearby = req.query.lat !== undefined || req.query.lng !== undefined;
  if (nearby) {
    const lng = number(req.query.lng, 'longitude', -180, 180);
    const lat = number(req.query.lat, 'latitude', -90, 90);
    const km = number(req.query.km ?? 10, 'search radius', 1, 50);
    filters.location = { $near: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: km * 1000 } };
  }
  const page = number(req.query.page ?? 1, 'page', 1, 1000);
  if (!Number.isInteger(page)) fail(400, 'Enter a whole page number.');
  const perPage = 12;
  const sort = req.query.sort || (nearby ? 'distance' : 'newest');
  if (!['distance', 'newest', 'expiry', 'price'].includes(sort) || (sort === 'distance' && !nearby)) fail(400, 'Choose a valid sort.');
  const query = Listing.find(filters).skip((page - 1) * perPage).limit(perPage + 1);
  if (sort === 'newest') query.sort({ createdAt: -1, _id: -1 });
  if (sort === 'expiry') query.sort({ expiresAt: 1, _id: 1 });
  if (sort === 'price') query.sort({ price: 1, _id: 1 });
  const rows = await query.lean();
  res.json({
    listings: rows.slice(0, perPage).filter(item => item.expiresAt > new Date()).map(publicListing),
    hasNext: rows.length > perPage,
  });
});

router.get('/mine', authenticate, listingOwner, async (req, res) => {
  const rows = await Listing.find({ ownerId: req.user.id }).select('+pickupAddress').sort({ createdAt: -1 }).lean();
  const orders = await sql('SELECT o.listing_id, o.status FROM orders o JOIN requests r ON r.id=o.request_id WHERE r.owner_id=?',
    [req.user.id]);
  res.json(rows.map(item => {
    const order = orders.find(row => row.listing_id === String(item._id));
    const listing = publicListing(item);
    if (listing.status !== 'withdrawn' && order) listing.status = order.status === 'approved' ? 'reserved' : order.status;
    if (['available', 'reserved'].includes(listing.status) && item.expiresAt <= new Date()) listing.status = 'expired';
    return { ...listing, pickupAddress: item.pickupAddress };
  }));
});

router.get('/:id', async (req, res) => {
  const id = mongoId(req.params.id);
  const filters = { _id: id, status: 'available', expiresAt: { $gt: new Date() } };
  const [order] = await sql('SELECT id FROM orders WHERE listing_id=?', [id]);
  const meta = !order && await Listing.findOne(filters).select('expiresAt updatedAt').lean();
  if (!meta || meta.expiresAt <= new Date()) fail(404, 'Listing is no longer available.');
  const hit = await cache(async client => {
    const stored = await client.get(publicKey(id));
    return stored && JSON.parse(stored);
  });
  if (hit?.updatedAt === meta.updatedAt.toISOString() && meta.expiresAt > new Date()) return res.json(hit);
  const item = await Listing.findOne(filters).lean();
  if (!item || item.expiresAt <= new Date()) fail(404, 'Listing is no longer available.');
  const value = publicListing(item);
  const expiryTimer = await cache(client => client.pTTL('grably:listing:expiry:' + id));
  const ttl = Math.min(expiryTimer > 0 ? expiryTimer : 60000, 60000, item.expiresAt.getTime() - Date.now());
  if (ttl > 0) await cache(client => client.set(publicKey(id), JSON.stringify(value), { PX: ttl }));
  res.json(value);
});

router.post('/', authenticate, listingOwner, upload, async (req, res) => {
  const fields = listingFields(req.body || {});
  requireWholeQuantity(fields);
  const pickupPoint = readPickupPoint(req.body);
  let eventId;
  if (req.body.eventId) {
    if (fields.audience !== 'people') fail(400, 'Event leftover listings are donations for people.');
    eventId = mongoId(req.body.eventId);
    const event = await Event.findOne({ _id: eventId, organiserId: req.user.id, cancelled: false, endsAt: { $lte: new Date() } });
    if (!event || fields.type !== 'donation') fail(400, 'Leftover listings must be donations from one of your completed events.');
  }
  const { photo, publicCaptureArea } = await capture(req);
  let listing;
  try {
    requireFutureExpiry(fields.expiresAt);
    listing = await Listing.create({
      ...fields, ...photo, eventId, ownerId: req.user.id, ownerName: req.user.name,
      // Older clients submit an address only. Their capture area remains a public fallback.
      pickupPoint, location: pickupPoint ? approximateLocation(pickupPoint) : publicCaptureArea,
      donorKind: req.user.role === 'organiser' ? 'event organiser' : req.user.donorKind,
    });
  } catch (error) {
    await removeMedia(photo.imageKey).catch(() => console.warn('Could not clean up an unpublished photo.'));
    throw error;
  }
  await rememberExpiry(listing);
  res.status(201).json(publicListing(listing));
});

router.patch('/:id', authenticate, listingOwner, upload, async (req, res) => {
  const id = mongoId(req.params.id);
  const fields = listingFields(req.body || {});
  const pickupPoint = readPickupPoint(req.body);
  let photo;
  let oldKey;
  let listing;
  if (req.file) {
    const current = await Listing.findById(id).select('ownerId eventId status expiresAt');
    if (!current || current.ownerId !== req.user.id) fail(404, 'Listing not found.');
    if (current.status !== 'available' || current.expiresAt <= new Date()) fail(409, 'This listing can no longer be edited.');
    if (current.eventId && fields.type !== 'donation') fail(400, 'Event leftovers must be donated.');
    ({ photo } = await capture(req));
  }
  try {
    listing = await transaction(async connection => {
      await lockListing(connection, id);
      const item = await Listing.findById(id).select('+imageKey +pickupAddress +pickupPoint');
      if (!item || item.ownerId !== req.user.id) fail(404, 'Listing not found.');
      if ((item.audience || 'people') !== fields.audience) fail(400, 'The donation audience cannot change after publishing.');
      const [order] = await sql('SELECT id FROM orders WHERE listing_id=?', [id], connection);
      if (order || item.status !== 'available' || item.expiresAt <= new Date()) fail(409, 'This listing can no longer be edited.');
      if (item.eventId && fields.type !== 'donation') fail(400, 'Event leftovers must be donated.');
      requireFutureExpiry(fields.expiresAt);
      requireWholeQuantity(fields, item);
      oldKey = item.imageKey;
      const originalTerms = listingTerms(item);
      item.set({ ...fields, ...photo });
      if (pickupPoint) {
        item.pickupPoint = pickupPoint;
        item.location = approximateLocation(pickupPoint);
      }
      if (originalTerms !== listingTerms(item)) {
        const [pending] = await sql("SELECT id FROM requests WHERE listing_id=? AND status='pending' LIMIT 1", [id], connection);
        if (pending) fail(409, 'Reject pending requests in Incoming Requests before changing the listing details.');
      }
      return item.save();
    });
  } catch (error) {
    if (photo) {
      const saved = await Listing.exists({ _id: id, imageKey: photo.imageKey }).catch(() => true);
      if (!saved) await removeMedia(photo.imageKey).catch(() => console.warn('Could not clean up an unpublished photo.'));
    }
    throw error;
  }
  if (photo && oldKey) await removeMedia(oldKey).catch(() => console.warn('Could not remove a replaced photo.'));
  await invalidate(id);
  await rememberExpiry(listing);
  res.json(publicListing(listing));
});

async function withdraw(id, user, reportId) {
  let mediaKey;
  await transaction(async connection => {
    await lockListing(connection, id);
    const item = await Listing.findById(id).select('+imageKey +mediaRemoved');
    if (!item || (user.role !== 'admin' && item.ownerId !== user.id)) fail(404, 'Listing not found.');
    const [order] = await sql('SELECT status FROM orders WHERE listing_id=?', [id], connection);
    if (user.role !== 'admin' && order && order.status === 'approved') fail(409, 'An approved request is active.');
    if (user.role === 'admin' && reportId) {
      const report = await sql("UPDATE listing_reports SET status='removed' WHERE id=? AND listing_id=? AND status='open'",
        [reportId, id], connection);
      if (!report.affectedRows) fail(409, 'This report was already resolved.');
    }
    item.status = 'withdrawn';
    if (user.role === 'admin') {
      item.mediaHidden = true;
      if (!item.mediaRemoved) mediaKey = item.imageKey;
      if (!item.imageKey) item.mediaRemoved = true;
    }
    await item.save();
    await sql("UPDATE orders SET status='cancelled', needs_sync=FALSE WHERE listing_id=? AND status='approved'", [id], connection);
    await sql("UPDATE requests SET status='cancelled' WHERE listing_id=? AND status IN ('pending','approved')", [id], connection);
    if (user.role === 'admin') {
      await sql("UPDATE listing_reports SET status='removed' WHERE listing_id=? AND status='open'", [id], connection);
    }
  });
  await invalidate(id);
  await cache(client => client.del('grably:listing:expiry:' + id));
  if (mediaKey) {
    try {
      await removeMedia(mediaKey);
      await Listing.updateOne({ _id: id, imageKey: mediaKey }, { $set: { mediaRemoved: true } });
    } catch {
      fail(502, 'Listing disabled. Media removal is pending. Retry moderation.');
    }
  }
}

router.delete('/:id', authenticate, listingOwner, async (req, res) => {
  await withdraw(mongoId(req.params.id), req.user);
  res.status(204).end();
});

module.exports = { router, publicListing, listingTerms, withdraw, invalidate, localMedia, mediaFolder };
