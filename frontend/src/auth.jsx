import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { api, demoMode, receivers, roleNames, startApiSession } from './api';
import { demoAccounts } from './demo';
import { Icon } from './Icons';

const AuthContext = createContext(null);
const sessionChangeKey = 'grably-session-change';

function notifyOtherTabs() {
  try {
    // This is only a change signal. It contains no account details or credentials.
    localStorage.setItem(sessionChangeKey, crypto.randomUUID());
  } catch {
    // The focus check still revalidates the session when storage is unavailable.
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [savedIds, setSavedIds] = useState([]);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [sessionNotice, setSessionNotice] = useState('');
  const session = useRef(0);
  function setSession(account) {
    session.current = startApiSession();
    setSessionVersion(session.current);
    setSavedIds([]);
    setUser(account);
  }
  useEffect(() => {
    api('/auth/me').then(setUser).catch(error => {
      if (!demoMode && error.status !== 401) setConnectionError(error.message);
    }).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    setSavedIds([]);
    if (!receivers.includes(user?.role)) return;
    const version = sessionVersion;
    const controller = new AbortController();
    api('/account/saved', { signal: controller.signal }).then(items => {
      if (!controller.signal.aborted && session.current === version) setSavedIds(items.map(item => item.id));
    }).catch(() => {});
    return () => controller.abort();
  }, [user?.id, user?.role, sessionVersion]);

  useEffect(() => {
    if (demoMode || !user?.id) return;
    const version = sessionVersion;
    function expire() {
      if (session.current !== version) return;
      setSessionNotice('Your session ended. Sign in again to continue.');
      setSession(null);
    }
    function verify() {
      api('/auth/me').then(account => {
        if (session.current !== version) return;
        if (account.id !== user.id || account.sessionExpiresAt !== user.sessionExpiresAt) setSession(account);
      }).catch(error => { if (error.status === 401) expire(); });
    }
    const timer = Number.isFinite(user.sessionExpiresAt)
      ? window.setTimeout(expire, Math.max(0, user.sessionExpiresAt - Date.now())) : null;
    window.addEventListener('grably-session-expired', expire);
    window.addEventListener('focus', verify);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('grably-session-expired', expire);
      window.removeEventListener('focus', verify);
    };
  }, [user?.id, user?.sessionExpiresAt, sessionVersion]);

  useEffect(() => {
    function restore() {
      setLoading(true);
      setSession(null);
      const version = session.current;
      api('/auth/me').then(account => {
        if (session.current === version) setUser(account);
      }).catch(() => {}).finally(() => {
        if (session.current === version) setLoading(false);
      });
    }
    function restoreFromHistory(event) {
      if (event.persisted) restore();
    }
    function syncOtherTab(event) {
      if (event.key === sessionChangeKey) restore();
    }
    window.addEventListener('pageshow', restoreFromHistory);
    window.addEventListener('storage', syncOtherTab);
    return () => {
      window.removeEventListener('pageshow', restoreFromHistory);
      window.removeEventListener('storage', syncOtherTab);
    };
  }, []);

  async function signIn(mode, details) {
    const account = await api('/auth/' + mode, { method: 'POST', body: details });
    setConnectionError('');
    setSessionNotice('');
    setSession(account);
    notifyOtherTabs();
  }

  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
    setSessionNotice('');
    setSession(null);
    notifyOtherTabs();
  }
  async function changeSaved(id, saved) {
    await api('/account/saved/' + id, { method: saved ? 'DELETE' : 'PUT' });
    if (session.current !== sessionVersion) return;
    setSavedIds(ids => saved ? ids.filter(item => item !== id) : [...new Set([...ids, id])]);
  }
  function updateProfile(account) {
    if (session.current === sessionVersion && account.id === user?.id) setUser(account);
  }
  return <AuthContext.Provider value={{ user, setUser: updateProfile, loading, connectionError, sessionNotice, signIn, signOut, savedIds, changeSaved, sessionVersion }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function Protected({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p role="status">Loading account…</p>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  if (roles && !roles.includes(user.role)) return <p className="notice error" role="alert">
    This page is unavailable for your {roleNames[user.role]} account. <Link to={accountHome(user)}>Go to your home page</Link>
  </p>;
  return children;
}

export function accountHome(user) {
  return user?.role === 'admin' ? '/admin' : '/marketplace';
}

const returnPages = new Set([
  '/browse', '/help', '/impact', '/marketplace', '/dashboard', '/activity', '/profile', '/settings',
  '/saved', '/listings/new', '/listings/manage', '/requests', '/incoming', '/pickups', '/collection-history',
  '/notifications', '/my-impact', '/messages', '/admin', '/events', '/events/new', '/events/mine', '/events/joined',
]);

function returnPage(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020]/.test(value)) return null;
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  const path = url.pathname.replace(/\/$/, '');
  if (returnPages.has(path) || /^\/(?:listings|events)\/[a-z\d-]+(?:\/edit)?$/i.test(path) || /^\/chat\/\d+$/.test(path)) {
    return url.pathname + url.search + url.hash;
  }
  return null;
}

const registrationRoles = [
  ['donor', 'Share or sell household or restaurant surplus, and request food when you need it.', 'sale'],
  ['receiver', 'Find free or paid food nearby. You can also donate or sell your surplus.', 'groceries'],
  ['ngo', 'Request free or paid food for redistribution and arrange collection.', 'donation'],
  ['organiser', 'Host events, donate leftovers, and publish or request food.', 'calendar'],
];

export function AccountForm({ register = false }) {
  const { user, loading, signIn, sessionNotice } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const [role, setRole] = useState(['donor', 'ngo', 'organiser'].includes(params.get('role')) ? params.get('role') : 'receiver');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const demoDialog = useRef(null);
  const intended = returnPage(location.state?.from);
  if (loading) return <p role="status">Loading account…</p>;
  if (user) return <Navigate to={intended || accountHome(user)} replace />;

  async function authenticate(mode, details) {
    if (submitting.current) return;
    if (mode === 'register') {
      if (!details.name.trim()) return setError('Enter your public display name.');
      if (!demoMode) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) return setError('Enter a valid email.');
        if (details.password.length < 8 || new TextEncoder().encode(details.password).length > 72) {
          return setError('Use a password of at least 8 characters and at most 72 bytes.');
        }
        if (details.password !== details.passwordConfirmation) return setError('The passwords do not match.');
      }
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await signIn(mode, details);
    } catch (failure) {
      setError(failure.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="auth-form" aria-labelledby="auth-heading">
        <div className="auth-title"><h1 id="auth-heading">{register ? 'Create your account' : 'Sign in to Grably'}</h1>
          <p className="muted">{register ? 'Find, share and collect surplus food in your neighbourhood.' : 'Pick up where you left off with listings, requests and pickups.'}</p>
        </div>
        {sessionNotice && <p role="status" className="notice">{sessionNotice}</p>}
        {intended && <p className="muted">After signing in, you’ll return to the page you were using.</p>}
        {demoMode && <p id="auth-demo-note" className="auth-demo-note"><strong>Demo</strong> {register
          ? 'Use a fictional display name. This account stays in this browser.'
          : <>Use <code>fakeuser1@example.test</code> and <code>grably-demo</code>. Use only fictional credentials.</>}</p>}
        <form className="fields" onSubmit={event => {
          event.preventDefault();
          authenticate(register ? 'register' : 'login', Object.fromEntries(new FormData(event.currentTarget)));
        }} aria-busy={busy} aria-describedby={demoMode ? 'auth-demo-note' : undefined}>
          {register && <label>{demoMode ? 'Fictional display name' : 'Public display name'}
            <input name="name" maxLength="80" autoComplete="off" aria-describedby="public-name-hint" required />
            <small id="public-name-hint" className="muted">Use the name people should see on Grably, such as your name or your restaurant, NGO, or event group name.</small>
          </label>}
          {(!demoMode || !register) && <>
          <label>Email address<span className="auth-input"><Icon name="email" />
            <input type="email" name="email" maxLength="254" autoComplete={demoMode ? 'off' : 'email'} placeholder={demoMode ? 'fakeuser1@example.test' : 'you@example.com'} required />
          </span></label>
          <div className="password-field">
            <label htmlFor="password">Password</label>
            <div className="auth-input"><Icon name="lock" />
              <input id="password" type={visible ? 'text' : 'password'} name="password" minLength={register ? 8 : undefined}
                autoComplete={demoMode || register ? 'new-password' : 'current-password'} aria-describedby={register ? 'password-hint' : undefined} required />
              <button type="button" className="auth-visibility" aria-controls={register ? 'password password-confirmation' : 'password'} aria-pressed={visible}
                aria-label={visible ? 'Hide password' : 'Show password'} title={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(!visible)}><Icon name={visible ? 'eyeOff' : 'eye'} /></button>
            </div>
            {register && <small className="muted" id="password-hint">Use at least 8 characters and at most 72 bytes. Some characters use more than one byte.</small>}
          </div>
          {register && <label htmlFor="password-confirmation">Confirm password
            <input id="password-confirmation" type={visible ? 'text' : 'password'} name="passwordConfirmation" autoComplete="new-password" required />
          </label>}
          </>}
          {register && <>
            <fieldset className="role-options">
              <legend>How will you use Grably?</legend>
              <div>
                {registrationRoles.map(([id, description, icon]) => <label className="role-choice" key={id}>
                  <Icon name={icon} />
                  <input type="radio" name="role" value={id} checked={role === id} onChange={() => setRole(id)} />
                  <span>{roleNames[id]}<small>{description}</small></span>
                </label>)}
              </div>
            </fieldset>
            {role === 'donor' && <label>Donor category<select name="donorKind"><option value="household">Household</option><option value="restaurant">Restaurant</option></select></label>}
            {role === 'ngo' && <label>Organisation type<select name="ngoType">
              <option value="food_relief">Food Relief NGO (self-declared)</option>
              <option value="animal_shelter">Animal Shelter (self-declared)</option>
            </select></label>}
            {(role === 'ngo' || role === 'organiser') && <small className="muted">You can add your organisation name later in My Profile.</small>}
          </>}
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="auth-submit" disabled={busy}>{busy ? (register ? 'Signing up…' : 'Signing in…') : register ? 'Sign Up' : 'Sign In'}</button>
        </form>
        {demoMode && !register && <>
          <button type="button" className="secondary demo-explore" disabled={busy} onClick={() => demoDialog.current.showModal()}>
            <Icon name="user" /> Explore demo accounts
          </button>
          <dialog ref={demoDialog} className="confirm-dialog demo-dialog" aria-labelledby="demo-dialog-title">
            <div className="heading"><h2 id="demo-dialog-title">Choose a demo account</h2>
              <form method="dialog"><button className="secondary" aria-label="Close demo accounts"><Icon name="close" /></button></form>
            </div>
            <p className="muted">Try a role with fictional listings and requests.</p>
            <div className="demo-choices">
              {demoAccounts().map(account => <button key={account.id} type="button" className="secondary" onClick={() => {
                demoDialog.current.close();
                authenticate('demo', { id: account.id });
              }}>
                <Icon name="user" /><span><strong>{account.name}</strong><small>{roleNames[account.role]}</small></span><Icon name="arrowRight" size={16} />
              </button>)}
            </div>
          </dialog>
        </>}
        <p className="auth-switch">{register ? <>Already have an account? <Link state={{ from: intended }} to="/login">Sign in</Link></> : <>New to Grably? <Link state={{ from: intended }} to="/register">Create an account</Link></>}</p>
    </section>
  );
}

export function ConfirmButton({ children, prompt, onConfirm, disabled, className, destructive }) {
  const dialog = useRef(null);
  return <>
    <button type="button" className={destructive ? 'destructive' : className} disabled={disabled} onClick={() => {
      dialog.current.returnValue = '';
      dialog.current.showModal();
    }}>{children}</button>
    <dialog className="panel confirm-dialog" ref={dialog} aria-label={prompt} onClose={event => {
      if (event.currentTarget.returnValue === 'confirm' && !disabled) onConfirm();
    }}>
      <h2>{prompt}</h2>
      <form method="dialog" className="actions">
        <button className="secondary" value="cancel">Cancel</button>
        <button className={destructive ? 'destructive' : undefined} value="confirm">{children}</button>
      </form>
    </dialog>
  </>;
}

export function SaveButton({ id, onChange, compact = false, name }) {
  const { user, savedIds, changeSaved } = useAuth();
  const location = useLocation();
  const from = location.pathname === '/' ? '/listings/' + id : location.pathname + location.search + location.hash;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const saved = savedIds.includes(id);
  const label = (saved ? 'Unsave ' : 'Save ') + (name || 'listing');
  if (!user) return <Link className={compact ? 'save-heart' : 'button secondary with-icon save-heart-label'}
    aria-label={name ? 'Sign in to save ' + name : undefined} title="Sign in to save"
    to="/login" state={{ from }}><Icon name="heart" />{!compact && 'Sign in to save'}</Link>;
  if (!receivers.includes(user.role)) return null;
  async function toggle() {
    setBusy(true);
    setFailed(false);
    try {
      await changeSaved(id, saved);
      setMessage(saved ? 'Listing removed from saved food.' : 'Listing saved.');
      onChange?.();
    } catch (error) {
      setFailed(true);
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }
  if (compact) return <div className="card-save">
    <button type="button" className="save-heart" aria-pressed={saved} aria-label={label} title={label} disabled={busy} onClick={toggle}><Icon name="heart" /></button>
    {message && <small className={failed ? 'save-error' : 'sr-only'} role="status">{message}</small>}
  </div>;
  return <div className="save-action">
    <button type="button" className="secondary with-icon save-heart-label" aria-pressed={saved} aria-label={label} disabled={busy} onClick={toggle}><Icon name="heart" />{saved ? 'Saved' : 'Save'}</button>
    {message && <small role="status">{message}</small>}
  </div>;
}
