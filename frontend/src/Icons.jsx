const paths = {
  arrowLeft: 'M19 12H5m6-6-6 6 6 6',
  arrowRight: 'M5 12h14m-6-6 6 6-6 6',
  chevron: 'm6 9 6 6 6-6',
  location: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  search: 'M16.5 10.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM15 15l4.5 4.5',
  filter: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  grid: 'M4 4h6v6H4Zm10 0h6v6h-6ZM4 14h6v6H4Zm10 0h6v6h-6Z',
  list: 'M8 6h12M8 12h12m-12 6h12M4 6h.01M4 12h.01M4 18h.01',
  map: 'm3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2Zm6-2v14m6-12v14',
  close: 'm6 6 12 12M18 6 6 18',
  heart: 'M12 20 4.7 12.8a4.7 4.7 0 0 1 6.6-6.7l.7.7.7-.7a4.7 4.7 0 0 1 6.6 6.7Z',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v4l2.5 1.5',
  box: 'm4 8 8-4 8 4v8l-8 4-8-4Zm0 0 8 4 8-4m-8 4v8',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12H4V7a1 1 0 0 1 1-1Zm3-3v6m8-6v6M4 11h16m-11 4h2m3 0h2',
  bell: 'M18 9a6 6 0 0 0-12 0c0 5-3 6-3 8h18c0-2-3-3-3-8m-8 11a2 2 0 0 0 4 0',
  chat: 'M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-6 3v-3H4V6a1 1 0 0 1 1-1Zm3 5h8m-8 3h5',
  email: 'M4 6h16v12H4Zm0 1 8 6 8-6',
  lock: 'M6 10h12v10H6Zm2 0V7a4 4 0 1 1 8 0v3m-4 4v2',
  eye: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Zm11 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  eyeOff: 'm4 4 16 16M10 6l2-.2c6 0 9 6 9 6a14 14 0 0 1-3 3m-3 2a9 9 0 0 1-3 .5c-6 0-9-6-9-6a13 13 0 0 1 3-3',
  user: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM5 20a7 7 0 0 1 14 0',
  settings: 'M4 7h16M4 17h16M9 4v6m6 4v6',
  activity: 'M4 19h16M6 15v-3m6 3V5m6 10V9',
  flag: 'M5 21V4m0 1c5-4 9 3 14-1v10c-5 4-9-3-14 1',
  send: 'M3 11 21 3l-8 18-2-8-8-2Zm8 2 5-5',
  camera: 'M4 7h4l2-3h4l2 3h4v13H4Zm11 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  inbox: 'M4 14l3-8h10l3 8v5H4Zm0 0h5l1 2h4l1-2h5',
  help: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-2 5a2 2 0 1 1 3 1.7c-.8.5-1 1-1 2.3m0 3h.01',
  logout: 'M10 5H5v14h5m2-7h8m-3-3 3 3-3 3',
  cooked: 'M3.5 12h17a8.5 8.5 0 0 1-17 0ZM7 21h10M8 9c-2-2 2-3 0-5m4 5c-2-2 2-3 0-6m4 6c-2-2 2-3 0-5',
  groceries: 'm6 8 2-4h8l2 4 2 12H4Zm0 0h12m-9 4a3 3 0 0 0 6 0',
  produce: 'M12 8C5 3 2.5 10 6 17c2 4 4 4 6 2 2 2 4 2 6-2 3.5-7 1-14-6-9Zm0 0c0-3 2-5 5-5m-5 5c0-2-1-4-3-5',
  bakery: 'M4 14a8 6 0 0 1 16 0v4H4Zm0 4h16m-11-8 2 3m2-4 2 3',
  donation: 'M12 20 4.8 13C.5 9 6 3 12 8c6-5 11.5 1 7.2 5Z M9 12h6m-3-3v6',
  sale: 'M4 5h8l8 8-7 7-9-9Zm5 4h.01',
};

export function Icon({ name, size = 18 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

const foodIcons = { 'Cooked food': 'cooked', Groceries: 'groceries', Produce: 'produce', Bakery: 'bakery' };

export function CategoryIcon({ name, size = 28 }) {
  const icon = foodIcons[name] || name;
  const visual = ['cooked', 'groceries', 'produce', 'bakery', 'donation', 'sale'].includes(icon) ? icon : 'groceries';
  return <span className={'category-icon category-' + visual}><Icon name={visual} size={size} /></span>;
}
