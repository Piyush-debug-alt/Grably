import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, formatDate, foodQuantity, owners, position, receivers, roleNames, useClock, useResource, demoMode } from './api';
import { demoAccounts, resetDemo } from './demo';
import { demoAreaLocations } from './demoData';
import { CATEGORIES, LISTING_TYPES } from './constants/listingOptions';
import { ConfirmButton, SaveButton, useAuth } from './auth';
import { FoodSearch, ListingCard, ListingViews, ResultsMap } from './Listings';
import { CategoryIcon, Icon } from './Icons';

export function Profile() {
  const { setUser } = useAuth();
  const { data, error } = useResource('/account/profile');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setMessage('');
    setFailure('');
    try {
      setUser(await api('/account/profile', { method: 'PATCH', body }));
      setMessage('Profile saved.');
    } catch (error) {
      setFailure(error.message);
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p role={error ? 'alert' : 'status'}>{error || 'Loading profile…'}</p>;
  return <section className="panel narrow">
    <Link to="/activity" className="back-link">Back to activity</Link>
    <span className="avatar" aria-hidden="true">{data.name.split(' ').map(word => word[0]).slice(0, 2).join('')}</span>
    <h1>My profile</h1><p className="muted">{data.email} · {data.role === 'ngo'
      ? (data.ngoType === 'animal_shelter' ? 'Animal Shelter' : 'Food Relief NGO') + ' (self-declared)'
      : roleNames[data.role]}</p>
    <form className="fields" onSubmit={save}>
      <label>Display name<input name="name" maxLength="80" defaultValue={data.name} required /></label>
      {['donor', 'ngo', 'organiser'].includes(data.role) && <label>Organisation or business<input name="organisation" maxLength="100" defaultValue={data.organisation} /></label>}
      <label>About you<textarea name="bio" rows="3" maxLength="350" defaultValue={data.bio} /></label>
      <label>City or service area<input name="area" maxLength="100" defaultValue={data.area} /></label>
      <button disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
    </form>
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {message && <p className="notice toast" role="status">{message}</p>}
  </section>;
}

export function Settings({ theme, toggleTheme }) {
  const { user, setUser, signIn } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function changeAccount(event) {
    event.preventDefault();
    setError('');
    try {
      await signIn('demo', { id: new FormData(event.currentTarget).get('account') });
      navigate('/marketplace');
    } catch (error) {
      setError(error.message);
    }
  }

  async function changeNotifications(event) {
    setError('');
    setSaved(false);
    try {
      setUser(await api('/account/profile', { method: 'PATCH', body: { notificationsEnabled: event.target.checked } }));
      setSaved(true);
    } catch (error) {
      setError(error.message);
    }
  }

  return <><div><h1>Account settings</h1><p className="muted">Choose how Grably appears and manage your account.</p></div>
    <section className="settings-section"><h2>Appearance</h2>
      <p>Current theme is {theme}. Your preference is kept in this browser.</p>
      <button type="button" className="secondary" onClick={toggleTheme}>Switch to {theme === 'dark' ? 'light' : 'dark'} mode</button>
    </section>
    <section className="settings-section"><h2>Profile</h2><Link to="/profile">Edit profile</Link></section>
    <section className="settings-section"><h2>Notifications</h2>
      {demoMode ? <label className="check-label"><input type="checkbox" checked={user.notificationsEnabled !== false}
        onChange={changeNotifications} /> Receive new demo notifications</label>
        : <Link to="/notifications">Review notifications and mark them as read</Link>}
      {saved && <p role="status">Preference saved.</p>}
    </section>
    {demoMode && <section id="demo-accounts" className="settings-section"><h2>Demo accounts</h2>
      <p>Switch roles to practise workflows. These accounts are for UI testing.</p>
      <form className="fields status-filter" onSubmit={changeAccount}>
        <label>Demo account<select name="account" defaultValue={user.id}>
          {demoAccounts().map(item => <option value={item.id} key={item.id}>{item.name} · {roleNames[item.role]}</option>)}
        </select></label><button>Switch account</button>
      </form>
      <ConfirmButton destructive prompt="Reset Grably demo data in this browser?" onConfirm={resetDemo}>Reset demo data</ConfirmButton>
    </section>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </>;
}

export function Notifications({ resource, page = false, open, toggle, close }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, error: loadError, reload } = resource;

  async function read(id) {
    setError('');
    setBusy(true);
    try {
      await api('/account/notifications' + (id ? '/' + id : '') + '/read', { method: 'PATCH' });
      reload();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return <div className={page ? 'notification-page' : 'notification-menu'} data-account-panel={page ? undefined : 'notifications'}>
    {!page && <button className="secondary" aria-label={'Notifications, ' + (data?.unread ?? 0) + ' unread'} title="Notifications" aria-controls="notifications" aria-expanded={open} onClick={() => { toggle(); if (!open) reload(); }}>
      <Icon name="bell" />
      {data?.unread > 0 && <span>{data.unread}</span>}
    </button>}
    {(page || open) && <section id={page ? 'notification-list' : 'notifications'} className={page ? 'notification-list' : 'panel notification-panel'} aria-label="Notifications">
      <div className="heading">{page ? <h1>Notifications</h1> : <h2>Notifications</h2>}<button className="secondary" disabled={busy || !data?.unread} onClick={() => read()}>Mark all as read</button></div>
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {!data?.items.length && !loadError && <p>{data ? 'No notifications yet.' : 'Loading notifications…'}</p>}
      {data?.items.map(item => <article className={item.readAt ? 'notification' : 'notification unread'} key={item.id}>
        <Link className="notification-link" to={item.link} onClick={() => { if (!item.readAt) read(item.id); close?.(); }}>
          <Icon name={item.link.startsWith('/chat') ? 'chat' : item.link.startsWith('/events') ? 'calendar' : 'inbox'} size={16} />
          <span>{item.message}{!item.readAt && <span className="sr-only"> (Unread)</span>}</span>
        </Link>
        <small title={formatDate(item.createdAt)}>{relativeTime(item.createdAt)}</small>
        {!item.readAt && <button className="secondary" disabled={busy} onClick={() => read(item.id)}>Mark as read</button>}
      </article>)}
      {!page && <Link className="notification-all" to="/notifications" onClick={close}>View all notifications</Link>}
    </section>}
  </div>;
}

function relativeTime(value) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  if (!Number.isFinite(minutes)) return '';
  if (!minutes) return 'Just now';
  const unit = minutes >= 1440 ? 'day' : minutes >= 60 ? 'hour' : 'minute';
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-Math.floor(minutes / { day: 1440, hour: 60, minute: 1 }[unit]), unit);
}

export function Saved() {
  const [params, setParams] = useSearchParams();
  const { data, error, reload } = useResource('/account/saved');
  const now = useClock();
  const type = params.get('type') || '';
  const view = params.get('view') || 'grid';
  const listings = useMemo(() => data?.filter(item => !type || item.type === type), [data, type]);
  const expiredCount = listings?.filter(item => item.status === 'available' && Date.parse(item.expiresAt) <= now).length;
  // Keep Leaflet markers stable while the countdown ticks.
  const available = useMemo(() => listings?.filter(item => item.status === 'available' && Date.parse(item.expiresAt) > Date.now()) || [],
    [listings, expiredCount]);
  function change(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  return <section className="saved-workspace"><h1>Saved food</h1>
    <div className="results-toolbar">
      <label className="sort-control">Listing type <select value={type} onChange={event => change('type', event.target.value)}>
        <option value="">All food</option><option value="donation">Donations</option><option value="sale">For sale</option>
      </select></label>
      <ListingViews view={view} onChange={value => change('view', value === 'grid' ? '' : value)} />
    </div>
    {(error || !data) && <p role={error ? 'alert' : 'status'}>{error || 'Loading saved food…'}</p>}
    {listings?.length === 0 && <p>No saved {type === 'donation' ? 'donations' : type === 'sale' ? 'sales' : 'food'} yet. <Link to="/browse">Explore food</Link></p>}
    {view === 'map' && data && <ResultsMap listings={available} now={now} onSavedChange={reload} saved />}
    {view !== 'map' && listings && <div className={view === 'list' ? 'listing-rows' : 'cards'}>
      {listings.map(item => available.includes(item)
        ? <ListingCard key={item.id} listing={item} now={now} onSavedChange={reload} />
        : <article className="panel" key={item.id}><h2>{item.name}</h2>
          <p>{item.status === 'available' ? 'Expired' : item.status}</p><SaveButton id={item.id} name={item.name} onChange={reload} />
        </article>)}
    </div>}
  </section>;
}

const marketCategories = [
  ...CATEGORIES.map(({ value, label }) => [label, 'category', value]),
  ...LISTING_TYPES.map(({ value, label }) => [label, 'type', value]),
];

function takeListings(resource, used, now, limit) {
  const rows = [];
  for (const item of resource.data?.listings || []) {
    if (used.has(item.id) || Date.parse(item.expiresAt) <= now) continue;
    rows.push(item);
    used.add(item.id);
    if (rows.length === limit) break;
  }
  return rows;
}

export function Marketplace({ area, setArea, nearby, setNearby }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const now = useClock();
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationOpen, setLocationOpen] = useState(false);
  const scope = new URLSearchParams();
  if (!demoMode) scope.set('excludeDemo', '1');
  if (area) scope.set('area', area);
  if (nearby) {
    scope.set('lat', nearby.lat);
    scope.set('lng', nearby.lng);
  }
  const available = useResource('/listings?' + new URLSearchParams({ ...Object.fromEntries(scope), sort: 'newest' }));
  const donations = useResource('/listings?' + new URLSearchParams({ ...Object.fromEntries(scope), type: 'donation' }));
  const sales = useResource('/listings?' + new URLSearchParams({ ...Object.fromEntries(scope), type: 'sale' }));
  const expiring = useResource('/listings?' + new URLSearchParams({ ...Object.fromEntries(scope), expiresWithin: '24', sort: 'expiry' }));
  const events = useResource(demoMode ? '/events' : '/events?excludeDemo=1');
  const used = new Set();
  const local = area || nearby ? takeListings(available, used, now, 4) : [];
  const urgent = takeListings(expiring, used, now, 2);
  const recent = takeListings(available, used, now, user.role === 'ngo' ? 2 : 3);
  const free = takeListings(donations, used, now, 3);
  const priced = takeListings(sales, used, now, 3);
  const all = [available, donations, sales, expiring];
  const loading = all.some(item => !item.data && !item.error);
  const upcoming = events.data?.filter(event => Date.parse(event.startsAt) > now).slice(0, 3);
  const isNgo = user.role === 'ngo';

  function explore(filters = {}) {
    const params = new URLSearchParams(filters);
    if (area) params.set('area', area);
    if (nearby) params.set('nearby', '1');
    return '/browse' + (params.size ? '?' + params : '');
  }

  function search(q) {
    const filters = {};
    if (q) filters.q = q;
    navigate(explore(filters));
  }

  async function findNearby() {
    setLocationError('');
    setLocating(true);
    try {
      setNearby(await position());
      setArea('');
      setLocationOpen(false);
    } catch (error) { setLocationError(error.message); }
    finally { setLocating(false); }
  }

  return <>
    <section className="market-search-band">
      <div><h1>Find food for local pickup</h1><p className="muted">{isNgo
        ? 'Find free donations or paid food and arrange collection for your organisation.'
        : 'Shop surplus groceries or find a free meal nearby.'}</p></div>
      <div className="market-tools">
        <details className="market-location" open={locationOpen} onToggle={event => setLocationOpen(event.currentTarget.open)}>
          <summary><Icon name="location" />
            <span>{area || (nearby ? 'Within 10 km of you' : 'Pickup area')}</span><Icon name="chevron" size={16} />
          </summary>
          <div className="panel market-location-panel">
            <form className="fields" onSubmit={event => {
              event.preventDefault();
              setArea(new FormData(event.currentTarget).get('area').trim());
              setNearby(null);
              setLocationError('');
              setLocationOpen(false);
            }}>
              <label>Pickup area<input key={area} name="area" maxLength="80" placeholder="Neighbourhood or city" defaultValue={area}
                list={demoMode ? 'demo-areas' : undefined} /></label>
              {demoMode && <datalist id="demo-areas">{Object.keys(demoAreaLocations).map(city => <option key={city} value={city} />)}</datalist>}
              <button>Set area</button>
            </form>
            <div className="actions">
              <button className="secondary" disabled={locating} onClick={findNearby}>{locating ? 'Locating…' : 'Use my location'}</button>
              {(area || nearby) && <button className="secondary" onClick={() => { setArea(''); setNearby(null); setLocationError(''); setLocationOpen(false); }}>Clear area</button>}
            </div>
            {locationError && <p role="alert" className="notice error">{locationError}</p>}
          </div>
        </details>
        <FoodSearch onSearch={search} />
        <Link className="button secondary market-filter-link" to={explore() + '#browse-filters'}><Icon name="filter" size={16} /> Filters</Link>
      </div>
    </section>
    {owners.includes(user.role) && <section className="market-surplus" aria-labelledby="market-surplus-heading">
      <h2 id="market-surplus-heading">Have surplus food?</h2>
      <div className="actions">
        <Link className="button" to="/listings/new?type=sale"><Icon name="sale" size={16} /> Sell Food</Link>
        <Link className="button secondary" to="/listings/new?type=donation"><Icon name="donation" size={16} /> Donate Food</Link>
      </div>
    </section>}
    {isNgo && <p className="muted market-role-note">Track your collections in <Link to="/requests">My Requests</Link>.
      {demoMode && <> <Link to="/settings#demo-accounts">Switch demo account</Link></>}
    </p>}
    <nav className="market-categories" aria-label="Food categories">
      {marketCategories.map(([label, key, value]) => <Link key={label} to={explore({ [key]: value })}>
        <CategoryIcon name={value} />{label}
      </Link>)}
    </nav>
    <Link className="button secondary" to={explore({ audience: 'animal_shelters' })}>Animal shelter donations</Link>
    {loading ? <p role="status">Loading food listings…</p> : <>
      <MarketShelf title={area ? 'Available in ' + area : 'Available near you'} listings={local} now={now} nearby={nearby} to={explore()} />
      {isNgo && <MarketShelf title="Free food donations" listings={free} now={now} nearby={nearby} to={explore({ type: 'donation' })} />}
      <MarketShelf title="Recently added" listings={recent} now={now} nearby={nearby} to={explore({ sort: 'newest' })} />
      <MarketShelf title="Expiring soon" listings={urgent} now={now} nearby={nearby} to={explore({ expiresWithin: '24', sort: 'expiry' })} />
      {!isNgo && <MarketShelf title="Free food donations" listings={free} now={now} nearby={nearby} to={explore({ type: 'donation' })} />}
      <MarketShelf title="Surplus for sale" listings={priced} now={now} nearby={nearby} to={explore({ type: 'sale' })} />
      {!used.size && <p className="market-empty">{all.every(item => item.error) ? 'Food listings are temporarily unavailable.' :
        area || nearby ? 'No available food in this area right now.' : 'No food is listed for pickup right now.'} <Link to="/browse">Explore Food</Link></p>}
    </>}
    <section className="market-section">
      <div className="heading"><h2>Upcoming events</h2><Link to="/events">Explore events</Link></div>
      {!events.data && <p role={events.error ? 'alert' : 'status'}>{events.error || 'Loading events…'}</p>}
      {upcoming?.length === 0 && <p>No upcoming events yet.</p>}
      {upcoming?.map(event => <div className="market-event" key={event.id}>
        <Link className="with-icon" to={'/events/' + event.id}><Icon name="calendar" size={16} />{event.name}</Link><span>{event.area} · {formatDate(event.startsAt)}</span>
        <small>{event.remainingSeats ? event.remainingSeats + ' seats available' : 'Full'}</small>
      </div>)}
    </section>
    {user.role !== 'admin' && <MarketActivity />}
  </>;
}

function MarketShelf({ title, listings, now, to, nearby }) {
  if (!listings.length) return null;
  return <section className="market-section">
    <div className="heading"><h2>{title}</h2><Link className="with-icon" to={to} aria-label={'View all: ' + title}>View all <Icon name="arrowRight" size={16} /></Link></div>
    <div className="cards">{listings.map(item => <ListingCard key={item.id} listing={item} now={now} nearby={nearby} />)}</div>
  </section>;
}

function MarketActivity() {
  const { user, savedIds } = useAuth();
  const sharing = owners.includes(user.role);
  const outgoing = receivers.includes(user.role);
  const path = sharing ? '/incoming' : '/requests';
  const { data } = useResource(sharing || outgoing ? '/requests/' + (sharing ? 'incoming' : 'mine') : null);
  const pending = data?.filter(item => item.status === 'pending').length;
  const approved = data?.filter(item => item.status === 'approved').length;
  return <section className="market-section market-activity">
    <div className="heading"><h2>Your activity</h2><Link to="/activity">My Activity</Link></div>
    <div className="actions">
      {pending !== undefined && <Link to={path + '?status=pending'}>{pending} {sharing ? 'incoming' : 'pending'} {pending === 1 ? 'request' : 'requests'}</Link>}
      {approved !== undefined && <Link to={path + '?status=approved'}>{approved} approved {approved === 1 ? 'pickup' : 'pickups'}</Link>}
      {sharing && outgoing && <Link to="/requests">My requests</Link>}
      <Link to="/saved">{savedIds.length} saved {savedIds.length === 1 ? 'listing' : 'listings'}</Link>
      {user.role === 'organiser' && <><Link to="/events/new">Create an event</Link><Link to="/events/mine">Manage my events</Link></>}
    </div>
  </section>;
}

export function AccountNavigation() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const sharing = owners.includes(user.role);
  const collecting = receivers.includes(user.role);
  const groups = [
    ['Overview', [['Overview', '/activity', 'activity']]],
    ['Food sharing', sharing ? [['My Listings', '/listings/manage', 'box'], ['Incoming Requests', '/incoming', 'inbox']] : []],
    ['Food collection', [
      ...(collecting ? [['My Requests', '/requests', 'inbox']] : []),
      ...(sharing || collecting ? [['Pickups', '/pickups', 'location'], ['Collection History', '/collection-history', 'clock']] : []),
      ...(collecting ? [['Saved Food', '/saved', 'heart']] : []),
    ]],
    ['Community', [
      ...(sharing || collecting ? [['Messages', '/messages', 'chat']] : []),
      ...(collecting ? [['My Events', user.role === 'organiser' ? '/events/mine' : '/events/joined', 'calendar']] : []),
      ...(sharing || collecting ? [['Personal Impact', '/my-impact', 'activity']] : []),
    ]],
    ['Account', [['Notifications', '/notifications', 'bell'], ['Profile', '/profile', 'user'], ['Settings', '/settings', 'settings']]],
  ];
  function destination(path) {
    return path === '/saved' && user.role === 'ngo' ? '/saved?type=donation' : path;
  }

  return <aside className="account-sidebar">
    <nav aria-label="My Activity sections" className="account-sections">
      {groups.filter(([, links]) => links.length).map(([heading, links]) => <section key={heading} aria-label={heading}>
        {heading !== 'Overview' && <h2>{heading}</h2>}
        {links.map(([label, to, icon]) => <Link className="with-icon" key={to} to={destination(to)} aria-current={location.pathname === to ? 'page' : undefined}>
          <Icon name={icon} size={17} />{label}
        </Link>)}
      </section>)}
    </nav>
    <label className="account-section-picker">Account section<select value={location.pathname} onChange={event => navigate(destination(event.target.value))}>
      {groups.filter(([, links]) => links.length).map(([heading, links]) => <optgroup key={heading} label={heading}>
        {links.map(([label, to]) => <option key={to} value={to}>{label}</option>)}
      </optgroup>)}
    </select></label>
  </aside>;
}

export function PersonalImpact() {
  const { user } = useAuth();
  const incoming = useResource(owners.includes(user.role) ? '/requests/incoming' : null);
  const outgoing = useResource(receivers.includes(user.role) ? '/requests/mine' : null);
  return <><div><h1>Personal impact</h1><p className="muted">Completed pickups, measured in their original units.</p></div>
    {(incoming.error || outgoing.error) && <p className="notice error" role="alert">{incoming.error || outgoing.error}</p>}
    {incoming.data && <section className="settings-section"><h2>Food you shared</h2>
      <Contributions completed={incoming.data.filter(item => item.status === 'collected')} />
    </section>}
    {outgoing.data && <section className="settings-section"><h2>Food you collected</h2>
      <Contributions completed={outgoing.data.filter(item => item.status === 'collected')} />
    </section>}
    {!owners.includes(user.role) && !receivers.includes(user.role) && <p>Your account has no personal collection activity. <Link to="/impact">See community impact</Link>.</p>}
  </>;
}

export function Activity({ notifications }) {
  const { user } = useAuth();
  const organiser = user.role === 'organiser';
  return <>
    <header className="activity-intro"><h1>My activity</h1><p>{user.name} <span className="muted">· {roleNames[user.role]}</span></p>
      {owners.includes(user.role) && <div className="actions"><Link className="button" to="/listings/new?type=sale">Sell food</Link><Link className="button secondary" to="/listings/new?type=donation">Donate food</Link></div>}
    </header>
    {user.role === 'admin' ? <p>Review reports, listings, events and users in <Link to="/admin">Administration</Link>.</p> : <>
      {organiser && <OrganiserEvents />}
      {owners.includes(user.role) && <DonorDashboard organiser={organiser} />}
      {receivers.includes(user.role) && <ReceiverDashboard ngo={user.role === 'ngo'} />}
      <div className="dashboard-columns"><RecentMessages /><RecentNotifications resource={notifications} /></div>
    </>}
  </>;
}

function Metric({ label, count, to }) {
  return <div className="panel">{to ? <Link to={to}>{label}</Link> : label}<strong>{count ?? '–'}</strong></div>;
}

function DonorDashboard({ organiser }) {
  const listings = useResource('/listings/mine');
  const requests = useResource('/requests/incoming');
  const completed = requests.data?.filter(item => item.status === 'collected');
  const pending = requests.data?.filter(item => item.status === 'pending');
  const approved = requests.data?.filter(item => item.status === 'approved');
  const expiring = listings.data?.filter(item => item.status === 'available' && Date.parse(item.expiresAt) - Date.now() <= 6 * 60 * 60 * 1000);
  const linked = organiser && listings.data?.filter(item => item.eventId);
  return <>
    <div className="heading">
      <h2>Food sharing</h2>
      <Link to="/listings/manage">Manage listings</Link>
    </div>
    {(listings.error || requests.error) && <p role="alert" className="notice error">{listings.error || requests.error}</p>}
    <div className="cards stats">
      <Metric label="Active listings" to="/listings/manage?status=available" count={listings.data?.filter(item => item.status === 'available').length} />
      <Metric label="Pending requests" to="/incoming?status=pending" count={pending?.length} />
      <Metric label="Approved pickups" to="/pickups?side=sharing" count={approved?.length} />
    </div>
    <div className="dashboard-columns">
      <section className="dashboard-section">
        <div className="heading"><h2>Requests awaiting approval</h2><Link to="/incoming?status=pending">Review requests</Link></div>
        {pending?.length === 0 && <p>No requests waiting for approval.</p>}
        {pending?.slice(0, 3).map(item => <div className="record" key={item.id}><div><strong>{item.listingName}</strong><p>{item.receiverName}</p></div><Link to={'/incoming?status=pending#request-' + item.id}>Review request</Link></div>)}
      </section>
      <section className="dashboard-section">
        <div className="heading"><h2>Expiring soon</h2><Link to="/listings/manage?status=available">Manage active listings</Link></div>
        {expiring?.length === 0 && <p>No active listings expire within six hours.</p>}
        {expiring?.slice(0, 3).map(item => <div className="record" key={item.id}><Link to={'/listings/' + item.id + '/edit'}>{item.name}</Link><span>{formatDate(item.expiresAt)}</span></div>)}
      </section>
      <section className="dashboard-section">
        <div className="heading"><h2>Approved pickups</h2><Link to="/pickups?side=sharing">View pickups</Link></div>
        {approved?.length === 0 && <p>No approved pickups are waiting for collection.</p>}
        {approved?.slice(0, 3).map(item => <div className="record" key={item.id}><strong>{item.listingName}</strong><Link to={'/chat/' + item.id}>Open chat</Link></div>)}
      </section>
      <Contributions completed={completed} />
      <CollectionHistory items={completed} to="/collection-history?side=sharing" />
    </div>
    {organiser && <section className="dashboard-section"><h2>Listings from your events</h2>
      {linked?.length === 0 && <p>No leftover food listings yet.</p>}
      {linked?.map(item => <div className="record" key={item.id}><Link to="/listings/manage">{item.name}</Link><span className="badge">{item.status}</span></div>)}
    </section>}
  </>;
}

function OrganiserEvents() {
  const { data, error } = useResource('/events/mine');
  const ongoing = data?.filter(item => !item.cancelled && Date.parse(item.endsAt) > Date.now());
  const ended = data?.filter(item => !item.cancelled && Date.parse(item.endsAt) <= Date.now());
  return <>
  <div className="heading"><h2>Organised events</h2><div className="actions"><Link className="button" to="/events/new">Create event</Link><Link className="button secondary" to="/events/mine">My events</Link></div></div>
  <div className="dashboard-columns">
    <section className="dashboard-section">
      <div className="heading"><h2>Upcoming and ongoing events</h2><Link to="/events/mine">Manage events</Link></div>
      {!data && <p role={error ? 'alert' : 'status'}>{error || 'Loading events…'}</p>}
      {ongoing?.length === 0 && <p>No upcoming events. <Link to="/events/new">Create an event</Link> to start accepting participants.</p>}
      {ongoing?.map(item => <div className="record" key={item.id}>
        <div><Link to={'/events/' + item.id}>{item.name}</Link><p>{formatDate(item.startsAt)} · {item.joinedCount} joined · {item.remainingSeats} seats left</p></div>
      </div>)}
    </section>
    <section className="dashboard-section">
      <h2>Previous events and leftovers</h2>
      {!data && <p>{error ? 'Ended events are unavailable.' : 'Loading ended events…'}</p>}
      {ended?.length === 0 && <p>After an event ends, you can create a donation linked to that event.</p>}
      {ended?.map(item => <div className="record" key={item.id}>
        <Link to={'/events/' + item.id}>{item.name}</Link>
        <Link to={'/listings/new?event=' + item.id}>Donate leftovers</Link>
      </div>)}
    </section>
  </div></>;
}

function ReceiverDashboard({ ngo }) {
  const { data, error } = useResource('/requests/mine');
  const { savedIds } = useAuth();
  const { data: saved } = useResource(ngo ? '/account/saved' : null);
  const approved = data?.filter(item => item.status === 'approved');
  const history = data?.filter(item => item.status === 'collected');
  const browse = ngo ? '/browse?type=donation' : '/browse#nearby';
  const savedUrl = ngo ? '/saved?type=donation' : '/saved';
  return <>
    <div className="heading"><h2>Requests and pickups</h2><Link to={browse}>{ngo ? 'Find donations' : 'Find nearby food'}</Link></div>
    {error && <p role="alert" className="notice error">{error}</p>}
    <div className="cards stats">
      <Metric label="Pending requests" to="/requests?status=pending" count={data?.filter(item => item.status === 'pending').length} />
      <Metric label="Approved pickups" to="/pickups" count={approved?.length} />
      <Metric label={ngo ? 'Saved donations' : 'Saved listings'} to={savedUrl} count={ngo ? saved?.filter(item => item.type === 'donation').length : savedIds.length} />
    </div>
    <div className="dashboard-columns">
      <section className="dashboard-section">
        <div className="heading"><h2>Approved pickups</h2><Link to="/pickups">Pickup details</Link></div>
        {!data && <p>{error ? 'Pickups are unavailable.' : 'Loading pickups…'}</p>}
        {approved?.length === 0 && <p>Approved requests will appear here with a link to arrange collection.</p>}
        {approved?.slice(0, 3).map(item => <div className="record" key={item.id}>
          <div><strong>{item.listingName}</strong>{item.expiresAt && <p>Collect before {formatDate(item.expiresAt)}</p>}</div>
          <Link to={'/chat/' + item.id}>Open chat</Link>
        </div>)}
      </section>
      <CollectionHistory items={history} to="/collection-history" />
      {ngo && <Contributions completed={history} />}
    </div>
  </>;
}

function CollectionHistory({ items, to }) {
  const recent = items?.slice().sort((a, b) => Date.parse(b.collectedAt) - Date.parse(a.collectedAt));
  return <section className="dashboard-section">
    <div className="heading"><h2>Recent collections</h2><Link to={to}>View history</Link></div>
    {items?.length === 0 && <p>Completed collections will appear here.</p>}
    {recent?.slice(0, 3).map(item => <div className="record" key={item.id}><div><strong>{item.listingName}</strong><small className="record-reference">Request #{item.id}</small></div><span>{foodQuantity(item.quantity, item.unit)}</span></div>)}
  </section>;
}

function Contributions({ completed }) {
  const people = (completed || []).filter(item => item.listing?.audience === 'people');
  const shelters = (completed || []).filter(item => item.listing?.audience === 'animal_shelters');
  return <section className="dashboard-section">
    <h2>Personal impact</h2>
    {completed?.length === 0 && <p>Food totals appear after your first completed collection.</p>}
    {people.length > 0 && <CollectionTotals items={people} label="Food for people" />}
    {shelters.length > 0 && <CollectionTotals items={shelters} label="Food for animal shelters" />}
    {completed?.length > people.length + shelters.length && <p className="muted">Some historical collections could not be classified and are excluded from these totals.</p>}
  </section>;
}

function CollectionTotals({ items, label }) {
  const totals = {};
  for (const item of items) totals[item.unit] = (totals[item.unit] || 0) + Number(item.quantity);
  return <div><h3>{label}</h3>
    <p>{items.filter(item => item.listing?.type === 'donation').length} completed donations · {items.filter(item => item.listing?.type === 'sale').length} completed sales</p>
    <ul className="quantity-list">{Object.entries(totals).map(([unit, value]) =>
      <li key={unit}><strong>{foodQuantity(value, unit)}</strong> collected</li>)}</ul>
  </div>;
}

function RecentMessages() {
  const { data, error } = useResource('/requests/messages/recent');
  return <section className="dashboard-section">
    <h2>Recent messages</h2>
    {!data && <p role={error ? 'alert' : 'status'}>{error || 'Loading messages…'}</p>}
    {data?.length === 0 && <p>No messages yet.</p>}
    {data?.map(item => <div className="record activity-row" key={item.id}>
      <div><Link to={'/chat/' + item.requestId}>{item.name}</Link><p className="activity-preview">{item.sent && 'You: '}{item.text}</p></div>
      <small>{formatDate(item.createdAt)}</small>
    </div>)}
  </section>;
}

function RecentNotifications({ resource }) {
  const { data, error } = resource;
  return <section className="dashboard-section">
    <div className="heading"><h2>Recent activity</h2>{data?.unread > 0 && <span className="badge">{data.unread} unread</span>}</div>
    {!data && <p role={error ? 'alert' : 'status'}>{error || 'Loading activity…'}</p>}
    {data?.items.length === 0 && <p>No recent notifications.</p>}
    {data?.items.slice(0, 5).map(item => <div className="record activity-row" key={item.id}><Link to={item.link}>{item.message}</Link><small>{formatDate(item.createdAt)}</small></div>)}
  </section>;
}
