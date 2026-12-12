import { createDemo, demoAreaLocations } from './demoData';
import { countUnits } from './constants/listingOptions';

const storageKey = 'grably-demo-v1';
const listingRoles = ['donor', 'receiver', 'organiser'];
const requestRoles = ['donor', 'receiver', 'ngo', 'organiser'];
const photos = new Map();
let memory;

function read() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved);
  } catch {
    // Private browsing may block storage.
  }
  if (!memory) {
    memory = createDemo();
    write(memory);
  }
  return memory;
}

function write(state) {
  memory = state;
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {
    // The current tab can still run the demo.
  }
}

export function resetDemo() {
  memory = createDemo();
  for (const url of photos.values()) URL.revokeObjectURL(url);
  photos.clear();
  try {
    localStorage.removeItem(storageKey);
    localStorage.removeItem('grably-demo-recent-v1');
  } catch { /* Storage is unavailable. */ }
  window.location.reload();
}

export function demoAccounts() {
  return read().users.map(({ id, name, role }) => ({ id, name, role }));
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function allow(user, roles) {
  if (!user) fail(401, 'Choose a demo account first.');
  if (roles && !roles.includes(user.role)) fail(403, 'This demo account cannot perform that action.');
}

function find(rows, id, label) {
  const item = rows.find(row => String(row.id) === String(id));
  if (!item) fail(404, label + ' not found.');
  return item;
}

const now = () => new Date().toISOString();
const nextId = rows => Math.max(0, ...rows.map(row => Number(row.id))) + 1;
const newest = (a, b) => b.createdAt.localeCompare(a.createdAt);
const available = item => item.status === 'available' && item.expiresAt > now();
const nameOf = (state, id) => state.users.find(user => user.id === id)?.name || 'Demo participant';

function notify(state, userId, message, link) {
  if (state.users.find(user => user.id === userId)?.notificationsEnabled === false) return;
  state.notifications.unshift({ id: nextId(state.notifications), userId, message, link, createdAt: now(), readAt: null });
}

function listingView(state, item) {
  const visible = item.status !== 'withdrawn' && !item.mediaHidden;
  const imageUrl = visible ? photos.get(item.id) || null : null;
  return { ...item, ownerName: nameOf(state, item.ownerId), imageUrl };
}

function eventView(state, item, user) {
  const { participants, venue, ...event } = item;
  const joined = participants.includes(user?.id);
  return { ...event, ...(joined || item.organiserId === user?.id ? { venue } : {}),
    organiserName: nameOf(state, item.organiserId), joined,
    joinedCount: participants.length, remainingSeats: item.maxSeats - participants.length };
}

function requestView(state, request) {
  const item = find(state.listings, request.listingId, 'Listing');
  return {
    ...request, listingName: item.name, ownerName: nameOf(state, item.ownerId), receiverName: nameOf(state, request.receiverId),
    expiresAt: item.expiresAt, area: item.area, listingQuantity: item.quantity, listingUnit: item.unit,
    quantity: item.quantity, unit: item.unit,
    listing: { category: item.category, type: item.type, audience: item.audience || 'people', price: item.price,
      imageUrl: listingView(state, item).imageUrl, status: item.status },
  };
}

function listingDistance(item, query) {
  const [lng, lat] = item.location.coordinates;
  const radians = Math.PI / 180;
  const north = Math.sin((lat - Number(query.get('lat'))) * radians / 2);
  const east = Math.sin((lng - Number(query.get('lng'))) * radians / 2);
  const arc = north ** 2 + east ** 2 * Math.cos(lat * radians) * Math.cos(Number(query.get('lat')) * radians);
  return 12742 * Math.asin(Math.sqrt(Math.min(1, arc)));
}

function browse(state, query) {
  const nearby = query.has('lat') && query.has('lng');
  const search = query.get('q')?.trim().toLowerCase();
  const area = query.get('area')?.trim().toLowerCase();
  const sort = query.get('sort') || (nearby ? 'distance' : 'newest');
  const expiry = Date.now() + Number(query.get('expiresWithin')) * 3600000;
  const hasPrice = query.has('minPrice') || query.has('maxPrice');
  const rows = state.listings.filter(item => {
    if (!available(item)) return false;
    if ((item.audience || 'people') !== (query.get('audience') || 'people')) return false;
    for (const key of ['category', 'diet', 'type']) if (query.get(key) && query.get(key) !== item[key]) return false;
    if (search && ![item.name, item.description, item.area].join(' ').toLowerCase().includes(search)) return false;
    if (area && !item.area.toLowerCase().includes(area)) return false;
    if (query.has('expiresWithin') && Date.parse(item.expiresAt) > expiry) return false;
    if (hasPrice && (item.type !== 'sale' || item.price < Number(query.get('minPrice') || 0) || item.price > Number(query.get('maxPrice') || 100000))) return false;
    return !nearby || listingDistance(item, query) <= Number(query.get('km') || 10);
  });
  if (sort === 'expiry') rows.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  else if (sort === 'price') rows.sort((a, b) => (a.price || 0) - (b.price || 0));
  else if (sort === 'distance' && nearby) rows.sort((a, b) => listingDistance(a, query) - listingDistance(b, query));
  else rows.sort(newest);
  const start = (Math.max(1, Number(query.get('page')) || 1) - 1) * 12;
  return { listings: rows.slice(start, start + 12).map(item => listingView(state, item)), hasNext: rows.length > start + 12 };
}

function withdraw(state, item) {
  item.status = 'withdrawn';
  if (photos.has(item.id)) {
    URL.revokeObjectURL(photos.get(item.id));
    photos.delete(item.id);
  }
  for (const row of state.requests.filter(request => request.listingId === item.id && ['pending', 'approved'].includes(request.status))) {
    row.status = 'cancelled';
    notify(state, row.receiverId, 'Listing withdrawn: ' + item.name, '/requests');
  }
  for (const report of state.reports) if (report.listingId === item.id && report.status === 'open') report.status = 'removed';
}

function expire(state) {
  let changed = false;
  for (const item of state.listings) {
    if (!['available', 'reserved'].includes(item.status) || item.expiresAt > now()) continue;
    item.status = 'expired';
    changed = true;
    notify(state, item.ownerId, 'Listing expired: ' + item.name, '/listings/manage');
    for (const request of state.requests) {
      if (request.listingId !== item.id || !['pending', 'approved'].includes(request.status)) continue;
      request.status = 'expired';
      notify(state, request.receiverId, 'Listing expired: ' + item.name, '/requests');
    }
  }
  if (changed) write(state);
}

function stats(state) {
  const completed = state.requests.filter(request => request.status === 'collected').map(request => find(state.listings, request.listingId, 'Listing'));
  const shelters = state.listings.filter(item => item.audience === 'animal_shelters');
  const people = state.listings.filter(item => item.audience !== 'animal_shelters');
  const shelterTotals = {};
  const byUnit = {};
  let shelterCollections = 0;
  for (const item of completed) {
    const isShelter = item.audience === 'animal_shelters';
    const totals = isShelter ? shelterTotals : byUnit;
    if (isShelter) shelterCollections++;
    totals[item.unit] = (totals[item.unit] || 0) + item.quantity;
  }
  return {
    totalListings: people.length, donations: people.filter(item => item.type === 'donation').length,
    sales: people.filter(item => item.type === 'sale').length, completedCollections: completed.length - shelterCollections,
    completedOrders: completed.length - shelterCollections, totalEvents: state.events.length,
    animalShelters: { donations: shelters.length, completedCollections: shelterCollections,
      quantities: Object.entries(shelterTotals).map(([unit, quantity]) => ({ unit, quantity })) },
    quantities: Object.entries(byUnit).map(([unit, quantity]) => ({ unit, quantity })), totalUsers: state.users.length,
    activeListings: state.listings.filter(available).length, upcomingEvents: state.events.filter(item => !item.cancelled && item.startsAt > now()).length,
    reportedListings: new Set(state.reports.map(report => report.listingId)).size,
    openReports: state.reports.filter(report => report.status === 'open').length,
  };
}

function authentication(state, user, method, id, body) {
  if (method === 'GET' && id === 'me') {
    allow(user);
    return user;
  }
  if (method === 'POST' && id === 'logout') {
    state.userId = null;
    return null;
  }
  if (method === 'POST' && id === 'demo') {
    const account = find(state.users, body.id, 'Demo account');
    state.userId = account.id;
    return account;
  }
  if (method === 'POST' && id === 'login') {
    const account = state.users.find(user => user.email === body.email?.trim().toLowerCase());
    if (!account || body.password !== 'grably-demo') fail(401, 'Use the fictional demo credentials shown on the form.');
    state.userId = account.id;
    return account;
  }
  if (method === 'POST' && id === 'register') {
    if (!['donor', 'receiver', 'ngo', 'organiser'].includes(body.role)) fail(400, 'Select a public demo role.');
    const account = { id: nextId(state.users), name: body.name.trim().slice(0, 80), role: body.role, createdAt: now(),
      donorKind: body.role === 'donor' ? body.donorKind : '', notificationsEnabled: true };
    if (account.role === 'ngo') account.ngoType = body.ngoType === 'animal_shelter' ? 'animal_shelter' : 'food_relief';
    if (!account.name) fail(400, 'Enter a fictional display name.');
    account.email = 'fakeuser' + account.id + '@example.test';
    state.users.push(account);
    state.userId = account.id;
    return account;
  }
  fail(400, 'Use the demo account selector to sign in.');
}

function listings(state, user, method, id, body, query) {
  if (method === 'GET' && !id) return browse(state, query);
  if (method === 'GET' && id === 'mine') {
    allow(user, listingRoles);
    return state.listings.filter(item => item.ownerId === user.id).sort(newest).map(item => listingView(state, item));
  }
  const item = id && find(state.listings, id, 'Listing');
  if (method === 'GET') {
    if (item.status === 'withdrawn') fail(404, 'Listing not found.');
    return listingView(state, item);
  }
  allow(user, listingRoles);
  if (item && item.ownerId !== user.id) fail(404, 'Listing not found.');
  if (method === 'DELETE') {
    withdraw(state, item);
    return null;
  }
  if (item && !available(item)) fail(409, 'Only available listings can be edited.');
  const input = Object.fromEntries(body);
  if (!item && !input.photo?.size) fail(400, 'Capture a photo to publish a demo listing.');
  if (!['donation', 'sale'].includes(input.type) || !input.name?.trim() ||
      !(Number(input.quantity) > 0) || !(Date.parse(input.expiresAt) > Date.now())) fail(400, 'Check the listing details and future expiry.');
  const quantity = Number(input.quantity);
  if (countUnits.includes(input.unit) && !Number.isInteger(quantity) && !(item?.unit === input.unit && item.quantity === quantity)) {
    fail(400, 'Enter a whole number for ' + input.unit + '.');
  }
  if (input.type === 'sale' && !(Number(input.price) > 0)) fail(400, 'Enter a sale price in INR.');
  const eventId = item?.eventId || input.eventId;
  if (eventId) {
    const event = find(state.events, eventId, 'Event');
    if (event.organiserId !== user.id || event.endsAt > now() || event.cancelled || input.type !== 'donation') fail(400, 'Only completed events can contribute leftover donations.');
  }
  const result = item ? { ...item } : { id: 'food-' + crypto.randomUUID(), ownerId: user.id, createdAt: now(), status: 'available', demo: true };
  const audience = input.audience || 'people';
  if (item && (item.audience || 'people') !== audience) fail(400, 'The donation audience cannot change after publishing.');
  if (audience === 'animal_shelters' && (eventId || input.type !== 'donation' || input.shelterFoodConfirmed !== 'yes' ||
      !input.ingredients?.trim() || !input.foodCondition?.trim() || !input.intendedAnimals?.trim())) {
    fail(400, 'Complete the shelter donation information and food condition confirmation.');
  }
  result.audience = audience;
  for (const key of ['name', 'description', 'category', 'unit', 'type', 'area', 'diet', 'ingredients', 'allergens', 'storage', 'preparedAt', 'pickupWindow', 'expiresAt', 'foodCondition', 'intendedAnimals']) {
    if (input[key] !== undefined) result[key] = input[key].trim();
  }
  Object.assign(result, { quantity, price: input.type === 'sale' ? Number(input.price) : null,
    donorKind: user.role === 'organiser' ? 'event organiser' : user.donorKind, eventId });
  if (item && state.requests.some(row => row.listingId === item.id && row.status === 'pending') &&
    (input.photo?.size || Object.keys(result).some(key => (result[key] ?? '') !== (item[key] ?? '')))) {
    fail(409, 'Reject pending requests in Incoming Requests before changing the listing details.');
  }
  result.updatedAt = now();
  result.location = { coordinates: demoAreaLocations[input.area] || demoAreaLocations.Chandigarh };
  if (input.photo?.size) {
    if (photos.has(result.id)) URL.revokeObjectURL(photos.get(result.id));
    photos.set(result.id, URL.createObjectURL(input.photo));
  }
  if (item) Object.assign(item, result);
  else state.listings.unshift(result);
  return listingView(state, result);
}

function requests(state, user, method, id, action, body) {
  allow(user, requestRoles);
  const owned = item => find(state.listings, item.listingId, 'Listing').ownerId === user.id;
  if (method === 'GET' && ['mine', 'incoming'].includes(id)) {
    allow(user, id === 'incoming' ? listingRoles : requestRoles);
    return state.requests.filter(row => id === 'incoming' ? owned(row) : row.receiverId === user.id)
      .sort(newest).map(row => requestView(state, row));
  }
  if (id === 'pickup') {
    const item = find(state.listings, action, 'Listing');
    const approved = state.requests.some(row => row.listingId === item.id && row.receiverId === user.id && row.status === 'approved');
    if (item.ownerId !== user.id && !approved) fail(403, 'Pickup details require an active approval.');
    return { pickupAddress: 'Fictional demo pickup point · ' + item.area };
  }
  if (id === 'messages' && action === 'recent') {
    const threads = state.requests.filter(row => owned(row) || row.receiverId === user.id);
    return state.messages.filter(message => threads.some(row => row.id === message.requestId)).sort(newest).slice(0, 5)
      .map(message => ({ ...message, sent: message.senderId === user.id,
        name: requestView(state, find(threads, message.requestId, 'Conversation')).listingName }));
  }
  if (method === 'POST' && !id) {
    allow(user, requestRoles);
    const item = find(state.listings, body.listingId, 'Listing');
    if (item.ownerId === user.id) fail(400, 'You cannot request your own listing.');
    if (!available(item)) fail(409, 'This listing is no longer available.');
    if (item.audience === 'animal_shelters') {
      if (user.role !== 'ngo' || user.ngoType !== 'animal_shelter') fail(403, 'Only animal shelter NGOs can request this donation.');
      if (body.suitabilityConfirmed !== true) fail(400, 'Confirm that your shelter has assessed the food for suitability.');
    }
    if (state.requests.some(row => row.listingId === item.id && row.receiverId === user.id)) fail(409, 'You already requested this listing.');
    const row = { id: nextId(state.requests), listingId: item.id, receiverId: user.id, status: 'pending', createdAt: now() };
    state.requests.unshift(row);
    notify(state, item.ownerId, 'New request for ' + item.name, '/incoming');
    return row;
  }
  const row = find(state.requests, id, 'Request');
  const item = find(state.listings, row.listingId, 'Listing');
  if (item.ownerId !== user.id && row.receiverId !== user.id) fail(404, 'Request not found.');
  if (method === 'POST' && ['approve', 'reject'].includes(action)) {
    if (item.ownerId !== user.id) fail(404, 'Request not found.');
    if (row.status !== 'pending' || !available(item)) fail(409, 'This request is no longer pending and available.');
    row.status = action === 'approve' ? 'approved' : 'rejected';
    if (row.status === 'approved') {
      item.status = 'reserved';
      for (const other of state.requests) {
        if (other.id === row.id || other.listingId !== item.id || other.status !== 'pending') continue;
        other.status = 'rejected';
        notify(state, other.receiverId, 'Another request was approved for ' + item.name, '/requests');
      }
    }
    notify(state, row.receiverId, 'Request ' + row.status + ' for ' + item.name, '/requests');
    return { status: row.status };
  }
  if (method === 'POST' && action === 'collect') {
    if (row.status !== 'approved') fail(409, 'This request has no active approval.');
    row.status = 'collected';
    row.collectedAt = now();
    item.status = 'collected';
    notify(state, item.ownerId === user.id ? row.receiverId : item.ownerId, 'Collection completed for ' + item.name, '/activity');
    return { status: 'collected' };
  }
  fail(404, 'Demo request action not found.');
}

function chat(state, user, method, id, body) {
  allow(user, requestRoles);
  const row = find(state.requests, id, 'Conversation');
  const item = find(state.listings, row.listingId, 'Listing');
  const incoming = item.ownerId === user.id;
  if (!incoming && row.receiverId !== user.id) fail(403, 'Only the demo participants can open this conversation.');
  const partnerId = incoming ? row.receiverId : item.ownerId;
  const closed = !['pending', 'approved'].includes(row.status) || item.expiresAt <= now() || item.status === 'withdrawn';
  if (method === 'POST') {
    if (closed) fail(409, 'This conversation is closed. You can still read its messages.');
    const text = body.text?.trim();
    if (!text || text.length > 800) fail(400, 'Enter a message of up to 800 characters.');
    state.messages.push({ id: nextId(state.messages), requestId: row.id, senderId: user.id, text, createdAt: now() });
    notify(state, partnerId, 'New message about ' + item.name, '/chat/' + row.id);
  }
  return { name: item.name, partner: nameOf(state, partnerId), incoming, closed, messages: state.messages.filter(message => message.requestId === row.id) };
}

function events(state, user, method, id, action, body) {
  if (method === 'GET') {
    if (id === 'mine') allow(user, ['organiser']);
    if (id === 'joined') allow(user, requestRoles);
    if (!id || id === 'mine' || id === 'joined') return state.events.filter(item => {
      if (id === 'mine') return item.organiserId === user.id;
      if (id === 'joined') return item.participants.includes(user.id);
      return !item.cancelled && item.endsAt > now();
    }).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map(item => eventView(state, item, user));
    const item = find(state.events, id, 'Event');
    if (item.cancelled && item.organiserId !== user?.id && !item.participants.includes(user?.id)) fail(404, 'Event not found.');
    return eventView(state, item, user);
  }
  allow(user);
  const item = id && find(state.events, id, 'Event');
  if (action === 'join') {
    allow(user, requestRoles);
    if (item.cancelled || item.startsAt <= now()) fail(409, 'This event is no longer taking joins.');
    if (item.organiserId === user.id) fail(400, 'You already organise this event.');
    if (!item.participants.includes(user.id)) {
      if (item.participants.length >= item.maxSeats) fail(409, 'This event is full.');
      item.participants.push(user.id);
      notify(state, user.id, 'You joined ' + item.name, '/events/joined');
    }
    return eventView(state, item, user);
  }
  allow(user, ['organiser']);
  if (item && item.organiserId !== user.id) fail(404, 'Event not found.');
  if (method === 'DELETE') {
    item.cancelled = true;
    for (const id of item.participants) notify(state, id, item.name + ' was cancelled.', '/events/' + item.id);
    return null;
  }
  const maxSeats = Number(body.maxSeats);
  if (!item && !body.venue?.trim()) fail(400, 'Enter a venue address.');
  if (!(Date.parse(body.startsAt) > Date.now()) || !(Date.parse(body.endsAt) > Date.parse(body.startsAt)) ||
      !Number.isInteger(maxSeats) || maxSeats < (item?.participants.length || 1) ||
      !body.name?.trim() || !body.area?.trim() || !body.description?.trim()) fail(400, 'Check the event details, dates and capacity.');
  const result = item || { id: 'event-' + crypto.randomUUID(), organiserId: user.id, participants: [], cancelled: false };
  const { name, description, area, startsAt, endsAt } = body;
  Object.assign(result, { name, description, area, startsAt, endsAt, maxSeats });
  if (body.venue?.trim()) result.venue = body.venue.trim();
  if (!item) state.events.push(result);
  else for (const id of item.participants) notify(state, id, name + ' was updated.', '/events/' + item.id);
  return eventView(state, result, user);
}

function account(state, user, method, section, id, body) {
  allow(user);
  if (section === 'profile') {
    if (method === 'PATCH') {
      for (const key of ['name', 'organisation', 'bio', 'area']) if (typeof body[key] === 'string') user[key] = body[key].trim();
      if (typeof body.notificationsEnabled === 'boolean') user.notificationsEnabled = body.notificationsEnabled;
    }
    return user;
  }
  if (section === 'saved') {
    allow(user, requestRoles);
    const saved = state.saved[user.id] || [];
    if (method === 'GET') return saved.map(id => state.listings.find(item => item.id === id))
      .filter(item => item && item.status !== 'withdrawn').map(item => listingView(state, item));
    if (method === 'PUT') {
      const item = find(state.listings, id, 'Listing');
      if (item.status === 'withdrawn') fail(404, 'Listing not found.');
      if (!saved.includes(id)) saved.unshift(id);
      state.saved[user.id] = saved;
    } else {
      state.saved[user.id] = saved.filter(item => item !== id);
    }
    return null;
  }
  if (section === 'notifications') {
    const items = state.notifications.filter(item => item.userId === user.id);
    if (method === 'GET') return { items, unread: items.filter(item => !item.readAt).length };
    for (const item of items) if (id === 'read' || String(item.id) === id) item.readAt ||= now();
    return null;
  }
  if (section === 'reports') {
    if (method === 'POST') {
      const item = find(state.listings, body.listingId, 'Listing');
      if (item.ownerId === user.id || item.status === 'withdrawn') fail(400, 'This listing cannot be reported.');
      if (state.reports.some(row => row.listingId === item.id && row.userId === user.id)) fail(409, 'You already reported this listing.');
      const report = { id: nextId(state.reports), userId: user.id, listingId: item.id, reason: body.reason,
        notes: body.notes, status: 'open', createdAt: now() };
      state.reports.unshift(report);
      return report;
    }
    allow(user, ['admin']);
    if (method === 'GET') return state.reports.map(report => ({ ...report, listingName: find(state.listings, report.listingId, 'Listing').name }));
    const report = find(state.reports, id, 'Report');
    if (report.status !== 'open') fail(409, 'This report was already resolved.');
    if (body.action === 'remove') withdraw(state, find(state.listings, report.listingId, 'Listing'));
    else if (body.action === 'dismiss') report.status = 'dismissed';
    else fail(400, 'Choose a moderation action.');
    return null;
  }
  fail(404, 'Demo account page not found.');
}

export async function demoApi(path, options) {
  const state = read();
  const user = state.users.find(item => item.id === state.userId);
  const url = new URL(path, window.location.origin);
  const [section, id, action] = url.pathname.split('/').filter(Boolean);
  const method = options.method || 'GET';
  const body = options.body || {};
  let result;
  expire(state);
  if (section === 'auth') result = authentication(state, user, method, id, body);
  else if (section === 'listings') result = listings(state, user, method, id, body, url.searchParams);
  else if (section === 'requests') result = requests(state, user, method, id, action, body);
  else if (section === 'chat') result = chat(state, user, method, id, body);
  else if (section === 'events') result = events(state, user, method, id, action, body);
  else if (section === 'account') result = account(state, user, method, id, action, body);
  else if (section === 'impact') result = stats(state);
  else if (section === 'admin') {
    allow(user, ['admin']);
    if (id === 'users') result = state.users;
    if (id === 'stats') result = stats(state);
    if (id === 'listings' && method === 'GET') result = state.listings.map(item => listingView(state, item));
    if (id === 'listings' && method === 'DELETE') result = withdraw(state, find(state.listings, action, 'Listing'));
  } else fail(404, 'Demo page not found.');
  if (method !== 'GET') {
    write(state);
    if (section !== 'auth') window.dispatchEvent(new Event('grably-demo-update'));
  }
  return result ?? null;
}
