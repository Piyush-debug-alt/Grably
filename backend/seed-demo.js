const bcrypt = require('bcrypt');
const { connect, close, sql, transaction, lockListing, cache } = require('./database');
const { Listing, Event, Message } = require('./models');
const { listingTerms } = require('./listings');

const password = 'GrablyDemo!5627Local';
const marker = 'Grably fictional demonstration account [local-demo-v1]';
const roles = ['donor', 'receiver', 'ngo', 'organiser', 'admin'];
const hour = 60 * 60 * 1000;
const now = Date.now();
const time = hours => new Date(now + hours * hour);
const demoId = (group, index) => 'd3a' + group + String(index + 1).padStart(20, '0');
const slots = values => values.length ? values.map(() => '?').join(',') : 'NULL';
const places = [
  ['Chandigarh', [76.78, 30.72]],
  ['Mohali', [76.72, 30.70]],
  ['Rajpura', [76.60, 30.48]],
];

// Name, category, quantity, unit, price (null = donation), area, state, hours until expiry.
const food = [
  ['Vegetable pulao', 'Cooked food', 6, 'servings', null, 0, 'available', 72],
  ['Chapati and dal', 'Cooked food', 4, 'servings', null, 1, 'reserved', 48],
  ['Fresh tomatoes', 'Produce', 3, 'kg', null, 0, 'available', 4],
  ['Potatoes and onions', 'Produce', 5, 'kg', 80, 2, 'available', 192],
  ['Apples', 'Produce', 4, 'kg', null, 1, 'available', 120],
  ['Bananas', 'Produce', 2, 'kg', null, 2, 'expired', -8],
  ['Packaged rice', 'Groceries', 5, 'kg', null, 0, 'collected', 120],
  ['Unopened biscuit packets', 'Groceries', 8, 'items', 90, 1, 'available', 168],
  ['Bakery bread', 'Bakery', 4, 'items', null, 0, 'collected', 48],
  ['Surplus restaurant meals', 'Cooked food', 5, 'servings', 175, 1, 'available', 12],
  ['Leftover event meals', 'Cooked food', 8, 'servings', null, 2, 'available', 48],
  ['Poha breakfast portions', 'Cooked food', 7, 'servings', null, 0, 'reserved', 36],
  ['Grocery sharing assortment', 'Groceries', 6, 'items', null, 2, 'available', 168],
];
const events = [
  ['Community Lunch', 2, -20, 18, [1, 2], 'A finished gathering with extra meals available as a donation.'],
  ['Community Food Sharing Drive', 0, 72, 24, [1, 2], 'Bring surplus pantry food to a community collection point.'],
  ['University Community Gathering', 1, 120, 35, [1], 'Meet local volunteers and discuss ways to share surplus food.'],
  ['Neighbourhood Food Donation Event', 2, 168, 20, [2], 'Help sort packaged groceries for community collection.'],
  ['Weekend Grocery Sharing Drive', 0, 240, 28, [], 'Share unopened grocery items with neighbours.'],
];
// Listing index, receiver index, status, hours since the request was made.
const requests = [
  [0, 1, 'pending', 2], [1, 1, 'approved', 6], [2, 2, 'pending', 1],
  [4, 1, 'rejected', 12], [5, 2, 'expired', 24], [6, 1, 'collected', 30],
  [8, 2, 'collected', 26], [10, 2, 'pending', 4], [11, 2, 'approved', 5],
];
const conversations = [
  [0, true, 'Is the vegetable pulao still available?'],
  [0, false, 'Yes. I can confirm a pickup time once I review your request.'],
  [0, true, 'Thank you. I have submitted a request.'],
  [1, false, 'Your chapati and dal request is approved. Please use the pickup details.'],
  [1, true, 'I can collect this afternoon. I will bring a bag.'],
  [1, false, 'That works. The portions are packed.'],
  [7, true, 'Our group can collect the leftover event meals. Are all eight portions available?'],
  [7, false, 'Yes. Please confirm your preferred collection time.'],
  [8, false, 'The poha portions are ready for collection.'],
  [8, true, 'Thanks. We will check the pickup information and confirm.'],
  [6, true, 'The bread was collected. Thanks for sharing it.'],
];
const saved = [[1, 0], [1, 3], [1, 7], [2, 2], [2, 10]];
const reports = [[1, 7, 'misleading', 'open'], [2, 9, 'incorrect category', 'open'], [1, 4, 'other', 'dismissed']];
const notices = [
  [0, 'New request for Vegetable pulao', '/incoming?status=pending', false],
  [0, 'New tomato donation request', '/incoming?status=pending', false],
  [1, 'Your Chapati and dal request was approved', '/requests?status=approved', false],
  [2, 'Your Poha breakfast request was approved', '/requests?status=approved', false],
  [1, 'Packaged rice collection completed', '/requests?status=collected', true],
  [2, 'Bakery bread collection completed', '/requests?status=collected', true],
  [0, 'Bakery bread collection completed', '/incoming?status=collected', true],
  [1, 'Your apples request was declined', '/requests?status=rejected', true],
  [2, 'The banana listing expired', '/requests?status=expired', false],
  [3, 'New request for leftover event meals', '/incoming?status=pending', false],
  [1, 'Community Food Sharing Drive is coming up', '/events/' + demoId(2, 1), false],
  [2, 'You joined Neighbourhood Food Donation Event', '/events/' + demoId(2, 3), true],
  [4, 'Two reports are awaiting moderation', '/admin', false],
];

function stop(message) {
  const error = new Error(message);
  error.demoMessage = true;
  throw error;
}

function checkLocal() {
  const local = value => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(value);
  const mongo = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/grably');
  const databases = [process.env.MYSQL_DATABASE || 'grably', decodeURIComponent(mongo.pathname)];
  const origins = (process.env.PUBLIC_ORIGIN || '').split(',').map(value => value.trim()).filter(Boolean);
  if (process.env.NODE_ENV?.toLowerCase() === 'production' || databases.some(value => /prod|live|stag/i.test(value)) ||
      !local(process.env.MYSQL_HOST || '127.0.0.1') || mongo.protocol !== 'mongodb:' || !local(mongo.hostname) ||
      !local(process.env.HOST || '127.0.0.1') ||
      (process.env.REDIS_URL && !local(new URL(process.env.REDIS_URL).hostname)) ||
      origins.some(value => !local(new URL(value).hostname))) {
    stop('Demo changes require a local, non-production development configuration.');
  }
}

async function accounts(connection, create) {
  const users = [];
  for (let index = 0; index < roles.length; index++) {
    const email = 'fakeuser' + (index + 1) + '@example.com';
    const [existing] = await sql('SELECT u.id, u.name, u.role, p.bio FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.email=?', [email], connection);
    if (existing) {
      if (existing.role !== roles[index] || !existing.bio?.startsWith(marker)) stop('A demo email belongs to a pre-existing or unmarked account. Existing accounts were preserved.');
      users[index] = existing;
    } else if (create) {
      const name = 'Fake User ' + (index + 1);
      const hash = await bcrypt.hash(password, 12);
      const result = await sql('INSERT INTO users (name,email,password_hash,role,donor_kind) VALUES (?,?,?,?,?)',
        [name, email, hash, roles[index], index === 0 ? 'restaurant' : null], connection);
      await sql('INSERT INTO profiles (user_id,bio,area) VALUES (?,?,?)',
        [result.insertId, marker, 'Chandigarh region'], connection);
      users[index] = { id: result.insertId, name };
    }
  }
  return users;
}

async function insertDocument(Model, id, ownerField, value) {
  const existing = await Model.findById(id);
  if (existing && (!existing.demo || existing[ownerField] !== value[ownerField])) stop('A demonstration record ID is already in use.');
  if (existing) return false;
  await Model.create({ _id: id, demo: true, ...value });
  return true;
}

async function verifyAccounts(users, connection) {
  const existing = await accounts(connection, false);
  if (users.some((user, index) => existing[index]?.id !== user.id)) stop('Demo accounts changed during seeding. Run the seed command again.');
}

async function populate(users, connection) {
  for (const [index, event] of events.entries()) {
    const [name, place, start, maxSeats, participants, description] = event;
    await insertDocument(Event, demoId(2, index), 'organiserId', {
      organiserId: users[3].id, organiserName: users[3].name, name: 'Demo: ' + name,
      description, area: places[place][0], startsAt: time(start), endsAt: time(start + 2),
      maxSeats, participants: participants.map(index => users[index].id), createdAt: time(-48),
    });
  }

  for (const [index, item] of food.entries()) {
    const [name, category, quantity, unit, price, place, status, expiry] = item;
    const [area, coordinates] = places[place];
    const owner = users[index === 10 ? 3 : 0];
    await lockListing(connection, demoId(1, index));
    const id = demoId(1, index);
    const expiresAt = time(expiry);
    const inserted = await insertDocument(Listing, id, 'ownerId', {
      ownerId: owner.id, ownerName: owner.name, donorKind: index === 10 ? 'event organiser' : 'restaurant',
      eventId: index === 10 ? demoId(2, 0) : undefined, name: 'Demo: ' + name,
      description: index === 10 ? 'Fictional portions associated with the completed Community Lunch.' : 'Fictional ' + name.toLowerCase() + ' listing for evaluating Grably.',
      category, quantity, unit, price, type: price === null ? 'donation' : 'sale', area,
      pickupAddress: 'Fictional pickup only · ' + area + ' demonstration point ' + (index + 1),
      pickupWindow: 'Arrange a time in chat', location: { type: 'Point', coordinates }, status,
      createdAt: time(index === 10 ? -16 : -36 + index), expiresAt,
    });
    if (inserted && status === 'available' && expiry > 0) {
      await cache(client => client.set('grably:listing:expiry:' + id, '1', { PXAT: expiresAt.getTime() }));
    }
  }

  for (const [listing, receiver, status, age] of requests) {
    const id = demoId(1, listing);
    const owner = users[listing === 10 ? 3 : 0].id;
    const item = await Listing.findById(id).select('+imageKey +pickupAddress +pickupPoint');
    const result = await sql('INSERT IGNORE INTO requests (listing_id,owner_id,receiver_id,listing_name,status,created_at,terms_hash) VALUES (?,?,?,?,?,?,?)',
      [id, owner, users[receiver].id, item.name, status, time(-age), listingTerms(item)], connection);
    if (result.affectedRows && ['approved', 'collected', 'expired'].includes(status)) {
      await sql('INSERT INTO orders (request_id,listing_id,quantity,unit,price,listing_type,audience,demo,status,collected_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [result.insertId, id, item.quantity, item.unit, item.price ?? null, item.type, item.audience, true,
          status, status === 'collected' ? time(-age + 5) : null], connection);
    }
  }

  for (const [user, listing] of saved) await sql('INSERT IGNORE INTO saved_listings (user_id,listing_id) VALUES (?,?)',
    [users[user].id, demoId(1, listing)], connection);
  for (const [user, listing, reason, status] of reports) await sql('INSERT IGNORE INTO listing_reports (user_id,listing_id,reason,notes,status) VALUES (?,?,?,?,?)',
    [users[user].id, demoId(1, listing), reason, 'Fictional moderation example.', status], connection);
  for (const [index, notice] of notices.entries()) {
    const [user, label, link, read] = notice;
    const id = users[user].id;
    const message = 'Demo: ' + label;
    await sql('INSERT INTO notifications (user_id,message,link,read_at,created_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE user_id=? AND message=?)',
      [id, message, link, read ? time(-1) : null, time(-3 + index / 8), id, message], connection);
  }
}

async function seedMessages(users, connection) {
  for (const [index, entry] of conversations.entries()) {
    const [request, fromReceiver, text] = entry;
    const [listing, receiver, , age] = requests[request];
    const listingId = demoId(1, listing);
    const owner = users[listing === 10 ? 3 : 0].id;
    const buyer = users[receiver].id;
    const [record] = await sql('SELECT id FROM requests WHERE listing_id=? AND owner_id=? AND receiver_id=?', [listingId, owner, buyer], connection);
    if (!record) stop('A demonstration conversation lacks its authorised request.');
    const id = demoId(3, index);
    const existing = await Message.findById(id);
    if (existing && (existing.requestId !== record.id || existing.listingId !== listingId)) stop('A demonstration message ID is already in use.');
    if (!existing) await Message.create({
      _id: id, requestId: record.id, listingId, senderId: fromReceiver ? buyer : owner,
      receiverId: fromReceiver ? owner : buyer, text, createdAt: time(-age + (index + 1) / 60),
    });
  }
}

async function remove(connection, users) {
  const userIds = users.filter(Boolean).map(user => user.id);
  const listingIds = food.map((_, index) => demoId(1, index));
  const eventIds = events.map((_, index) => demoId(2, index));
  const listingSlots = slots(listingIds);
  const userSlots = slots(userIds);
  const related = [...listingIds, ...userIds, ...userIds];
  const conflict = () => stop('Demo removal stopped because a fixture is unmarked or is linked to records outside the demo. No linked records were removed.');

  for (const id of listingIds) await lockListing(connection, id);
  const listings = await Listing.find({ _id: { $in: listingIds } }).select('+imageKey');
  const ownedEvents = await Event.find({ _id: { $in: eventIds } });
  if (listings.some(item => !item.demo || !userIds.includes(item.ownerId) || item.imageKey) ||
      ownedEvents.some(item => !item.demo || !userIds.includes(item.organiserId) || item.participants.some(id => !userIds.includes(id))) ||
      await Listing.exists({ ownerId: { $in: userIds }, _id: { $nin: listingIds } }) ||
      await Event.exists({ _id: { $nin: eventIds }, $or: [{ organiserId: { $in: userIds } }, { participants: { $in: userIds } }] })) conflict();

  const rows = await sql(`SELECT id, listing_id, owner_id, receiver_id FROM requests
    WHERE listing_id IN (${listingSlots}) OR owner_id IN (${userSlots}) OR receiver_id IN (${userSlots})`, related, connection);
  if (rows.some(row => !listingIds.includes(row.listing_id) || !userIds.includes(row.owner_id) || !userIds.includes(row.receiver_id))) conflict();
  const requestIds = rows.map(row => row.id);
  const orderRows = await sql(`SELECT listing_id, request_id FROM orders WHERE listing_id IN (${listingSlots}) OR request_id IN (${slots(requestIds)})`,
    [...listingIds, ...requestIds], connection);
  if (orderRows.some(order => !rows.some(row => row.id === order.request_id && row.listing_id === order.listing_id))) conflict();
  for (const table of ['saved_listings', 'listing_reports']) {
    const records = await sql(`SELECT user_id,listing_id FROM ${table} WHERE listing_id IN (${listingSlots}) OR user_id IN (${userSlots})`, [...listingIds, ...userIds], connection);
    if (records.some(row => !listingIds.includes(row.listing_id) || !userIds.includes(row.user_id))) conflict();
  }
  const messages = await Message.find({ $or: [{ requestId: { $in: requestIds } }, { listingId: { $in: listingIds } },
    { senderId: { $in: userIds } }, { receiverId: { $in: userIds } }] }).select('requestId listingId senderId receiverId').lean();
  if (messages.some(message => !rows.some(row => row.id === message.requestId && row.listing_id === message.listingId &&
      [row.owner_id, row.receiver_id].includes(message.senderId) && [row.owner_id, row.receiver_id].includes(message.receiverId)))) conflict();

  await Message.deleteMany({ _id: { $in: messages.map(item => item._id) } });
  await Listing.deleteMany({ _id: { $in: listingIds }, demo: true });
  for (const item of ownedEvents) {
    const result = await Event.deleteOne({ _id: item._id, demo: true, participants: item.participants });
    if (!result.deletedCount) stop('A demo event changed during cleanup. Check the event before retrying.');
  }
  await sql(`DELETE FROM orders WHERE request_id IN (${slots(requestIds)})`, requestIds, connection);
  await sql(`DELETE FROM requests WHERE id IN (${slots(requestIds)})`, requestIds, connection);
  for (const table of ['saved_listings', 'listing_reports', 'notifications', 'profiles']) {
    await sql(`DELETE FROM ${table} WHERE user_id IN (${userSlots})`, userIds, connection);
  }
  await sql(`DELETE FROM users WHERE id IN (${userSlots})`, userIds, connection);
  await sql(`DELETE FROM listing_locks WHERE listing_id IN (${listingSlots})`, listingIds, connection);
  for (const id of listingIds) await cache(client => client.del(['grably:listing:public:' + id, 'grably:listing:expiry:' + id]));
}

async function main() {
  checkLocal();
  const removing = process.argv[2] === '--remove';
  if (process.argv.length > 2 && !removing) stop('Use seed:demo or seed:demo:remove.');
  try {
    await connect();
    if (removing) {
      await transaction(async connection => {
        await lockListing(connection, demoId(0, 0));
        await remove(connection, await accounts(connection, false));
      });
      console.log('Removed the local demonstration records.');
      return;
    }
    const users = await transaction(async connection => {
      await lockListing(connection, demoId(0, 0));
      return accounts(connection, true);
    });
    await transaction(async connection => {
      await lockListing(connection, demoId(0, 0));
      await verifyAccounts(users, connection);
      await populate(users, connection);
    });
    await transaction(async connection => {
      await lockListing(connection, demoId(0, 0));
      // Verify the accounts were not removed between phases.
      await verifyAccounts(users, connection);
      await seedMessages(users, connection);
    });
    console.log('Local demo ready: 5 users, 13 listings, 5 events, 9 requests, 5 orders, 11 messages, 5 saved listings, 13 notifications, 3 reports.');
  } finally {
    await close();
  }
}

main().catch(error => {
  console.error(error.demoMessage ? error.message : 'Local demo command failed (' + (error.code || error.name) + ').');
  process.exitCode = 1;
});
