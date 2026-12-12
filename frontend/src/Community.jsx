import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, localFixtures, formatDate, localDate, receivers, roleNames, useClock, useResource } from './api';
import { ConfirmButton, useAuth } from './auth';
import { WorkspaceTabs } from './components/WorkspaceTabs';
import { EventCard } from './components/UpcomingEventCards';

function eventStatus(event, now) {
  if (event.cancelled) return 'Cancelled';
  if (Date.parse(event.endsAt) <= now) return 'Completed';
  if (Date.parse(event.startsAt) <= now) return 'In progress';
  return event.remainingSeats > 0 ? 'Upcoming' : 'Fully booked';
}

export function Events({ mine = false, joined = false }) {
  const { data, error, reload } = useResource(mine ? '/events/mine' : joined ? '/events/joined' : '/events');
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [search, setSearch] = useState('');
  const now = useClock();
  const query = search.trim().toLowerCase();
  const matches = data?.filter(item => [item.name, item.description, item.area, item.organiserName]
    .some(value => value?.toLowerCase().includes(query)));

  async function cancel(id) {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      await api('/events/' + id, { method: 'DELETE' });
      reload();
    } catch (error) {
      setFailure(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h1>{mine || joined ? 'My events' : 'Community events'}</h1>
    {(mine || joined) && user?.role === 'organiser' && <WorkspaceTabs label="My events"
      links={[[ '/events/mine', 'Organised'], ['/events/joined', 'Joined']]} />}
    {(!mine && !joined || user && receivers.includes(user.role)) && <div className="event-toolbar">
      {!mine && !joined && <label className="event-search">Search events<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Event, organiser or area" maxLength="100" /></label>}
      {receivers.includes(user?.role) && <div className="flex flex-wrap gap-3">
        {joined ? <Link className="button secondary" to="/events">Browse events</Link>
          : !mine && <Link className="button secondary" to="/events/joined">My joined events</Link>}
        {user.role === 'organiser' && <>
          {!joined && <Link className="button secondary" to={mine ? '/events' : '/events/mine'}>{mine ? 'Browse events' : 'Manage events'}</Link>}
          <Link className="button" to="/events/new">Create event</Link>
        </>}
      </div>}
    </div>}
    {(error || failure) && <p className="notice error" role="alert">{error || failure}</p>}
    {!data && !error && <p role="status">Loading events…</p>}
    {data?.length === 0 && <p className="panel">{mine ? <>You haven’t organised any events. <Link to="/events/new">Create your first event</Link></>
      : joined ? <>You haven’t joined any events. <Link to="/events">Browse upcoming events</Link></> : 'No upcoming events.'}</p>}
    {data?.length > 0 && matches.length === 0 && <p className="panel">No events match your search.</p>}
    {matches && <div className="cards event-grid">
      {matches.map(item => <EventCard key={item.id} event={item} status={eventStatus(item, now)}
        showSeats={!item.cancelled && Date.parse(item.startsAt) > now}>
        {item.joined && !item.cancelled && <p className="badge">Joined</p>}
        {mine && <p>{item.joinedCount} joined</p>}
        {mine && !item.cancelled && <div className="flex flex-wrap gap-3">
          {Date.parse(item.startsAt) > Date.now() && <>
            <Link className="button secondary" to={'/events/' + item.id + '/edit'}>Edit</Link>
            <ConfirmButton destructive disabled={busy} prompt="Cancel this event?" onConfirm={() => cancel(item.id)}>Cancel event</ConfirmButton>
          </>}
          {Date.parse(item.endsAt) <= Date.now() && <Link className="button" to={'/listings/new?event=' + item.id}>Donate leftovers</Link>}
        </div>}
      </EventCard>)}
    </div>}
  </>;
}

export function EventDetails() {
  const { id } = useParams();
  const { data: event, error, reload } = useResource('/events/' + id);
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [joinedId, setJoinedId] = useState(null);
  const now = useClock();

  async function join() {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      await api('/events/' + id + '/join', { method: 'POST' });
      setJoinedId(id);
      reload();
    } catch (error) {
      setFailure(error.message);
      reload();
    } finally {
      setBusy(false);
    }
  }

  if (!event) return <p role={error ? 'alert' : 'status'}>
    {error ? <>{error} <Link to="/events">Browse other events</Link></> : 'Loading event…'}
  </p>;
  const status = eventStatus(event, now);
  const ownsEvent = user?.id === event.organiserId;
  return <section className="event-detail">
    <Link className="back-link" to="/events">Back to events</Link>
    <div className="event-detail-grid">
      <img className="event-detail-art" src="/illustrations/community-event.svg" alt="" width="360" height="280" />
      <header className="event-summary">
        <p className="event-detail-status">{status}</p>
        <h1>{event.name}</h1>
        <p className="muted">Organised by {event.organiserName || 'a community organiser'}</p>
        <dl className="event-facts">
          <div><dt>When</dt><dd><time dateTime={event.startsAt}>{formatDate(event.startsAt)}</time> to <time dateTime={event.endsAt}>{formatDate(event.endsAt)}</time></dd></div>
          <div><dt>Area</dt><dd>{event.area}</dd></div>
          <div><dt>Seats</dt><dd>{event.cancelled ? 'Cancelled' : event.remainingSeats + ' of ' + event.maxSeats + ' seats available'}</dd></div>
        </dl>
        {failure && <p className="notice error" role="alert">{failure}</p>}
        {receivers.includes(user?.role) && (event.joined || joinedId === id) && <p className="notice" role="status">{event.cancelled ? 'You had joined this event before it was cancelled.' : 'You’ve joined this event.'} <Link to="/events/joined">My joined events</Link></p>}
        {(!user || receivers.includes(user.role)) && !event.joined && joinedId !== id && !ownsEvent && status === 'Upcoming' && <div className="actions">{user
          ? <button disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join event'}</button>
          : <Link className="button" to="/login" state={{ from: '/events/' + id }}>Sign in to join</Link>}</div>}
      </header>
    </div>
    <section className="event-description">
      <h2>About this event</h2><p>{event.description}</p>
      {(ownsEvent || event.joined) && <><h3>Venue</h3><p>{event.venue || 'No detailed venue was provided.'}</p></>}
      {ownsEvent && !event.cancelled && Date.parse(event.startsAt) > now && <div className="actions">
        <Link className="button secondary" to={'/events/' + event.id + '/edit'}>Edit event</Link>
        <Link className="button secondary" to="/events/mine">Manage events</Link>
      </div>}
      {ownsEvent && status === 'Completed' && <Link className="button" to={'/listings/new?event=' + event.id}>Donate leftovers</Link>}
    </section>
  </section>;
}

function EventForm({ item }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const input = Object.fromEntries(new FormData(event.currentTarget));
    if (item && !input.venue.trim()) delete input.venue;
    setError('');
    setBusy(true);
    try {
      input.startsAt = new Date(input.startsAt).toISOString();
      input.endsAt = new Date(input.endsAt).toISOString();
      const result = await api('/events' + (item ? '/' + item.id : ''), { method: item ? 'PATCH' : 'POST', body: input });
      navigate('/events/' + result.id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel narrow">
    <Link className="back-link" to="/events/mine">Back to My Events</Link>
    <h1>{item ? 'Edit event' : 'Create event'}</h1>
    <form className="fields" onSubmit={save}>
      <label>Event name<input name="name" maxLength="100" required defaultValue={item?.name} /></label>
      <label>Description<textarea name="description" maxLength="1000" required defaultValue={item?.description} rows="3" /></label>
      <label>Approximate location<input name="area" maxLength="100" required defaultValue={item?.area} /></label>
      <label>Detailed venue address<input name="venue" maxLength="250" required={!item || !!item.venue} defaultValue={item?.venue} />
        <small className="muted">Shared with joined participants. Keep the detailed address out of the public description and locality.</small></label>
      <div className="fields two event-times">
        <label>Starts at<input name="startsAt" type="datetime-local" required defaultValue={localDate(item?.startsAt)} /></label>
        <label>Ends at<input name="endsAt" type="datetime-local" required defaultValue={localDate(item?.endsAt)} /></label>
      </div>
      <label>Maximum seats<input name="maxSeats" type="number" min="1" max="10000" required defaultValue={item?.maxSeats} /></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Saving…' : 'Save event'}</button>
    </form>
  </section>;
}

function EditEvent() {
  const { id } = useParams();
  const { data, error } = useResource('/events/mine');
  if (!data) return <p role={error ? 'alert' : 'status'}>{error || 'Loading event…'}</p>;
  const item = data.find(event => event.id === id && !event.cancelled && Date.parse(event.startsAt) > Date.now());
  return item ? <EventForm item={item} key={id} /> : <p role="alert">This event cannot be edited.</p>;
}

export function EventEditor({ edit = false }) {
  return edit ? <EditEvent /> : <EventForm />;
}

function Stats({ data }) {
  const figures = [
    ['Listings for people', data.totalListings], ['Donations for people', data.donations],
    ['Sale listings', data.sales], ['Food collections', data.completedCollections],
    ['Completed donations', data.completedDonations], ['Completed surplus sales', data.completedSales],
    ['Events', data.totalEvents],
  ];
  return <>
    <div className="cards stats">
      {figures.filter(([, value]) => value != null).map(([label, value]) => <div className="panel" key={label}>{label}<strong>{value}</strong></div>)}
    </div>
    <section className="panel">
      <h2>Food collected by unit</h2>
      {data.quantities.length ? <ul>{data.quantities.map(item => <li key={item.unit}>{item.quantity} {item.unit}</li>)}</ul>
        : <p>No collections yet.</p>}
    </section>
    {data.animalShelters && <section className="panel">
      <h2>Animal shelter donations</h2>
      <p>{data.animalShelters.donations} listings · {data.animalShelters.completedCollections} completed collections</p>
      <ul>{data.animalShelters.quantities.map(item => <li key={item.unit}>{item.quantity} {item.unit} collected for shelters</li>)}</ul>
    </section>}
    {data.unresolvedCollections > 0 && <p className="muted">Historical collections with unresolved classification: {data.unresolvedCollections}. Their quantities are excluded from the totals.</p>}
  </>;
}

export function Impact() {
  const [params] = useSearchParams();
  const sample = localFixtures && params.get('view') === 'demo';
  const { data, error } = useResource(sample ? '/impact?demoOnly=1' : '/impact?excludeDemo=1');
  return <><h1>{sample ? 'Demonstration impact' : 'Food-sharing impact'}</h1>
    {localFixtures && <Link to={sample ? '/impact' : '/impact?view=demo'}>{sample ? 'View community impact' : 'View synthetic demonstration totals'}</Link>}
    {data ? <Stats data={data} /> : <p role={error ? 'alert' : 'status'}>{error || 'Loading impact…'}</p>}</>;
}

function AdminStats({ data }) {
  const groups = [
    ['Platform activity', [['Total users', data.totalUsers], ['Active listings', data.activeListings],
      ['Total listings', data.totalListings + (data.animalShelters?.donations || 0)],
      ['Completed collections', data.completedCollections + (data.animalShelters?.completedCollections || 0) + (data.unresolvedCollections || 0)],
      ['Unresolved historical collections', data.unresolvedCollections]]],
    ['Food sharing', [['Donation listings', data.donations], ['Sale listings', data.sales],
      ['Completed collections', data.completedCollections], ['Completed donations', data.completedDonations], ['Completed surplus sales', data.completedSales]]],
    ['Moderation', [['Reported listings', data.reportedListings], ['Open reports', data.openReports]]],
    ['Events', [['Total events', data.totalEvents], ['Upcoming events', data.upcomingEvents]]],
  ];
  if (data.animalShelters) groups.push(['Animal shelter donations', [['Donation listings', data.animalShelters.donations],
    ['Completed collections', data.animalShelters.completedCollections]]]);
  return <div className="admin-metrics">
    {groups.map(([group, facts]) => <section key={group} className="admin-stat-group">
      <h2>{group}</h2>
      <dl>{facts.filter(([, value]) => value != null).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {group === 'Food sharing' && <div className="admin-quantities">
        <h3>Food collected by unit</h3>
        {data.quantities.length ? <ul className="quantity-list">{data.quantities.map(item => <li key={item.unit}>{item.quantity} {item.unit}</li>)}</ul> : <p>No collections yet.</p>}
      </div>}
    </section>)}
  </div>;
}

export function Admin() {
  const users = useResource('/admin/users');
  const listings = useResource('/admin/listings');
  const stats = useResource('/admin/stats');
  const reports = useResource('/account/reports');
  const events = useResource('/events');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reportStatus, setReportStatus] = useState('open');
  const visibleReports = reports.data?.filter(item => !reportStatus || item.status === reportStatus);

  async function disable(id) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/admin/listings/' + id, { method: 'DELETE' });
      setMessage('Listing disabled and photo removed.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      listings.reload();
      reports.reload();
      setBusy(false);
    }
  }

  async function moderate(id, action) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/account/reports/' + id, { method: 'PATCH', body: { action } });
      setMessage(action === 'remove' ? 'Listing removed.' : 'Report dismissed.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      reports.reload();
      listings.reload();
      setBusy(false);
    }
  }

  const failure = error || users.error || listings.error || stats.error || reports.error;
  return <>
    <div><h1>Admin dashboard</h1><p className="muted">Review reports, moderate listings and monitor platform activity.</p></div>
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {stats.data && <AdminStats data={stats.data} />}
    {!(users.data && listings.data && stats.data && reports.data) && !failure && <p role="status">Loading administration…</p>}
    <section id="moderation" className="admin-section"><div className="admin-toolbar"><h2>Listing reports</h2>
      <label className="status-filter">Report status<select value={reportStatus} onChange={event => setReportStatus(event.target.value)}>
        <option value="open">Open</option><option value="">All reports</option><option value="dismissed">Dismissed</option><option value="removed">Removed</option>
      </select></label></div>
      {!reports.data && <p role={reports.error ? 'alert' : 'status'}>{reports.error || 'Loading reports…'}</p>}
      {visibleReports?.length === 0 && <p>No reports match this status.</p>}
      {visibleReports?.map(item => {
        const listing = listings.data?.find(value => value.id === item.listingId);
        return <article key={item.id} className="report-row">
          <div>
            <strong>{item.listingName || 'Listing ' + item.listingId}</strong>
            <p>{item.reason} · {item.status} · {formatDate(item.createdAt)}</p>
            <small className="record-reference">Report #{item.id} · Listing {item.listingId}</small>
            {item.notes && <p>{item.notes}</p>}
            {item.status === 'open' && listing && <details className="report-preview">
              <summary>Review listing</summary>
              <p>{listing.description}</p>
              {listing.imageUrl && listing.status !== 'withdrawn' && <img loading="lazy" src={listing.imageUrl} alt={listing.name} />}
            </details>}
          </div>
          {item.status === 'open' && <div className="actions report-actions">
            <button className="secondary" disabled={busy} onClick={() => moderate(item.id, 'dismiss')}>Dismiss</button>
            <ConfirmButton destructive disabled={busy} prompt="Remove the listing and its photo?" onConfirm={() => moderate(item.id, 'remove')}>Remove listing</ConfirmButton>
          </div>}
        </article>;
      })}
    </section>
    <section id="users" className="admin-section"><h2>Users</h2>
      {!users.data && <p role={users.error ? 'alert' : 'status'}>{users.error || 'Loading users…'}</p>}
      {users.data && <div className="table-wrap">
      <table><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
        <tbody>{users.data.map(user => <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td>{roleNames[user.role]}</td></tr>)}</tbody>
      </table>
    </div>}</section>
    {listings.data && <section className="panel"><h2>Listings</h2>
      {!listings.data.length && <p>No listings yet.</p>}
      {listings.data.map(item => <article key={item.id} className="record">
        <div>{item.status === 'available' ? <Link to={'/listings/' + item.id}>{item.name}</Link> : <strong>{item.name}</strong>}
          <p>{item.ownerName} · {item.status}</p></div>
        {(!item.mediaHidden || item.mediaRemovalPending) && <ConfirmButton destructive disabled={busy}
          prompt={item.mediaRemovalPending ? 'Retry removing the photo?' : 'Disable this listing and remove its photo?'} onConfirm={() => disable(item.id)}>
          {item.mediaRemovalPending ? 'Retry media removal' : 'Disable and remove photo'}
        </ConfirmButton>}
      </article>)}
    </section>}
    <section className="panel"><h2>Upcoming events</h2>
      {!events.data && <p role={events.error ? 'alert' : 'status'}>{events.error || 'Loading events…'}</p>}
      {events.data?.length === 0 && <p>No upcoming events.</p>}
      {events.data?.map(event => <div className="record" key={event.id}>
        <Link to={'/events/' + event.id}>{event.name}</Link><span>{event.area} · {formatDate(event.startsAt)}</span>
      </div>)}
    </section>
  </>;
}
