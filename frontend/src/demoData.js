export const demoAreaLocations = {
  Chandigarh: [76.78, 30.72],
  Mohali: [76.72, 30.70],
  Rajpura: [76.60, 30.48],
};

const food = [
  ['Vegetable pulao', 'Cooked food', 6, 'servings', 0, 0, 10],
  ['Tomatoes and cucumbers', 'Produce', 3, 'kg', 0, 1, 30],
  ['Wholewheat bread', 'Bakery', 4, 'items', 80, 2, 18],
  ['Chana and rice bowls', 'Cooked food', 5, 'servings', 150, 0, 7],
  ['Unopened basmati rice', 'Groceries', 2, 'kg', 120, 1, 144],
  ['Mixed apples', 'Produce', 4, 'kg', 0, 2, 56],
  ['Seasonal greens', 'Produce', 2, 'kg', 55, 0, 28],
  ['Sealed masoor dal', 'Groceries', 3, 'kg', 0, 1, 168],
  ['Plain bread rolls', 'Bakery', 8, 'items', 0, 2, 14],
  ['Oat biscuits', 'Bakery', 3, 'items', 95, 0, 80],
  ['Vegetable poha', 'Cooked food', 4, 'servings', 0, 1, 6],
  ['Carrots and peas', 'Produce', 2, 'kg', 75, 2, 44],
  ['Packaged oats', 'Groceries', 2, 'kg', 110, 0, 120],
  ['Banana bunches', 'Produce', 3, 'kg', 0, 1, 42],
  ['Unopened fruit juice', 'Groceries', 2, 'L', 105, 2, 96],
  ['Dal and chapati', 'Cooked food', 5, 'servings', 0, 0, 4],
  ['Flour and lentils', 'Groceries', 4, 'kg', 0, 1, 72],
  ['Bakery buns', 'Bakery', 6, 'items', 0, 2, -12],
];

export function createDemo() {
  const now = Date.now();
  const at = hours => new Date(now + hours * 3600000).toISOString();
  const users = ['donor', 'receiver', 'ngo', 'organiser', 'admin'].map((role, index) => ({
    id: index + 1, name: 'Fake User ' + (index + 1), role, email: 'fakeuser' + (index + 1) + '@example.test',
    donorKind: index === 0 ? 'household' : '', area: Object.keys(demoAreaLocations)[index % 3],
    createdAt: at(-240), notificationsEnabled: true,
  }));
  const listings = food.map(([name, category, quantity, unit, price, city, expires], index) => {
    const area = Object.keys(demoAreaLocations)[city];
    const owner = users[index === 16 || index % 5 === 3 ? 3 : index % 5 === 1 ? 1 : 0];
    return {
      id: 'food-' + (index + 1), ownerId: owner.id, ownerName: owner.name,
      donorKind: owner.donorKind, name, category, quantity, unit, price: price || null,
      type: price ? 'sale' : 'donation', area, location: { coordinates: demoAreaLocations[area] },
      description: category === 'Cooked food' ? 'Portioned the same day. Coordinate a pickup time before setting out.' : 'Surplus from this week. Arrange a pickup window before visiting.',
      diet: ['Groceries', 'Bakery'].includes(category) ? 'unspecified' : 'vegetarian',
      storage: category === 'Cooked food' ? 'Keep chilled until collection.' : 'Store in a cool, dry place.',
      status: index === 15 ? 'reserved' : index === 16 ? 'collected' : expires < 0 ? 'expired' : 'available',
      createdAt: at(-index), updatedAt: at(-index), expiresAt: at(expires), demo: true,
    };
  });
  const requests = [
    { id: 1, listingId: 'food-1', receiverId: 2, status: 'pending', createdAt: at(-2) },
    { id: 2, listingId: 'food-16', receiverId: 2, status: 'approved', createdAt: at(-1) },
    { id: 3, listingId: 'food-17', receiverId: 3, status: 'collected', createdAt: at(-16), collectedAt: at(-12) },
    { id: 4, listingId: 'food-9', receiverId: 1, status: 'pending', createdAt: at(-1) },
  ];
  const events = [
    ['Neighbourhood pantry exchange', 'Mohali', 48, 50, 12, [2]],
    ['Community grocery sorting', 'Chandigarh', 90, 93, 8, [3]],
    ['Community kitchen lunch', 'Rajpura', -72, -69, 16, [1, 2]],
  ].map(([name, area, starts, ends, maxSeats, participants], index) => ({
    id: 'event-' + (index + 1), organiserId: 4, name, area, startsAt: at(starts), endsAt: at(ends),
    maxSeats, participants, description: 'Help sort surplus groceries and coordinate collection with neighbours.',
  }));
  return {
    userId: null, users, listings, requests, events, saved: { 1: ['food-2'], 2: ['food-3', 'food-5'], 3: ['food-8'] },
    messages: [
      { id: 1, requestId: 2, senderId: 1, text: 'Your pickup is approved. Does 5 pm work?', createdAt: at(-1) },
      { id: 2, requestId: 2, senderId: 2, text: 'Yes, I can collect at 5 pm.', createdAt: at(-0.5) },
    ],
    notifications: [
      { id: 1, userId: 2, message: 'Pickup approved for Dal and chapati', link: '/requests', readAt: null, createdAt: at(-1) },
      { id: 2, userId: 1, message: 'New request for Vegetable pulao', link: '/incoming', readAt: null, createdAt: at(-2) },
      { id: 3, userId: 3, message: 'Collection recorded for Flour and lentils', link: '/requests', readAt: at(-11), createdAt: at(-12) },
    ],
    reports: [
      { id: 1, userId: 3, listingId: 'food-10', reason: 'incorrect category', notes: 'Please check the category.', status: 'open', createdAt: at(-3) },
      { id: 2, userId: 2, listingId: 'food-7', reason: 'misleading', notes: 'Please check the quantity.', status: 'open', createdAt: at(-4) },
    ],
  };
}
