import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, formatDate, money, foodQuantity, owners, receivers, useClock, useResource } from './api';
import { ConfirmButton, useAuth } from './auth';
import { CategoryIcon, Icon } from './Icons';
import { PrivatePickupMap } from './Listings';
import { WorkspaceTabs } from './components/WorkspaceTabs';

const statusNames = {
  pending: 'Pending', approved: 'Approved', rejected: 'Rejected',
  collected: 'Collected', cancelled: 'Cancelled', expired: 'Expired',
};
const closedStatuses = ['collected', 'cancelled', 'expired'];
const requestFilters = [['', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['closed', 'Closed']];

function currentStatus(item, now) {
  if (['pending', 'approved'].includes(item.status) && Date.parse(item.expiresAt) <= now) return 'expired';
  return item.status;
}

function useRefreshOnReturn(first, second) {
  useEffect(() => {
    function refresh() {
      if (document.hidden) return;
      first();
      second?.();
    }
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [first, second]);
}

function PickupInformation({ listingId }) {
  const [open, setOpen] = useState(false);
  const [pickup, setPickup] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let controller;
    function clear() {
      controller?.abort();
      setPickup(null);
    }
    async function load() {
      if (document.hidden) return clear();
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const result = await api('/requests/pickup/' + listingId, { signal: request.signal });
        if (!request.signal.aborted) {
          setPickup(result);
          setError('');
        }
      } catch (failure) {
        if (!request.signal.aborted) {
          setPickup(null);
          setError(failure.message);
        }
      }
    }
    load();
    const timer = window.setInterval(load, 5000);
    window.addEventListener('focus', load);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [open, listingId]);
  return <section className="pickup-information" aria-label="Private pickup information">
    <button type="button" className="secondary with-icon" aria-expanded={open} onClick={() => {
      setPickup(null);
      setError('');
      setOpen(!open);
    }}><Icon name="location" size={16} />{open ? 'Hide pickup details' : 'View pickup details'}</button>
    {open && error && <p role="alert">{error}</p>}
    {open && !error && !pickup && <p role="status">Checking pickup access…</p>}
    {open && pickup && <>
      <p><strong>Pickup address:</strong> {pickup.pickupAddress}</p>
      {pickup.pickupPoint ? <PrivatePickupMap point={pickup.pickupPoint} /> :
        <p className="muted">No exact map point was provided. Use the address for pickup.</p>}
    </>}
  </section>;
}

export function PickupRequests({ history = false }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const shares = owners.includes(user.role);
  const collects = receivers.includes(user.role);
  const incoming = shares && (!collects || params.get('side') === 'sharing');
  const heading = history ? 'Collection history' : 'Active pickups';
  return <>
    <h1>Collections</h1>
    <WorkspaceTabs label="Collections" links={[[`/pickups${params.has('side') ? '?side=sharing' : ''}`, 'Active Pickups'],
      [`/collection-history${params.has('side') ? '?side=sharing' : ''}`, 'Collection History']]} />
    {shares && collects && <div className="quick-filters" aria-label={heading + ' direction'}>
      <button type="button" className="secondary" aria-pressed={!incoming} onClick={() => setParams({})}>Food I requested</button>
      <button type="button" className="secondary" aria-pressed={incoming} onClick={() => setParams({ side: 'sharing' })}>Food I shared</button>
    </div>}
    <Requests key={String(incoming)} incoming={incoming} fixedStatus={history ? 'collected' : 'approved'} />
  </>;
}

export function Requests({ incoming = false, fixedStatus = '' }) {
  const { user } = useAuth();
  const { data, error, reload } = useResource('/requests/' + (incoming ? 'incoming' : 'mine'));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const now = useClock();
  const selected = fixedStatus || params.get('status') || '';
  const rows = data?.map(item => ({ ...item, status: currentStatus(item, now) }));
  const requests = rows?.filter(item => !selected || (selected === 'closed' ? closedStatuses.includes(item.status) : item.status === selected));
  const loaded = !!data;
  useRefreshOnReturn(reload);
  useEffect(() => {
    if (hash.startsWith('#request-') && loaded) {
      const card = document.getElementById(hash.slice(1));
      card?.focus({ preventScroll: true });
      card?.scrollIntoView();
    }
  }, [hash, loaded]);

  async function act(item, action) {
    if (busy) return;
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      await api('/requests/' + item.id + '/' + action, { method: 'POST' });
      setMessage({ approve: 'Request approved.', reject: 'Request declined.', collect: 'Collection confirmed.' }[action]);
      reload();
    } catch (error) {
      setFailure(error.message);
      reload();
    } finally {
      setBusy(false);
    }
  }

  function select(status) {
    setParams(status ? { status } : {});
  }

  return <>
    {!fixedStatus && <><div className="request-heading"><h1>Requests</h1>
      <p className="muted">{incoming ? 'Review requests for your food and coordinate collection.' : 'Track requests you sent and arrange approved pickups.'}</p>
    </div>
    <WorkspaceTabs label="Request direction" links={owners.includes(user.role) ? [['/incoming', 'Incoming'], ['/requests', 'Outgoing']] : [['/requests', 'Outgoing']]} />
    <div className="request-tabs" role="group" aria-label="Request status">
      {requestFilters.map(([status, name]) => <button type="button" key={status}
        className="secondary" aria-pressed={status === 'closed' ? selected === 'closed' || closedStatuses.includes(selected) : selected === status}
        onClick={() => select(status)}>{name}
      </button>)}
      {(selected === 'closed' || closedStatuses.includes(selected)) && <label className="sort-control">Closed status
        <select value={selected} onChange={event => select(event.target.value)}>
          <option value="closed">All closed</option>
          {closedStatuses.map(status => <option key={status} value={status}>{statusNames[status]}</option>)}
        </select>
      </label>}
    </div></>}
    {(error || failure) && <p className="notice error" role="alert">{error || failure}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!data && !error && <p role="status">Loading requests…</p>}
    {requests?.length === 0 && <p className="panel">
      {fixedStatus ? (fixedStatus === 'approved' ? 'No approved pickups.' : 'No completed collections.') : selected ? <>No requests match this status. <Link to={incoming ? '/incoming' : '/requests'}>View all requests</Link></>
        : incoming ? <>No incoming requests yet. <Link to="/listings/manage">Check your listings</Link></>
          : <>No requests yet. <Link to="/browse">Browse available food</Link></>}
    </p>}
    {requests?.length > 0 && <section className="request-group" aria-label={selected === 'closed' ? 'Closed requests' : selected ? statusNames[selected] + ' requests' : 'All request records'}>
      {requests.map(item => <RequestCard key={item.id} item={item} incoming={incoming} busy={busy} act={act} />)}
    </section>}
  </>;
}

const statusDetails = {
  approved: 'Pickup is approved. Check the pickup details before setting out.',
  rejected: 'The donor declined this request.',
  collected: 'Food collection completed.',
  cancelled: 'This request is no longer active.',
  expired: 'This food listing has expired.',
};

function RequestCard({ item, incoming, busy, act }) {
  const listing = item.listing;
  const quantity = item.quantity ?? item.listingQuantity;
  const unit = item.unit || item.listingUnit;
  const photo = listing?.mediaHidden ? null : listing?.imageUrl;
  const description = item.status === 'pending'
    ? (incoming ? 'Waiting for your decision.' : 'Waiting for the donor’s approval.') : statusDetails[item.status];
  return <article className="request-record" id={'request-' + item.id} tabIndex={-1}>
    <div className="request-overview">
      {photo ? <img className="request-photo" src={photo} alt="" loading="lazy" /> :
        listing?.category ? <CategoryIcon name={listing.category} size={28} /> : <span className="request-placeholder"><Icon name="box" size={28} /></span>}
      <div className="request-main"><div className="heading"><h2>{item.listingName}</h2>
        <span className={'request-status status-' + item.status}>{statusNames[item.status]}</span>
      </div>
        <p>{incoming ? 'Requested by ' + item.receiverName : 'Shared by ' + item.ownerName}
          {listing?.type && <> · <strong>{listing.type === 'donation' ? 'Free donation' : listing.price == null ? 'Historical price unavailable' : money(listing.price)}</strong></>}
        </p>
        <div className="request-facts muted">
          {quantity != null && unit && <span className="with-icon"><Icon name="box" size={16} />{foodQuantity(quantity, unit)}</span>}
          {item.area && <span className="with-icon"><Icon name="location" size={16} />{item.area}</span>}
          <span className="with-icon"><Icon name="calendar" size={16} />Requested {formatDate(item.createdAt)}</span>
          {item.approvedAt && <span>Approved {formatDate(item.approvedAt)}</span>}
          {item.collectedAt && <span>Collected {formatDate(item.collectedAt)}</span>}
        </div>
        <p className="request-explanation muted">{description}
          {item.status === 'approved' && item.expiresAt && <> Collect before {formatDate(item.expiresAt)}.</>}
          {item.status === 'approved' && listing?.pickupWindow && <> Suggested pickup window: {listing.pickupWindow}.</>}
        </p>
      </div>
    </div>
    <div className="actions request-actions">
      {listing?.status === 'available' && item.status !== 'expired' && <Link className="button secondary" to={'/listings/' + item.listingId}>View listing</Link>}
      <Link className="button secondary with-icon" to={'/chat/' + item.id}><Icon name="chat" size={16} /> Open chat</Link>
      {incoming && item.status === 'pending' && <>
        <ConfirmButton destructive disabled={busy} prompt="Reject this request?" onConfirm={() => act(item, 'reject')}>Reject</ConfirmButton>
        <button disabled={busy} onClick={() => act(item, 'approve')}>Approve</button>
      </>}
      {item.status === 'approved' && <ConfirmButton className="secondary" disabled={busy}
        prompt="Confirm that the food has been collected?" onConfirm={() => act(item, 'collect')}>Mark collected</ConfirmButton>}
    </div>
    {item.status === 'approved' && <PickupInformation listingId={item.listingId} />}
  </article>;
}

function initials(name) {
  return name.split(/\s+/).slice(0, 2).map(word => word[0]).join('');
}

function chatTime(value) {
  const date = new Date(value);
  if (date.toDateString() !== new Date().toDateString()) return formatDate(value);
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function useConversationRequests() {
  const { user } = useAuth();
  const sent = useResource(receivers.includes(user.role) ? '/requests/mine' : null);
  const received = useResource(owners.includes(user.role) ? '/requests/incoming' : null);
  return { sent, received };
}

function Conversations({ selected, sent, received }) {
  const [search, setSearch] = useState('');
  const recent = useResource('/requests/messages/recent');
  const latest = new Map();
  for (const message of recent.data || []) {
    if (!latest.has(message.requestId)) latest.set(message.requestId, message);
  }
  const rows = [...(sent.data || []).map(item => ({ ...item, partner: item.ownerName })),
    ...(received.data || []).map(item => ({ ...item, partner: item.receiverName }))];
  rows.sort((a, b) => Date.parse(latest.get(b.id)?.createdAt || b.createdAt) - Date.parse(latest.get(a.id)?.createdAt || a.createdAt));
  const matches = rows.filter(item => (item.partner + ' ' + item.listingName).toLowerCase().includes(search.trim().toLowerCase()));
  const error = sent.error || received.error;
  return <aside className="conversation-list" aria-label="Request conversations">
    <header><h2>Messages</h2>
      <label className="conversation-search"><Icon name="search" size={17} />
        <input type="search" aria-label="Search conversations" placeholder="Search conversations" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
    </header>
    <div className="conversation-scroll">
      {error && <p role="alert">{error}</p>}
      {!matches.length && !error && <p className="muted">{search ? 'No conversations match your search.' : 'Conversations appear when food is requested.'}</p>}
      {matches.map(item => {
        const message = latest.get(item.id);
        const partner = item.partner || 'Participant';
        return <Link key={item.id} to={'/chat/' + item.id} aria-current={String(item.id) === selected ? 'page' : undefined}>
          <span className="avatar" aria-hidden="true">{initials(partner)}</span>
          <span className="conversation-summary"><strong>{partner}</strong><span>{item.listingName}</span>
            <small>{message ? (message.sent ? 'You: ' : '') + message.text : statusNames[item.status]}</small></span>
          <time className="muted" dateTime={message?.createdAt || item.createdAt}>{chatTime(message?.createdAt || item.createdAt)}</time>
        </Link>;
      })}
    </div>
  </aside>;
}

export function Messages() {
  const requests = useConversationRequests();
  return <div className="chat-layout"><Conversations {...requests} /><section className="chat-empty">
    <Icon name="chat" size={28} /><h1>Select a conversation</h1>
    <p className="muted">Open a request conversation to arrange pickup.</p>
  </section></div>;
}

export function Chat() {
  const { id } = useParams();
  const { user } = useAuth();
  const socket = useRef(null);
  const log = useRef(null);
  const follow = useRef(true);
  const [current, setConversation] = useState(null);
  const [history, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [connected, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const requests = useConversationRequests();
  const now = useClock();
  useRefreshOnReturn(requests.sent.reload, requests.received.reload);
  const item = requests.sent.data?.find(row => String(row.id) === id) ||
    requests.received.data?.find(row => String(row.id) === id);
  const status = item ? currentStatus(item, now) : '';
  const closed = current?.closed || !!(status && !['pending', 'approved'].includes(status));
  const canSend = connected && !closed;

  useEffect(() => {
    let active = true;
    const connection = io({ autoConnect: false });
    socket.current = connection;
    setMessages([]);
    setConversation(null);
    setText('');
    setError('');
    setReady(false);
    connection.on('connect', () => {
      connection.timeout(8000).emit('chat:join', { requestId: id }, (failure, result) => {
        if (!active) return;
        if (failure || !result?.ok) return setError(result?.message || 'Could not open this chat.');
        setConversation(result.conversation);
        setMessages(current => [...result.messages, ...current.filter(message =>
          !result.messages.some(item => item.id === message.id))]);
        setError('');
        setReady(true);
      });
    });
    connection.on('chat:message', message => {
      setMessages(current => current.some(item => item.id === message.id) ? current : [...current, message]);
    });
    connection.on('disconnect', reason => {
      setReady(false);
      setSending(false);
      if (reason === 'io server disconnect') {
        setConversation(null);
        setMessages([]);
        setError('Chat session ended. Sign in again to continue.');
      }
    });
    connection.on('connect_error', error => setError(error.message || 'Could not connect to chat.'));
    connection.connect();
    return () => {
      active = false;
      socket.current = null;
      connection.removeAllListeners();
      connection.disconnect();
    };
  }, [id]);

  useEffect(() => {
    if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || !canSend || sending) return;
    const outgoing = text;
    follow.current = true;
    setSending(true);
    const connection = socket.current;
    connection.timeout(8000).emit('chat:send', { requestId: id, text: outgoing }, (failure, result) => {
      if (socket.current !== connection) return;
      setSending(false);
      if (result?.closed) {
        setConversation(current => ({ ...current, closed: true }));
        return;
      }
      if (failure || !result?.ok) return setError(result?.message || 'Could not send the message.');
      setText(current => current === outgoing ? '' : current);
      setError('');
    });
  }

  const partner = current?.partner || 'Participant';
  return <div className="chat-layout open-conversation"><Conversations selected={id} {...requests} /><section className="chat-panel">
    <header className="chat-header">
      <Link to="/messages" className="button secondary chat-back" aria-label="Back to conversations"><Icon name="arrowLeft" /></Link>
      <span className="avatar" aria-hidden="true">{initials(partner)}</span>
      <div><h1>{current?.partner || 'Request chat'}</h1>
        {current && <p>{current.name} <Link to={(current.incoming ? '/incoming' : '/requests') + '#request-' + id}>View request</Link></p>}
        {current && item && <p className="muted">
          {item.listing?.type === 'sale' ? 'Sale' : item.listing?.type === 'donation' ? 'Donation' : 'Food listing'}
          {' · '}{statusNames[status]}
          {item.expiresAt && <> · Expires {formatDate(item.expiresAt)}</>}
        </p>}
      </div>
    </header>
    {connected && item && (!closed && status === 'approved' ? <PickupInformation listingId={item.listingId} /> :
      <p className="chat-pickup-state muted">{status === 'pending' ? 'Pickup details are locked until the listing owner approves the request.' :
        'Private pickup details are unavailable for this request.'}</p>)}
    <div className="chat-log" ref={log} role="log" aria-label="Chat messages" onScroll={event => {
      const el = event.currentTarget;
      follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
    }}>
      {error && <p className="notice error" role="alert">{error}</p>}
      {!connected && !error && <p role="status">{current ? 'Reconnecting…' : 'Connecting…'}</p>}
      {connected && !history.length && <p className="muted">No messages yet.</p>}
      {history.map((item, index) => {
        const day = new Date(item.createdAt).toDateString();
        const newDay = !index || new Date(history[index - 1].createdAt).toDateString() !== day;
        return <div key={item.id} className="message-row">
          {newDay && <p className="chat-date muted">{new Date(item.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>}
          <article className={item.senderId === user.id ? 'bubble mine' : 'bubble'} aria-label={item.senderId === user.id ? 'Message from you' : 'Message from ' + partner}>
            <p>{item.text}</p><time dateTime={item.createdAt}>{chatTime(item.createdAt)}</time>
          </article>
        </div>;
      })}
    </div>
    {closed ? <p className="notice" role="status">This conversation is closed. You can still read its messages.</p> : <form className="chat-composer" onSubmit={send}>
      <textarea rows="2" aria-label="Message" placeholder="Type a message..." maxLength="800" value={text} onChange={event => setText(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form.requestSubmit();
          }
        }} />
      <button type="submit" aria-label="Send message" title="Send message" disabled={!canSend || !text.trim() || sending}>
        <Icon name="send" size={20} />
      </button>
      {sending && <span className="sr-only" role="status">Sending message</span>}
    </form>}
  </section></div>;
}

