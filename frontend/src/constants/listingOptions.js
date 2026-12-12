// Frontend categories and units match the backend listing schema.

export const CATEGORIES = [
  { value: 'Cooked food', label: 'Cooked food', icon: 'cooked', art: '/categories/cooked.svg' },
  { value: 'Groceries', label: 'Groceries', icon: 'groceries', art: '/categories/groceries.svg' },
  { value: 'Produce', label: 'Fruit & vegetables', icon: 'produce', art: '/categories/produce.svg' },
  { value: 'Bakery', label: 'Bakery', icon: 'bakery', art: '/categories/bakery.svg' },
  { value: 'Other', label: 'Other', icon: 'groceries', art: '/categories/other.svg' },
];

export const LISTING_TYPES = [
  { value: 'donation', label: 'Free donations', icon: 'donation' },
  { value: 'sale', label: 'Surplus sales', icon: 'sale' },
];

export const UNITS = [
  { value: 'g', label: 'Grams (g)' }, { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'ml', label: 'Millilitres (ml)' }, { value: 'L', label: 'Litres (L)' },
  { value: 'pieces', label: 'Pieces' }, { value: 'packets', label: 'Packets' },
  { value: 'items', label: 'Items' }, { value: 'servings', label: 'Servings' },
];

export const unitLabel = value => UNITS.find(unit => unit.value === value)?.label || value;
export const countUnits = ['pieces', 'packets', 'items', 'servings'];
