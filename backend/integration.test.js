const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const mongoose = require('mongoose');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { createClient } = require('redis');
const { io } = require('socket.io-client');

const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==', 'base64');
const password = 'grably-test-account';
const mysqlSettings = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
};

function startServer(media, adminEmail) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: __dirname,
    env: {
      ...process.env, PORT: '0', HOST: '127.0.0.1', MEDIA_DRIVER: 'local', MEDIA_DIR: media,
      JWT_SECRET: 'integration-fixture-session-key-00001',
      LOCATION_SECRET: 'integration-fixture-location-key-00002',
      COOKIE_SECURE: 'false', TRUST_PROXY: 'false', PUBLIC_ORIGIN: 'http://127.0.0.1:5173',
      ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: password,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ready = new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Startup timed out. ' + output)), 15000);
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', data => {
        output += data.toString();
        const port = output.match(/Grably listening on port (\d+)/);
        if (port) {
          clearTimeout(timer);
          resolve('http://127.0.0.1:' + port[1]);
        }
      });
    }
    child.on('exit', () => { clearTimeout(timer); reject(new Error('Backend stopped. ' + output)); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
  });
  return { child, ready };
}

async function stopServer(server) {
  if (!server || server.child.exitCode !== null || server.child.signalCode !== null) return;
  const exited = once(server.child, 'exit');
  server.child.kill();
  await exited;
}

function photoForm(fields, image = jpeg) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (image) form.set('photo', new Blob([image], { type: 'image/jpeg' }), 'camera.jpg');
  return form;
}

test('Grably with MySQL and MongoDB', { timeout: 90000 }, async t => {
  assert.match(process.env.MYSQL_DATABASE || '', /_test$/, 'Use a dedicated MySQL database ending in _test.');
  assert.match(process.env.MONGO_URI || '', /\/[^/?]+_test(?:\?|$)/, 'Use a dedicated MongoDB database ending in _test.');
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'grably-integration-'));
  let server;
  let mysqlConnection;
  let redis;
  let base;
  const sockets = [];
  const prefix = 'test-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const adminEmail = prefix + '-admin@example.test';

  async function call(route, code, { method = 'GET', cookie, body, headers = {} } = {}) {
    const requestHeaders = { ...headers };
    if (cookie) requestHeaders.Cookie = cookie;
    if (body !== undefined && !(body instanceof FormData)) {
      requestHeaders['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await fetch(base + '/api' + route, { method, headers: requestHeaders, body });
    const raw = await response.text();
    if (code !== undefined) assert.equal(response.status, code, route + ' ' + raw);
    return { status: response.status, data: raw ? JSON.parse(raw) : null, headers: response.headers };
  }

  async function register(name, role, options = {}) {
    const email = prefix + '-' + name + '@example.test';
    const result = await call('/auth/register', 201, {
      method: 'POST', body: { name, email, password, role, ...options },
    });
    assert.match(result.headers.get('set-cookie'), /HttpOnly/i);
    return { ...result.data, cookie: result.headers.get('set-cookie').split(';')[0] };
  }

  function formFields(overrides = {}) {
    return {
      name: prefix + ' rice', description: 'Cooked rice', category: 'Cooked food', quantity: 3,
      unit: 'servings', type: 'donation', area: 'Sector 17', pickupAddress: 'Private fixture address',
      expiresAt: new Date(Date.now() + 3600000).toISOString(), lat: 30.71801, lng: 76.77411,
      ...overrides,
    };
  }

  function socket(cookie) {
    const client = io(base, {
      autoConnect: false, reconnection: false, transports: ['websocket'],
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    sockets.push(client);
    return client;
  }

  async function connectSocket(client, expected = 'connect') {
    const result = once(client, expected, { signal: AbortSignal.timeout(5000) });
    client.connect();
    return (await result)[0];
  }

  try {
    server = startServer(scratch, adminEmail);
    base = await server.ready;
    mysqlConnection = await mysql.createConnection(mysqlSettings);
    await mongoose.connect(process.env.MONGO_URI);
    const { Listing, Event, Message } = require('./models');
    let donor, receiver, ngo, organiser, admin, lot, request, expired, removedRequest, revokedCookie, persistedEvent, chatRequestId;

    await t.test('registration, password hashes, cookies and roles', async () => {
      await call('/health', 200);
      await call('/auth/me', 401);
      await call('/account/profile', 401);
      await call('/admin/users', 401);
      for (const fields of [{ email: 'invalid-address' }, { password: 'short' }, { name: ' ' }, { passwordConfirmation: 'Mismatch only' }]) {
        await call('/auth/register', 400, { method: 'POST', body: {
          name: 'Receiver', role: 'receiver', email: prefix + '@example.test', password, ...fields,
        } });
      }
      await call('/auth/register', 400, { method: 'POST', body: {
        name: 'Admin', role: 'admin', email: prefix + '@example.test', password,
      } });
      donor = await register('donor', 'donor', { donorKind: 'restaurant' });
      receiver = await register('receiver', 'receiver');
      ngo = await register('ngo', 'ngo');
      organiser = await register('organiser', 'organiser');
      await call('/auth/register', 409, { method: 'POST', body: {
        name: 'Duplicate', role: 'receiver', email: receiver.email, password,
      } });
      const [rows] = await mysqlConnection.execute('SELECT password_hash FROM users WHERE id=?', [donor.id]);
      assert.ok(await bcrypt.compare(password, rows[0].password_hash));
      assert.notEqual(rows[0].password_hash, password);
      await call('/auth/login', 401, { method: 'POST', body: { email: donor.email, password: 'wrong-password' } });
      const signedIn = await call('/auth/login', 200, { method: 'POST', body: { email: adminEmail, password } });
      assert.equal(signedIn.data.role, 'admin');
      admin = signedIn.headers.get('set-cookie').split(';')[0];
      const restored = await call('/auth/me', 200, { cookie: donor.cookie });
      assert.equal(restored.data.id, donor.id);
      assert.ok(restored.data.sessionExpiresAt > Date.now());
      assert.equal(restored.data.password_hash, undefined);
      const expiredToken = jwt.sign({}, 'integration-fixture-session-key-00001', {
        algorithm: 'HS256', issuer: 'grably', subject: String(donor.id), expiresIn: -1,
      });
      await call('/auth/me', 401, { cookie: 'grably_session=' + expiredToken });
      await call('/auth/logout', 403, { method: 'POST', cookie: donor.cookie, headers: { Origin: 'https://outside.example.test' } });
      revokedCookie = donor.cookie;
      const logout = await call('/auth/logout', 204, { method: 'POST', cookie: donor.cookie });
      assert.match(logout.headers.get('set-cookie'), /grably_session=;/);
      await call('/auth/me', 401, { cookie: donor.cookie });
      const donorLogin = await call('/auth/login', 200, { method: 'POST', body: { email: donor.email, password } });
      donor.cookie = donorLogin.headers.get('set-cookie').split(';')[0];
      await call('/admin/users', 403, { cookie: receiver.cookie });
    });

    await t.test('camera multipart, private fields, CRUD, search, pagination and nearby discovery', async () => {
      await call('/listings', 403, { method: 'POST', cookie: ngo.cookie, body: photoForm(formFields()) });
      await call('/listings', 400, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields(), null) });
      await call('/listings', 413, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields(), Buffer.alloc(2097153)) });
      const missingFrame = Buffer.from('ffd8ffda0008010100003f003fffd9', 'hex');
      await call('/listings', 400, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields(), missingFrame) });
      // EXIF/TIFF with a GPS IFD (latitude ref N and latitude 30°43′30″).
      const gpsExif = Buffer.from(
        '45786966000049492a0008000000010025880400010000001a00000000000000' +
        '020001000200020000004e00000002000500030000003800000000000000' +
        '1e000000010000002b000000010000001e00000001000000', 'hex');
      const app1 = Buffer.alloc(4);
      app1.writeUInt16BE(0xffe1);
      app1.writeUInt16BE(gpsExif.length + 2, 2);
      const metadata = Buffer.concat([app1, gpsExif]);
      const gpsPhoto = Buffer.concat([jpeg.subarray(0, 2), metadata, jpeg.subarray(2)]);
      const lateMetadata = Buffer.concat([jpeg.subarray(0, -2), metadata, jpeg.subarray(-2)]);
      await call('/listings', 400, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields(), lateMetadata) });
      for (const fields of [
        { lat: 91 }, { lng: -181 }, { quantity: -1 }, { quantity: '2 kg' },
        { pickupLat: 91, pickupLng: 76.77 }, { pickupLat: ' ', pickupLng: 76.77 }, { pickupLat: 30.72 },
        { type: 'sale', price: 0 }, { type: 'sale', price: '49.999' }, { expiresAt: new Date(0).toISOString() },
      ]) {
        await call('/listings', 400, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields(fields)) });
      }
      const startedAt = Date.now();
      lot = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields({
        capturedAt: '2000-01-01T00:00:00Z', captureHash: 'client-value', lat: 29, lng: 75,
        pickupLat: 30.71731, pickupLng: 76.77481, ownerId: receiver.id, ownerName: 'Spoofed owner',
      }), gpsPhoto) })).data;
      assert.equal(lot.pickupAddress, undefined);
      assert.equal(lot.pickupPoint, undefined);
      assert.equal(lot.ownerId, donor.id);
      assert.equal(lot.ownerName, donor.name);
      assert.equal(lot.captureHash, undefined);
      assert.equal(lot.price, null);
      assert.ok(Date.parse(lot.capturedAt) >= startedAt && Date.parse(lot.capturedAt) <= Date.now());
      assert.deepEqual(lot.location.coordinates, [76.78, 30.72]);
      const ownPickup = await call('/requests/pickup/' + lot.id, 200, { cookie: donor.cookie });
      assert.equal(ownPickup.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual(ownPickup.data.pickupPoint, { lat: 30.71731, lng: 76.77481 });
      assert.equal((await call('/listings/' + lot.id, 200)).data.pickupPoint, undefined);
      assert.equal((await call('/listings/mine', 200, { cookie: donor.cookie })).data.find(item => item.id === lot.id).pickupPoint, undefined);
      await call('/account/saved/' + lot.id, 204, { method: 'PUT', cookie: receiver.cookie });
      assert.equal((await call('/account/saved', 200, { cookie: receiver.cookie })).data.find(item => item.id === lot.id).pickupPoint, undefined);
      await call('/account/saved/' + lot.id, 204, { method: 'DELETE', cookie: receiver.cookie });
      const saved = await Listing.findById(lot.id).select('+captureHash').lean();
      assert.equal(saved.captureHash.length, 64);
      assert.ok(!('lat' in saved) && !('lng' in saved));
      const photo = await fetch(base + lot.imageUrl);
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get('content-type'), 'image/jpeg');
      const storedPhoto = Buffer.from(await photo.arrayBuffer());
      assert.ok(storedPhoto.length > 100);
      assert.equal(storedPhoto.includes(gpsExif), false);
      assert.equal(storedPhoto.includes(Buffer.from('Exif\0\0')), false);
      const query = '/listings?q=' + prefix + '&type=donation&category=Cooked%20food&lat=30.71801&lng=76.77411';
      const nearby = (await call(query + '&km=5', 200)).data.listings[0];
      assert.equal(nearby.id, lot.id);
      assert.equal(nearby.pickupAddress, undefined);
      assert.equal(nearby.pickupPoint, undefined);
      assert.equal(nearby.captureHash, undefined);
      await call(query + '&km=51', 400);
      assert.equal((await call(query + '&sort=expiry', 200)).data.listings[0].id, lot.id);
      assert.deepEqual((await call(query + '&page=2', 200)).data.listings, []);
      assert.deepEqual((await call('/listings?q=' + prefix + '&lat=0&lng=0', 200)).data.listings, []);
      await call('/listings/' + lot.id, 404, { method: 'PATCH', cookie: organiser.cookie, body: photoForm(formFields(), null) });
      const edited = await call('/listings/' + lot.id, 200, {
        method: 'PATCH', cookie: donor.cookie, body: photoForm(formFields({ name: prefix + ' edited rice' }), null),
      });
      assert.match(edited.data.name, /edited rice/);
      assert.equal(edited.data.capturedAt, lot.capturedAt);
      assert.equal(edited.data.imageUrl, lot.imageUrl);
      assert.equal((await Listing.findById(lot.id).select('+captureHash').lean()).captureHash, saved.captureHash);
      const replacement = (await call('/listings/' + lot.id, 200, {
        method: 'PATCH', cookie: donor.cookie, body: photoForm(formFields({ name: edited.data.name, lat: 30.73 })),
      })).data;
      assert.notEqual(replacement.imageUrl, lot.imageUrl);
      assert.ok(Date.parse(replacement.capturedAt) > Date.parse(lot.capturedAt));
      assert.notEqual((await Listing.findById(lot.id).select('+captureHash').lean()).captureHash, saved.captureHash);
      assert.deepEqual(replacement.location, lot.location);
      assert.deepEqual((await call('/requests/pickup/' + lot.id, 200, { cookie: donor.cookie })).data.pickupPoint, ownPickup.data.pickupPoint);
      assert.equal((await fetch(base + lot.imageUrl)).status, 404);
      assert.equal((await fetch(base + replacement.imageUrl)).status, 200);
      lot = replacement;
      const sale = photoForm(formFields({ type: 'sale', price: 75 }));
      const withdrawn = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: sale })).data;
      const sales = (await call('/listings?q=' + prefix + '&type=sale', 200)).data.listings;
      assert.equal(sales.find(item => item.id === withdrawn.id).price, 75);
      const conflicting = (await call('/listings?type=donation&minPrice=70&maxPrice=80', 200)).data.listings;
      assert.deepEqual(conflicting, []);
      await call('/listings/' + withdrawn.id, 204, { method: 'DELETE', cookie: donor.cookie });
      await call('/listings/' + withdrawn.id, 404);
    });

    await t.test('receiver can publish a sale and donor can request it', async () => {
      const name = prefix + ' surplus groceries';
      const { data: sale } = await call('/listings', 201, {
        method: 'POST', cookie: receiver.cookie, body: photoForm(formFields({ name, type: 'sale', price: 90, unit: 'kg' })),
      });
      const { data: discovery } = await call('/listings?q=' + encodeURIComponent(name) + '&type=sale', 200);
      assert.equal(discovery.listings.find(item => item.id === sale.id)?.price, 90);
      const { data: mine } = await call('/listings/mine', 200, { cookie: receiver.cookie });
      assert.ok(mine.some(item => item.id === sale.id));
      await call('/requests', 400, { method: 'POST', cookie: receiver.cookie, body: { listingId: sale.id } });
      await call('/requests', 201, { method: 'POST', cookie: organiser.cookie, body: { listingId: sale.id } });
      await call('/requests', 201, { method: 'POST', cookie: ngo.cookie, body: { listingId: sale.id } });
      const { data: request } = await call('/requests', 201, {
        method: 'POST', cookie: donor.cookie, body: { listingId: sale.id },
      });
      const { data: outgoing } = await call('/requests/mine', 200, { cookie: donor.cookie });
      const { data: incoming } = await call('/requests/incoming', 200, { cookie: receiver.cookie });
      assert.ok(outgoing.some(item => item.id === request.id));
      assert.ok(incoming.some(item => item.id === request.id));
      await call('/requests/pickup/' + sale.id, 403, { cookie: donor.cookie });
      await call('/requests/' + request.id + '/approve', 200, { method: 'POST', cookie: receiver.cookie });
      assert.deepEqual((await call('/requests/pickup/' + sale.id, 200, { cookie: donor.cookie })).data,
        { pickupAddress: 'Private fixture address' });
      assert.equal((await call('/impact', 200)).data.completedSales, 0);
      await call('/requests/' + request.id + '/collect', 200, { method: 'POST', cookie: donor.cookie });
      await call('/requests/' + request.id + '/collect', 200, { method: 'POST', cookie: donor.cookie });
    });

    await t.test('profile privacy, saved listings, discovery filters and moderation', async () => {
      await call('/account/saved', 401);
      const saved = '/account/saved/' + lot.id;
      for (let i = 0; i < 2; i++) await call(saved, 204, { method: 'PUT', cookie: receiver.cookie });
      const savedItems = (await call('/account/saved', 200, { cookie: receiver.cookie })).data;
      assert.deepEqual(savedItems.map(item => item.id), [lot.id]);
      assert.equal(savedItems[0].pickupAddress, undefined);
      assert.equal((await call('/account/saved', 200, { cookie: ngo.cookie })).data.length, 0);
      await call(saved, 204, { method: 'DELETE', cookie: receiver.cookie });
      const profile = (await call('/account/profile', 200, { method: 'PATCH', cookie: receiver.cookie,
        body: { name: receiver.name, bio: 'Fixture bio', area: 'Sector 17', role: 'admin' } })).data;
      assert.equal(profile.role, 'receiver');
      assert.equal((await call('/account/profile', 200, { cookie: receiver.cookie })).data.bio, 'Fixture bio');

      const offered = (await call('/listings', 201, {
        method: 'POST', cookie: donor.cookie, body: photoForm(formFields({
          name: prefix + ' sale lot', type: 'sale', price: 80, diet: 'vegan', ingredients: 'Rice',
          allergens: 'None declared', storage: 'Refrigerate', pickupWindow: 'Afternoon',
          preparedAt: new Date(Date.now() - 60000).toISOString(),
        })),
      })).data;
      assert.equal(offered.diet, 'vegan');
      assert.equal(offered.allergens, 'None declared');
      assert.equal(offered.pickupAddress, undefined);
      const filtered = (await call('/listings?q=' + prefix + '&minPrice=75&maxPrice=85&sort=price', 200)).data.listings;
      assert.deepEqual(filtered.map(item => item.id), [offered.id]);
      await call('/account/saved/' + offered.id, 204, { method: 'PUT', cookie: receiver.cookie });
      const report = { listingId: offered.id, reason: 'unsafe food' };
      const posted = (await call('/account/reports', 201, { method: 'POST', body: report, cookie: receiver.cookie })).data;
      await call('/account/reports', 409, { method: 'POST', body: report, cookie: receiver.cookie });
      await call('/account/reports', 403, { cookie: receiver.cookie });
      const reports = (await call('/account/reports', 200, { cookie: admin })).data;
      assert.equal(reports.find(item => item.id === posted.id).status, 'open');
      const dismiss = (await call('/account/reports', 201, { method: 'POST', body: report, cookie: ngo.cookie })).data;
      await call('/account/reports/' + dismiss.id, 403, { method: 'PATCH', body: { action: 'dismiss' }, cookie: receiver.cookie });
      await call('/account/reports/' + dismiss.id, 204, { method: 'PATCH', body: { action: 'dismiss' }, cookie: admin });
      await call('/listings/' + offered.id, 200);
      assert.equal((await call('/account/reports', 200, { cookie: admin })).data.find(item => item.id === dismiss.id).status, 'dismissed');
      await call('/account/reports/' + posted.id, 204, { method: 'PATCH', body: { action: 'remove' }, cookie: admin });
      await call('/listings/' + offered.id, 404);
      assert.equal((await fetch(base + offered.imageUrl)).status, 404);
      const media = await Listing.findById(offered.id).select('+mediaRemoved');
      assert.equal(media.mediaRemoved, true);
      assert.equal((await call('/account/saved', 200, { cookie: receiver.cookie })).data[0].status, 'withdrawn');
    });

    await t.test('live Redis detail cache, expiry timers and invalidation', { skip: process.env.TEST_REDIS !== 'true' }, async () => {
      assert.ok(process.env.REDIS_URL, 'Set REDIS_URL for the Redis subtest.');
      redis = createClient({ url: process.env.REDIS_URL, socket: { reconnectStrategy: false } });
      redis.on('error', () => {});
      await redis.connect();
      const key = 'grably:listing:public:' + lot.id;
      await call('/listings/' + lot.id, 200);
      const cached = await redis.get(key);
      assert.ok(cached);
      assert.equal(JSON.parse(cached).pickupAddress, undefined);
      assert.equal(JSON.parse(cached).pickupPoint, undefined);
      const ttl = await redis.pTTL(key);
      assert.ok(ttl > 0 && ttl <= 60000);
      await call('/listings/' + lot.id, 200);
      assert.ok(await redis.pTTL(key) <= ttl);
      assert.ok(await redis.pTTL('grably:listing:expiry:' + lot.id) > 0);
      lot = (await call('/listings/' + lot.id, 200, {
        method: 'PATCH', cookie: donor.cookie, body: photoForm(formFields({ name: prefix + ' updated cache' }), null),
      })).data;
      assert.equal(await redis.get(key), null);
      assert.match((await call('/listings/' + lot.id, 200)).data.name, /updated cache/);
      const short = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie,
        body: photoForm(formFields({ expiresAt: new Date(Date.now() + 2500).toISOString() })) })).data;
      const expiryKey = 'grably:listing:expiry:' + short.id;
      assert.ok(await redis.pTTL(expiryKey) > 0);
      await new Promise(resolve => setTimeout(resolve, 2600));
      assert.equal(await redis.exists(expiryKey), 0);
      await call('/listings/' + short.id, 404);
    });

    await t.test('approval race, pickup privacy, collection, rejection and expiry', async () => {
      await call('/requests', 401, { method: 'POST', body: { listingId: lot.id } });
      await call('/requests', 403, { method: 'POST', cookie: admin, body: { listingId: lot.id } });
      await call('/requests', 400, { method: 'POST', cookie: receiver.cookie, body: { listingId: 'invalid' } });
      await call('/requests/pickup/' + lot.id, 401);
      await call('/requests/pickup/' + lot.id, 403, { cookie: receiver.cookie });
      const users = [receiver, ngo];
      const pending = [];
      for (const user of users) {
        pending.push((await call('/requests', 201, { method: 'POST', cookie: user.cookie, body: {
          listingId: lot.id, receiverId: organiser.id, ownerId: admin.id, price: 1, quantity: 100,
        } })).data);
      }
      const requestIds = pending.map(item => item.id);
      const [storedRequests] = await mysqlConnection.execute('SELECT owner_id, receiver_id FROM requests WHERE id IN (?,?) ORDER BY id', requestIds);
      assert.deepEqual(storedRequests.map(row => [row.owner_id, row.receiver_id]), users.map(user => [donor.id, user.id]));
      const unrelated = (await call('/requests/incoming', 200, { cookie: organiser.cookie })).data;
      assert.ok(!unrelated.some(row => requestIds.includes(row.id)));
      await call('/requests', 409, { method: 'POST', cookie: receiver.cookie, body: { listingId: lot.id } });
      await call('/requests/' + pending[0].id + '/approve', 404, { method: 'POST', cookie: organiser.cookie });
      // Queue both approvals behind an existing lock before letting them compete.
      await mysqlConnection.beginTransaction();
      let approvals;
      try {
        await mysqlConnection.execute('SELECT listing_id FROM listing_locks WHERE listing_id=? FOR UPDATE', [lot.id]);
        approvals = Promise.all(pending.map(item => call('/requests/' + item.id + '/approve', undefined,
          { method: 'POST', cookie: donor.cookie })));
        await new Promise(resolve => setTimeout(resolve, 80));
      } finally {
        await mysqlConnection.commit();
      }
      const decisions = await approvals;
      assert.deepEqual(decisions.map(item => item.status).sort(), [200, 409]);
      const winner = decisions.findIndex(item => item.status === 200);
      request = pending[winner];
      request.participant = users[winner];
      request.other = users[1 - winner];
      // Simulate a missed MongoDB availability update after the SQL order committed.
      await Listing.updateOne({ _id: lot.id }, { $set: { status: 'available' } });
      await call('/listings/' + lot.id, 404);
      assert.ok(!(await call('/listings', 200)).data.listings.some(item => item.id === lot.id));
      const privatePickup = await call('/requests/pickup/' + lot.id, 200, { cookie: request.participant.cookie });
      assert.equal(privatePickup.data.pickupAddress, 'Private fixture address');
      assert.deepEqual(privatePickup.data.pickupPoint, { lat: 30.71731, lng: 76.77481 });
      assert.equal(privatePickup.headers.get('cache-control'), 'private, no-store');
      await call('/requests/pickup/' + lot.id, 403, { cookie: request.other.cookie });
      await call('/requests/pickup/' + lot.id, 403, { cookie: organiser.cookie });
      const approved = (await call('/requests/mine', 200, { cookie: request.participant.cookie })).data.find(row => row.id === request.id);
      assert.equal(approved.listing.status, 'reserved');
      assert.equal(approved.listing.imageUrl, lot.imageUrl);
      assert.equal(approved.listing.type, 'donation');
      assert.ok(approved.approvedAt);
      assert.equal(approved.pickupAddress, undefined);
      assert.equal(approved.listing.pickupAddress, undefined);
      assert.equal(approved.listing.pickupPoint, undefined);
      const [allocations] = await mysqlConnection.execute('SELECT request_id FROM orders WHERE listing_id=?', [lot.id]);
      assert.deepEqual(allocations.map(row => row.request_id), [request.id]);
      await call('/requests/' + request.id + '/collect', 404, { method: 'POST', cookie: request.other.cookie });
      await call('/requests/' + pending[1 - winner].id + '/collect', 409, { method: 'POST', cookie: request.other.cookie });
      await call('/requests/' + request.id + '/collect', 200, { method: 'POST', cookie: request.participant.cookie });
      const impact = (await call('/impact', 200)).data;
      await call('/requests/' + request.id + '/collect', 200, { method: 'POST', cookie: donor.cookie });
      assert.deepEqual((await call('/impact', 200)).data, impact);
      const notifications = (await call('/account/notifications', 200, { cookie: request.participant.cookie })).data;
      assert.ok(notifications.items.some(item => item.message.includes('Request approved') && item.link === '/requests#request-' + request.id));
      const collection = notifications.items.find(item => item.message.includes('Collection completed'));
      assert.ok(collection);
      const mark = '/account/notifications/' + collection.id + '/read';
      await call(mark, 204, { method: 'PATCH', cookie: request.other.cookie });
      assert.equal((await call('/account/notifications', 200, { cookie: request.participant.cookie })).data.unread, notifications.unread);
      await call(mark, 204, { method: 'PATCH', cookie: request.participant.cookie });
      assert.equal((await call('/account/notifications', 200, { cookie: request.participant.cookie })).data.unread, notifications.unread - 1);
      await call('/account/notifications/read', 204, { method: 'PATCH', cookie: request.participant.cookie });
      assert.equal((await call('/account/notifications', 200, { cookie: request.participant.cookie })).data.unread, 0);
      await call('/requests/pickup/' + lot.id, 403, { cookie: request.participant.cookie });
      const withdrawn = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields()) })).data;
      const cancelled = (await call('/requests', 201, { method: 'POST', cookie: receiver.cookie, body: { listingId: withdrawn.id } })).data;
      await call('/listings/' + withdrawn.id, 204, { method: 'DELETE', cookie: donor.cookie });
      const cancelledRow = (await call('/requests/mine', 200, { cookie: receiver.cookie })).data.find(row => row.id === cancelled.id);
      assert.equal(cancelledRow.status, 'cancelled');
      assert.equal(cancelledRow.listing.imageUrl, null);
      await call('/requests/' + cancelled.id + '/approve', 409, { method: 'POST', cookie: donor.cookie });
      await call('/requests/pickup/' + withdrawn.id, 403, { cookie: receiver.cookie });
      const active = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields()) })).data;
      const declined = (await call('/requests', 201, { method: 'POST', cookie: receiver.cookie, body: { listingId: active.id } })).data;
      await call('/requests/' + declined.id + '/reject', 200, { method: 'POST', cookie: donor.cookie });
      const expiryRequest = (await call('/requests', 201, { method: 'POST', cookie: ngo.cookie, body: { listingId: active.id } })).data;
      await call('/requests/' + expiryRequest.id + '/approve', 200, { method: 'POST', cookie: donor.cookie });
      await Listing.updateOne({ _id: active.id }, { $set: { expiresAt: new Date(Date.now() - 2000) } });
      expired = { listingId: active.id, requestId: expiryRequest.id };
      await call('/account/saved/' + active.id, 204, { method: 'PUT', cookie: receiver.cookie });
      await call('/listings/' + active.id, 404);
      await call('/requests', 409, { method: 'POST', cookie: receiver.cookie, body: { listingId: active.id } });
      await call('/requests/' + expiryRequest.id + '/approve', 409, { method: 'POST', cookie: donor.cookie });
      await call('/requests/' + expiryRequest.id + '/collect', 409, { method: 'POST', cookie: ngo.cookie });
      await call('/requests/pickup/' + active.id, 403, { cookie: ngo.cookie });
      const removed = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields()) })).data;
      removedRequest = (await call('/requests', 201, { method: 'POST', cookie: ngo.cookie, body: { listingId: removed.id } })).data.id;
      await call('/requests/' + removedRequest + '/approve', 200, { method: 'POST', cookie: donor.cookie });
      // Simulate the MongoDB write succeeding while the withdrawal SQL transaction fails.
      await Listing.updateOne({ _id: removed.id }, { $set: { status: 'withdrawn' } });
    });

    await t.test('authenticated socket rooms, live messages and persisted history', async () => {
      const chatListing = (await call('/listings', 201, {
        method: 'POST', cookie: donor.cookie, body: photoForm(formFields({ name: prefix + ' chat fixture' })),
      })).data;
      const pendingChat = (await call('/requests', 201, { method: 'POST', cookie: request.participant.cookie, body: { listingId: chatListing.id } })).data;
      chatRequestId = pendingChat.id;
      const guest = socket();
      assert.match((await connectSocket(guest, 'connect_error')).message, /Sign in/);
      const from = socket(donor.cookie);
      const to = socket(request.participant.cookie);
      const outside = socket(request.other.cookie);
      await Promise.all([connectSocket(from), connectSocket(to), connectSocket(outside)]);
      const payload = { requestId: chatRequestId };
      assert.equal((await outside.timeout(3000).emitWithAck('chat:join', payload)).ok, false);
      assert.equal((await outside.timeout(3000).emitWithAck('chat:send', { ...payload, text: 'forbidden' })).ok, false);
      assert.equal((await from.timeout(3000).emitWithAck('chat:join', payload)).ok, true);
      assert.equal((await to.timeout(3000).emitWithAck('chat:join', payload)).ok, true);
      assert.equal((await from.timeout(3000).emitWithAck('chat:send', { requestId: expired.requestId, text: 'Wrong room' })).ok, false);
      assert.equal((await from.timeout(3000).emitWithAck('chat:send', { ...payload, text: ' ' })).ok, false);
      const live = once(to, 'chat:message', { signal: AbortSignal.timeout(5000) });
      await from.timeout(3000).emitWithAck('chat:send', { ...payload, senderId: organiser.id, text: 'Thanks for collecting!' });
      const [delivered] = await live;
      assert.equal(delivered.text, 'Thanks for collecting!');
      assert.equal(delivered.senderId, donor.id);
      assert.equal(delivered.pickupAddress, undefined);
      assert.equal(await Message.countDocuments({ requestId: chatRequestId }), 1);
      to.disconnect();
      const again = socket(request.participant.cookie);
      await connectSocket(again);
      const history = await again.timeout(3000).emitWithAck('chat:join', payload);
      assert.equal(history.messages[0].text, 'Thanks for collecting!');
      assert.equal(history.conversation.name, chatListing.name);
      assert.equal(history.conversation.partner, donor.name);
      assert.equal(history.conversation.pickupAddress, undefined);
      assert.equal(history.conversation.pickupPoint, undefined);
      assert.equal(history.conversation.closed, false);
      await Listing.updateOne({ _id: chatListing.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const closed = await from.timeout(3000).emitWithAck('chat:send', { ...payload, text: 'Expired chat' });
      assert.equal(closed.closed, true);
      assert.equal(closed.ok, false);
      const archived = await again.timeout(3000).emitWithAck('chat:join', payload);
      assert.equal(archived.conversation.closed, true);
      assert.equal(archived.messages.length, 1);
      assert.equal((await again.timeout(3000).emitWithAck('chat:join', { requestId: request.id })).conversation.closed, true);
      assert.equal((await again.timeout(3000).emitWithAck('chat:send', { requestId: request.id, text: 'Collected chat' })).closed, true);
      assert.equal((await from.timeout(3000).emitWithAck('chat:join', { requestId: removedRequest })).conversation.closed, true);
      assert.equal((await from.timeout(3000).emitWithAck('chat:send', { requestId: removedRequest, text: 'Cancelled chat' })).closed, true);
      const login = await call('/auth/login', 200, { method: 'POST', body: { email: donor.email, password } });
      const secondCookie = login.headers.get('set-cookie').split(';')[0];
      assert.notEqual(secondCookie, donor.cookie);
      const second = socket(secondCookie);
      await connectSocket(second);
      assert.equal((await second.timeout(3000).emitWithAck('chat:join', payload)).ok, true);
      const disconnected = once(second, 'disconnect', { signal: AbortSignal.timeout(5000) });
      await call('/auth/logout', 204, { method: 'POST', cookie: secondCookie });
      assert.equal((await disconnected)[0], 'io server disconnect');
      assert.equal(from.connected, true);
      assert.match((await connectSocket(socket(secondCookie), 'connect_error')).message, /Sign in/);
    });

    await t.test('event ownership, atomic seat limits and leftover donations', async () => {
      const payload = {
        name: prefix + ' gathering', description: 'Community gathering', area: 'Sector 17', venue: 'Fixture venue address',
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        endsAt: new Date(Date.now() + 7200000).toISOString(), maxSeats: 1,
      };
      await call('/events', 403, { method: 'POST', cookie: donor.cookie, body: payload });
      for (const change of [{ startsAt: payload.endsAt }, { maxSeats: 0 }, { description: '' }]) {
        await call('/events', 400, { method: 'POST', cookie: organiser.cookie, body: { ...payload, ...change } });
      }
      const event = (await call('/events', 201, { method: 'POST', cookie: organiser.cookie, body: payload })).data;
      persistedEvent = event.id;
      await call('/events/' + event.id + '/join', 409, { method: 'POST', cookie: organiser.cookie });
      await call('/listings', 400, { method: 'POST', cookie: organiser.cookie, body: photoForm(formFields({ eventId: event.id })) });
      const replies = await Promise.all([receiver, ngo].map(user =>
        call('/events/' + event.id + '/join', undefined, { method: 'POST', cookie: user.cookie })));
      assert.deepEqual(replies.map(result => result.status).sort(), [200, 409]);
      assert.equal((await call('/events/' + event.id, 200)).data.remainingSeats, 0);
      const joined = replies[0].status === 200 ? receiver : ngo;
      const unjoined = joined === receiver ? ngo : receiver;
      assert.equal(event.venue, payload.venue);
      assert.equal((await call('/events/' + event.id, 200)).data.venue, undefined);
      assert.equal((await call('/events/' + event.id, 200, { cookie: unjoined.cookie })).data.venue, undefined);
      const eventCard = (await call('/events', 200, { cookie: joined.cookie })).data.find(item => item.id === event.id);
      assert.equal(eventCard.joined, true);
      assert.equal(eventCard.organiserName, organiser.name);
      assert.equal(eventCard.participants, undefined);
      assert.equal(eventCard.venue, payload.venue);
      await call('/events/joined', 401);
      assert.ok((await call('/events/joined', 200, { cookie: joined.cookie })).data.some(item => item.id === event.id && item.joined));
      await call('/events/' + event.id + '/join', 409, { method: 'POST', cookie: joined.cookie });
      const duplicate = (await call('/events', 201, { method: 'POST', cookie: organiser.cookie, body: { ...payload, maxSeats: 2 } })).data;
      const duplicateJoins = await Promise.all([1, 2].map(() => call('/events/' + duplicate.id + '/join', undefined,
        { method: 'POST', cookie: joined.cookie, body: { userId: organiser.id } })));
      assert.deepEqual(duplicateJoins.map(result => result.status).sort(), [200, 409]);
      assert.deepEqual((await Event.findById(duplicate.id)).participants, [joined.id]);
      await call('/events/' + event.id, 200, { method: 'PATCH', cookie: organiser.cookie, body: { ...payload, venue: 'Updated private venue' } });
      assert.ok((await call('/account/notifications', 200, { cookie: joined.cookie })).data.items.some(item => item.message.endsWith('was updated.')));
      assert.equal((await call('/events/' + event.id, 200, { cookie: joined.cookie })).data.venue, 'Updated private venue');
      await Event.updateOne({ _id: event.id }, { $unset: { venue: 1 } });
      assert.equal((await call('/events/' + event.id, 200, { cookie: joined.cookie })).data.venue, undefined);
      const cancelled = (await call('/events', 201, { method: 'POST', cookie: organiser.cookie, body: payload })).data;
      await call('/events/' + cancelled.id + '/join', 200, { method: 'POST', cookie: joined.cookie });
      await call('/events/' + cancelled.id, 204, { method: 'DELETE', cookie: organiser.cookie });
      assert.ok((await call('/account/notifications', 200, { cookie: joined.cookie })).data.items.some(item =>
        item.message.endsWith('was cancelled.') && item.link === '/events/' + cancelled.id));
      await call('/events/' + cancelled.id, 404);
      assert.equal((await call('/events/' + cancelled.id, 200, { cookie: joined.cookie })).data.cancelled, true);
      await Event.updateOne({ _id: event.id }, { $set: { endsAt: new Date(Date.now() - 1000) } });
      const donation = (await call('/listings', 201, {
        method: 'POST', cookie: organiser.cookie, body: photoForm(formFields({ eventId: event.id })),
      })).data;
      assert.equal(donation.eventId, event.id);
      const [user] = (await call('/admin/users', 200, { cookie: admin })).data;
      assert.equal(user.password_hash, undefined);
      await call('/admin/listings/' + donation.id, 204, { method: 'DELETE', cookie: admin });
      await call('/listings/' + donation.id, 404);
    });

    await t.test('impact aggregates and data survive a backend restart', async () => {
      const impact = (await call('/impact', 200)).data;
      assert.equal(impact.completedSales, 1);
      assert.equal(impact.completedDonations, 1);
      assert.equal(impact.completedOrders, 2);
      assert.ok(impact.quantities.some(item => item.unit === 'kg' && item.quantity === 3));
      assert.ok(impact.quantities.some(item => item.unit === 'servings' && item.quantity >= 3));
      for (const client of sockets) client.disconnect();
      await stopServer(server);
      server = startServer(scratch, adminEmail);
      base = await server.ready;
      await call('/auth/me', 401, { cookie: revokedCookie });
      assert.match((await connectSocket(socket(revokedCookie), 'connect_error')).message, /Sign in/);
      const fresh = await call('/auth/login', 200, { method: 'POST', body: { email: donor.email, password } });
      const afterLogin = socket(fresh.headers.get('set-cookie').split(';')[0]);
      await connectSocket(afterLogin);
      assert.equal((await afterLogin.timeout(3000).emitWithAck('chat:join', { requestId: chatRequestId })).messages.length, 1);
      assert.equal((await call('/events/' + persistedEvent, 200)).data.id, persistedEvent);
      await call('/auth/me', 200, { cookie: donor.cookie });
      const ownLots = (await call('/listings/mine', 200, { cookie: donor.cookie })).data;
      assert.equal(ownLots.find(item => item.id === lot.id).capturedAt, lot.capturedAt);
      assert.equal((await fetch(base + lot.imageUrl)).status, 200);
      const orders = (await call('/requests/mine', 200, { cookie: request.participant.cookie })).data;
      assert.equal(orders.find(item => item.id === request.id).status, 'collected');
      assert.equal((await Listing.findById(expired.listingId).lean()).status, 'expired');
      const expiredOrders = (await call('/requests/mine', 200, { cookie: ngo.cookie })).data;
      assert.equal(expiredOrders.find(item => item.id === expired.requestId).status, 'expired');
      assert.equal(expiredOrders.find(item => item.id === removedRequest).status, 'cancelled');
      assert.equal((await call('/account/saved', 200, { cookie: receiver.cookie })).data.find(item => item.id === expired.listingId).status, 'expired');
      assert.ok((await call('/account/notifications', 200, { cookie: receiver.cookie })).data.items.some(item => item.message.includes('Saved listing expired')));
      assert.deepEqual((await call('/impact', 200)).data, impact);
      assert.equal(await Message.countDocuments({ requestId: chatRequestId }), 1);
    });
    await t.test('role matrix permits customer workflows and restricts administration', async () => {
      const publishers = [donor, receiver, organiser];
      const customers = [...publishers, ngo];
      const eventFields = {
        name: prefix + ' role check event', description: 'Isolated role fixture', area: 'Sector 17', venue: 'Role fixture venue',
        startsAt: new Date(Date.now() + 3600000).toISOString(), endsAt: new Date(Date.now() + 7200000).toISOString(), maxSeats: 10,
      };
      const event = (await call('/events', 201, { method: 'POST', cookie: organiser.cookie, body: eventFields })).data;
      const otherOrganiser = await register('second-organiser', 'organiser');
      for (const user of [donor, receiver, ngo, otherOrganiser]) {
        const joined = await call('/events/' + event.id + '/join', 200, { method: 'POST', cookie: user.cookie });
        assert.equal(joined.data.joined, true);
        await call('/events/joined', 200, { cookie: user.cookie });
      }
      await call('/events/' + event.id + '/join', 403, { method: 'POST', cookie: admin });
      await call('/events/joined', 403, { cookie: admin });
      for (const cookie of [donor.cookie, receiver.cookie, ngo.cookie, admin]) {
        await call('/events', 403, { method: 'POST', cookie, body: eventFields });
        await call('/events/mine', 403, { cookie });
      }
      const created = [];
      for (const user of publishers) {
        for (const type of ['donation', 'sale']) {
          const listing = (await call('/listings', 201, { method: 'POST', cookie: user.cookie,
            body: photoForm(formFields({ type, ...(type === 'sale' && { price: 15 }) })) })).data;
          assert.equal(listing.ownerId, user.id);
          created.push({ listing, user });
        }
        await call('/listings/mine', 200, { cookie: user.cookie });
        await call('/requests/incoming', 200, { cookie: user.cookie });
      }
      for (const cookie of [ngo.cookie, admin]) {
        for (const type of ['donation', 'sale']) {
          await call('/listings', 403, { method: 'POST', cookie, body: photoForm(formFields({ type, price: 15 })) });
        }
        await call('/listings/mine', 403, { cookie });
        await call('/requests/incoming', 403, { cookie });
      }
      for (const user of customers) {
        const eligible = created.filter(row => row.user.id !== user.id);
        const [donation, sale] = eligible;
        assert.equal(donation.listing.type, 'donation');
        assert.equal(sale.listing.type, 'sale');
        await call('/listings', 200, { cookie: user.cookie });
        await call('/account/saved/' + sale.listing.id, 204, { cookie: user.cookie, method: 'PUT' });
        assert.ok((await call('/account/saved', 200, { cookie: user.cookie })).data.some(item => item.id === sale.listing.id));
        await call('/account/saved/' + sale.listing.id, 204, { cookie: user.cookie, method: 'DELETE' });
        for (const { listing } of [donation, sale]) {
          const outgoing = await call('/requests', 201, { method: 'POST', cookie: user.cookie, body: { listingId: listing.id } });
          assert.equal(outgoing.data.status, 'pending');
          await call('/requests/pickup/' + listing.id, 403, { cookie: user.cookie });
          const client = socket(user.cookie);
          await connectSocket(client);
          assert.equal((await client.timeout(5000).emitWithAck('chat:join', { requestId: outgoing.data.id })).ok, true);
          client.disconnect();
        }
        await call('/requests/mine', 200, { cookie: user.cookie });
        await call('/admin/stats', 403, { cookie: user.cookie });
      }
      const listingId = created[0].listing.id;
      for (const method of ['PUT', 'DELETE']) await call('/account/saved/' + listingId, 403, { cookie: admin, method });
      await call('/account/saved', 403, { cookie: admin });
      await call('/requests/mine', 403, { cookie: admin });
      await call('/requests/messages/recent', 403, { cookie: admin });
      await call('/requests/pickup/' + listingId, 403, { cookie: admin });
      await call('/requests', 403, { method: 'POST', cookie: admin, body: { listingId } });
      assert.match((await connectSocket(socket(admin), 'connect_error')).message, /cannot use request chat/);
      await call('/listings/' + listingId, 200, { cookie: admin });
      await call('/admin/users', 200, { cookie: admin });
      await call('/admin/stats', 200, { cookie: admin });
      await call('/account/reports', 200, { cookie: admin });
      await call('/admin/listings/' + listingId, 204, { cookie: admin, method: 'DELETE' });
      await call('/listings/' + listingId, 404);
    });

    await t.test('public homepage data excludes connected demonstration fixtures', async () => {
      const example = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie,
        body: photoForm(formFields({ name: prefix + ' demo fixture' })) })).data;
      await Listing.updateOne({ _id: example.id }, { $set: { demo: true } });
      const search = '/listings?q=' + encodeURIComponent(example.name);
      assert.equal((await call(search, 200)).data.listings[0]?.id, example.id);
      assert.deepEqual((await call(search + '&excludeDemo=1', 200)).data.listings, []);

      const exampleEvent = (await call('/events', 201, { method: 'POST', cookie: organiser.cookie, body: {
        name: prefix + ' demo event', description: 'Isolated event fixture', area: 'Sector 17', venue: 'Demo fixture venue',
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        endsAt: new Date(Date.now() + 7200000).toISOString(), maxSeats: 5,
      } })).data;
      await Event.updateOne({ _id: exampleEvent.id }, { $set: { demo: true } });
      assert.ok((await call('/events', 200)).data.some(item => item.id === exampleEvent.id));
      assert.ok(!(await call('/events?excludeDemo=1', 200)).data.some(item => item.id === exampleEvent.id));

      // This listing was collected earlier in the same isolated run.
      await Listing.updateOne({ _id: lot.id }, { $set: { demo: true } });
      await mysqlConnection.execute('UPDATE orders SET demo=TRUE WHERE listing_id=?', [lot.id]);
      const all = (await call('/impact', 200)).data;
      const live = (await call('/impact?excludeDemo=1', 200)).data;
      assert.equal(live.totalListings, all.totalListings - 2);
      assert.equal(live.totalEvents, all.totalEvents - 1);
      assert.equal(live.completedCollections, all.completedCollections - 1);
    });

    await t.test('shelter audience, publishing compatibility, protected pickup and separate impact', async () => {
      const shelter = await register('shelter', 'ngo', { ngoType: 'animal_shelter' });
      assert.equal((await call('/auth/me', 200, { cookie: shelter.cookie })).data.ngoType, 'animal_shelter');
      await mysqlConnection.execute('UPDATE users SET ngo_type=NULL WHERE id=?', [ngo.id]);
      assert.equal((await call('/auth/me', 200, { cookie: ngo.cookie })).data.ngoType, 'food_relief');
      for (const unit of ['g', 'kg', 'ml', 'L', 'pieces', 'packets', 'items', 'servings']) {
        const body = photoForm(formFields({ unit }));
        body.delete('description');
        const { data } = await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body });
        assert.equal(data.unit, unit);
        assert.equal(data.description, '');
        assert.equal(data.audience, 'people');
      }
      const fields = { audience: 'animal_shelters', name: prefix + ' shelter food', unit: 'packets',
        ingredients: 'Ingredients from the package label', intendedAnimals: 'For shelter assessment',
        foodCondition: 'Unopened package', shelterFoodConfirmed: 'yes', pickupLat: 30.711, pickupLng: 76.771,
        description: '', diet: 'unspecified', allergens: '', storage: '', pickupWindow: '', preparedAt: '' };
      for (const change of [{ type: 'sale', price: 10 }, { ingredients: '' }, { foodCondition: '' }, { intendedAnimals: '' },
        { shelterFoodConfirmed: '' }, { expiresAt: new Date(0).toISOString() }, { area: 'Private fixture address' }]) {
        await call('/listings', 400, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields({ ...fields, ...change })) });
      }
      const { data: listing } = await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields(fields)) });
      assert.equal(listing.price, null);
      assert.equal(listing.pickupAddress, undefined);
      assert.equal(listing.pickupPoint, undefined);
      await call('/listings/' + listing.id, 400, { method: 'PATCH', cookie: donor.cookie, body: photoForm(formFields(), null) });
      const q = '/listings?q=' + encodeURIComponent(listing.name);
      assert.deepEqual((await call(q, 200)).data.listings, []);
      assert.equal((await call(q + '&audience=animal_shelters', 200)).data.listings[0].id, listing.id);
      for (const user of [receiver, ngo]) await call('/requests', 403, { method: 'POST', cookie: user.cookie,
        body: { listingId: listing.id, suitabilityConfirmed: true } });
      await call('/requests', 400, { method: 'POST', cookie: shelter.cookie, body: { listingId: listing.id } });
      const pending = (await call('/requests', 201, { method: 'POST', cookie: shelter.cookie,
        body: { listingId: listing.id, suitabilityConfirmed: true } })).data;
      const pickup = '/requests/pickup/' + listing.id;
      await call(pickup, 403, { cookie: shelter.cookie });
      await call('/requests/' + pending.id + '/approve', 200, { method: 'POST', cookie: donor.cookie });
      assert.equal((await call(pickup, 200, { cookie: shelter.cookie })).data.pickupAddress, 'Private fixture address');
      await call(pickup, 403, { cookie: ngo.cookie });
      const before = (await call('/impact', 200)).data;
      await call('/requests/' + pending.id + '/collect', 200, { method: 'POST', cookie: shelter.cookie });
      await call(pickup, 403, { cookie: shelter.cookie });
      const after = (await call('/impact', 200)).data;
      assert.equal(after.completedCollections, before.completedCollections);
      assert.deepEqual(after.quantities, before.quantities);
      assert.deepEqual(after.animalShelters, {
        donations: 1, completedCollections: 1, quantities: [{ unit: 'packets', quantity: 3 }],
      });
    });

    await t.test('pending terms, concurrent approval, and agreed order snapshot', async () => {
      const fields = formFields({ name: prefix + ' protected sale', unit: 'pieces', quantity: 3, type: 'sale', price: 65 });
      const sale = (await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(fields) })).data;
      const first = (await call('/requests', 201, { method: 'POST', cookie: receiver.cookie, body: { listingId: sale.id } })).data;
      for (const change of [{ price: 95 }, { quantity: 1 }, { name: 'Different food' },
        { pickupAddress: 'Different private fixture address' }, { ingredients: 'Different ingredients' }]) {
        const blocked = await call('/listings/' + sale.id, 409, {
          method: 'PATCH', cookie: donor.cookie, body: photoForm({ ...fields, ...change }, null),
        });
        assert.match(blocked.data.message, /Reject pending requests/);
      }
      await call('/listings/' + sale.id, 200, { method: 'PATCH', cookie: donor.cookie, body: photoForm(fields, null) });
      await call('/requests/' + first.id + '/reject', 200, { method: 'POST', cookie: donor.cookie });
      await call('/listings/' + sale.id, 200, { method: 'PATCH', cookie: donor.cookie, body: photoForm({ ...fields, price: 75 }, null) });
      await call('/requests', 409, { method: 'POST', cookie: ngo.cookie, body: { listingId: sale.id, listingUpdatedAt: sale.updatedAt } });
      const next = (await call('/requests', 201, { method: 'POST', cookie: ngo.cookie, body: { listingId: sale.id } })).data;
      const raced = await Promise.all([
        call('/listings/' + sale.id, 409, { method: 'PATCH', cookie: donor.cookie, body: photoForm({ ...fields, price: 95 }, null) }),
        call('/requests/' + next.id + '/approve', 200, { method: 'POST', cookie: donor.cookie }),
      ]);
      assert.equal(raced[1].data.status, 'approved');
      const [[snapshot]] = await mysqlConnection.execute('SELECT quantity, unit, price, listing_type, audience, demo FROM orders WHERE request_id=?', [next.id]);
      assert.deepEqual({ ...snapshot, quantity: Number(snapshot.quantity), price: Number(snapshot.price) },
        { quantity: 3, unit: 'pieces', price: 75, listing_type: 'sale', audience: 'people', demo: 0 });
      await call('/requests/' + next.id + '/collect', 200, { method: 'POST', cookie: ngo.cookie });
    });

    await t.test('whole count units, decimal measurements and unchanged legacy quantities', async () => {
      for (const unit of ['pieces', 'packets', 'items', 'servings']) {
        await call('/listings', 400, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields({ unit, quantity: 1.5 })) });
      }
      for (const unit of ['g', 'kg', 'ml', 'L']) {
        const { data } = await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields({ unit, quantity: 1.5 })) });
        assert.equal(data.quantity, 1.5);
      }
      const fields = formFields({ unit: 'pieces', quantity: 2 });
      const { data } = await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(fields) });
      await Listing.updateOne({ _id: data.id }, { $set: { quantity: 1.5 } });
      await call('/listings/' + data.id, 200, { method: 'PATCH', cookie: donor.cookie, body: photoForm({ ...fields, quantity: 1.5 }, null) });
      await call('/listings/' + data.id, 400, { method: 'PATCH', cookie: donor.cookie, body: photoForm({ ...fields, quantity: 2.5 }, null) });
    });

    await t.test('concurrent report actions resolve a report exactly once', async () => {
      const { data: item } = await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields()) });
      const { data: report } = await call('/account/reports', 201, {
        method: 'POST', cookie: receiver.cookie, body: { listingId: item.id, reason: 'misleading' },
      });
      const results = await Promise.all(['dismiss', 'remove'].map(action =>
        call('/account/reports/' + report.id, undefined, { method: 'PATCH', cookie: admin, body: { action } })));
      assert.deepEqual(results.map(result => result.status).sort(), [204, 409]);
      await call('/account/reports/' + report.id, 409, { method: 'PATCH', cookie: admin, body: { action: 'dismiss' } });
      const winner = results[0].status === 204 ? 'dismissed' : 'removed';
      assert.equal((await call('/account/reports', 200, { cookie: admin })).data.find(row => row.id === report.id).status, winner);
      await call('/listings/' + item.id, winner === 'dismissed' ? 200 : 404);
    });

    await t.test('startup repairs flagged orders and backfills only known historical classifications', async () => {
      const { data: historical } = await call('/listings', 201, {
        method: 'POST', cookie: donor.cookie, body: photoForm(formFields({ type: 'sale', price: 21, unit: 'kg' })),
      });
      const { data: orphan } = await call('/listings', 201, { method: 'POST', cookie: donor.cookie, body: photoForm(formFields()) });
      for (const item of [historical, orphan]) {
        const { data: row } = await call('/requests', 201, { method: 'POST', cookie: receiver.cookie, body: { listingId: item.id } });
        await call('/requests/' + row.id + '/approve', 200, { method: 'POST', cookie: donor.cookie });
        await call('/requests/' + row.id + '/collect', 200, { method: 'POST', cookie: receiver.cookie });
      }
      const before = (await call('/impact', 200)).data;
      await mysqlConnection.execute('UPDATE orders SET audience=NULL, listing_type=NULL, demo=NULL, price=NULL, needs_sync=TRUE WHERE listing_id IN (?,?)',
        [historical.id, orphan.id]);
      await Listing.updateOne({ _id: historical.id }, { $set: { status: 'reserved' } });
      await Listing.deleteOne({ _id: orphan.id });
      for (const client of sockets) client.disconnect();
      await stopServer(server);
      server = startServer(scratch, adminEmail);
      base = await server.ready;
      const [[known]] = await mysqlConnection.execute('SELECT audience, listing_type, demo, price, needs_sync FROM orders WHERE listing_id=?', [historical.id]);
      assert.deepEqual(known, { audience: 'people', listing_type: 'sale', demo: 0, price: null, needs_sync: 0 });
      assert.equal((await Listing.findById(historical.id)).status, 'collected');
      const after = (await call('/impact', 200)).data;
      assert.equal(after.completedCollections, before.completedCollections - 1);
      assert.equal(after.unresolvedCollections, before.unresolvedCollections + 1);
      assert.equal(after.completedSales, before.completedSales);
      assert.equal((await call('/impact?excludeDemo=1', 200)).data.unresolvedCollections, after.unresolvedCollections);
    });

    await t.test('local demo opt-in, idempotence, isolated impact and safe removal', async () => {
      const run = (args = [], env = {}) => promisify(execFile)(process.execPath, ['seed-demo.js', ...args], {
        cwd: __dirname, env: { ...process.env, GRABLY_LOCAL_DEMO: 'true', NODE_ENV: 'development', ...env },
      });
      await assert.rejects(run([], { NODE_ENV: 'production' }), /recognised local Grably/);
      await assert.rejects(run([], { GRABLY_LOCAL_DEMO: 'false' }), /GRABLY_LOCAL_DEMO/);
      await assert.rejects(run([], { MYSQL_DATABASE: 'unrecognised' }), /recognised local Grably/);
      const genuine = (await call('/impact?excludeDemo=1', 200)).data;
      await mysqlConnection.execute('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
        ['Unmarked local test account', 'fakeuser1@example.com', 'unused-test-placeholder', 'donor']);
      await assert.rejects(run(), /unmarked account/);
      await mysqlConnection.execute('DELETE FROM users WHERE email=?', ['fakeuser1@example.com']);
      await run();
      const first = await run(['--status']);
      assert.match(first.stdout, /5 accounts, 15 listings/);
      const mongoCount = await Message.countDocuments();
      const countOrders = async () => (await mysqlConnection.execute('SELECT COUNT(*) AS total FROM orders'))[0][0].total;
      const orders = await countOrders();
      await run();
      assert.equal((await run(['--status'])).stdout, first.stdout);
      assert.equal(await Message.countDocuments(), mongoCount);
      assert.equal(await countOrders(), orders);
      assert.deepEqual((await call('/impact?excludeDemo=1', 200)).data, genuine);
      const demo = (await call('/impact?demoOnly=1', 200)).data;
      assert.ok(demo.completedCollections >= 2);
      assert.equal(demo.animalShelters.completedCollections, 1);
      const shelter = (await call('/auth/login', 200, { method: 'POST', body: { email: 'fakeuser6@example.com', password: 'GrablyDemo!5627Local' } })).data;
      assert.equal(shelter.ngoType, 'animal_shelter');
      const demoListing = (await call('/listings?q=Demo%3A+Vegetable+pulao', 200)).data.listings[0];
      await call('/listings/' + demoListing.id, 200);
      await call('/account/saved/' + demoListing.id, 204, { method: 'PUT', cookie: donor.cookie });
      await assert.rejects(run(['--remove']), /linked to records outside the demo/);
      await call('/account/saved/' + demoListing.id, 204, { method: 'DELETE', cookie: donor.cookie });
      await run(['--remove']);
      assert.match((await run(['--status'])).stdout, /0 accounts, 0 listings \(0 available\), 0 events/);
      assert.equal(await Listing.exists({ _id: lot.id }).then(Boolean), true);
      assert.deepEqual((await call('/impact?excludeDemo=1', 200)).data, genuine);
      if (redis) {
        assert.equal(await redis.exists('grably:listing:public:' + demoListing.id, 'grably:listing:expiry:' + demoListing.id), 0);
      }
    });
  } finally {
    for (const client of sockets) client.disconnect();
    if (redis?.isOpen) await redis.quit();
    if (mysqlConnection) await mysqlConnection.end();
    await mongoose.disconnect();
    await stopServer(server);
    assert.equal(path.dirname(path.resolve(scratch)), path.resolve(os.tmpdir()));
    assert.match(path.basename(scratch), /^grably-integration-/);
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
