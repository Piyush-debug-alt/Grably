const { Schema, model } = require('mongoose');

const categories = ['Cooked food', 'Groceries', 'Produce', 'Bakery', 'Other'];
const units = ['g', 'kg', 'ml', 'L', 'pieces', 'packets', 'items', 'servings'];
const countUnits = ['pieces', 'packets', 'items', 'servings'];

function requiresPhoto() {
  return !this.demo;
}

const listingSchema = new Schema({
  demo: { type: Boolean, default: false },
  ownerId: { type: Number, required: true, index: true },
  ownerName: { type: String, required: true },
  donorKind: String,
  eventId: { type: Schema.Types.ObjectId, ref: 'Event' },
  name: { type: String, required: true, maxlength: 100 },
  description: { type: String, maxlength: 1000 },
  diet: { type: String, enum: ['unspecified', 'vegetarian', 'vegan', 'non-vegetarian'], default: 'unspecified' },
  ingredients: { type: String, maxlength: 400 },
  allergens: { type: String, maxlength: 250 },
  storage: { type: String, maxlength: 250 },
  preparedAt: Date,
  pickupWindow: { type: String, maxlength: 120 },
  category: { type: String, enum: categories, required: true },
  quantity: { type: Number, required: true, min: 0.01, max: 100000 },
  unit: { type: String, enum: units, required: true },
  type: { type: String, enum: ['donation', 'sale'], required: true },
  audience: { type: String, enum: ['people', 'animal_shelters'], default: 'people' },
  foodCondition: { type: String, maxlength: 400 },
  intendedAnimals: { type: String, maxlength: 150 },
  price: { type: Number, min: 0.01, max: 100000 },
  area: { type: String, required: true, maxlength: 100 },
  pickupAddress: { type: String, required: true, maxlength: 250, select: false },
  pickupPoint: {
    type: new Schema({
      lat: { type: Number, required: true, min: -90, max: 90 },
      lng: { type: Number, required: true, min: -180, max: 180 },
    }, { _id: false }),
    select: false,
  },
  captureHash: { type: String, required: requiresPhoto, select: false },
  capturedAt: { type: Date, required: requiresPhoto },
  imageUrl: { type: String, required: requiresPhoto },
  imageKey: { type: String, required: requiresPhoto, select: false },
  mediaHidden: { type: Boolean, default: false },
  mediaRemoved: { type: Boolean, default: false, select: false },
  location: {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  expiresAt: { type: Date, required: true },
  status: { type: String, enum: ['available', 'reserved', 'collected', 'expired', 'withdrawn'], default: 'available' },
}, { timestamps: true });
listingSchema.index({ location: '2dsphere' });
listingSchema.index({ status: 1, expiresAt: 1 });

const eventSchema = new Schema({
  demo: { type: Boolean, default: false },
  organiserId: { type: Number, required: true, index: true },
  organiserName: String,
  name: { type: String, required: true, maxlength: 100 },
  description: { type: String, required: true, maxlength: 1000 },
  area: { type: String, required: true, maxlength: 100 },
  venue: { type: String, maxlength: 250 },
  startsAt: { type: Date, required: true, index: true },
  endsAt: { type: Date, required: true },
  maxSeats: { type: Number, required: true, min: 1, max: 10000 },
  participants: { type: [Number], default: [] },
  cancelled: { type: Boolean, default: false },
}, { timestamps: true });

const messageSchema = new Schema({
  requestId: { type: Number, required: true },
  listingId: { type: String, required: true },
  senderId: { type: Number, required: true },
  receiverId: { type: Number, required: true },
  text: { type: String, required: true, maxlength: 800 },
}, { timestamps: { createdAt: true, updatedAt: false } });
messageSchema.index({ requestId: 1, createdAt: -1 });

const Listing = model('Listing', listingSchema);
const Event = model('Event', eventSchema);
const Message = model('Message', messageSchema);

module.exports = { Listing, Event, Message, categories, units, countUnits };
