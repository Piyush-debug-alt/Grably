import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { api, demoMode, roleNames } from './api';
import { demoAccounts } from './demo';
import { Icon } from './Icons';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [savedIds, setSavedIds] = useState([]);
  const [sessionVersion, setSessionVersion] = useState(0);
  const session = useRef(0);
  function setSession(account) {
    session.current += 1;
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
    if (!user?.id) return;
    const version = sessionVersion;
    const controller = new AbortController();
    api('/account/saved', { signal: controller.signal }).then(items => {
      if (!controller.signal.aborted && session.current === version) setSavedIds(items.map(item => item.id));
    }).catch(() => {});
    return () => controller.abort();
  }, [user?.id, sessionVersion]);

  useEffect(() => {
    function restore(event) {
      if (!event.persisted) return;
      setLoading(true);
      setSession(null);
      const version = session.current;
      api('/auth/me').then(account => {
        if (session.current === version) setUser(account);
      }).catch(() => {}).finally(() => {
        if (session.current === version) setLoading(false);
      });
    }
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  async function signIn(mode, details) {
    const account = await api('/auth/' + mode, { method: 'POST', body: details });
    setConnectionError('');
    setSession(account);
  }

  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
    setSession(null);
  }
  async function changeSaved(id, saved) {
    await api('/account/saved/' + id, { method: saved ? 'DELETE' : 'PUT' });
    if (session.current !== sessionVersion) return;
    setSavedIds(ids => saved ? ids.filter(item => item !== id) : [...new Set([...ids, id])]);
  }
  function updateProfile(account) {
    if (session.current === sessionVersion && account.id === user?.id) setUser(account);
  }
  return <AuthContext.Provider value={{ user, setUser: updateProfile, loading, connectionError, signIn, signOut, savedIds, changeSaved, sessionVersion }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function Protected({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p role="status">Loading account…</p>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  if (roles && !roles.includes(user.role)) return <p className="notice error" role="alert">This action is available to {roles.map(role => roleNames[role]).join(' or ')} accounts. <Link to="/browse">Explore food</Link></p>;
  return children;
}

const registrationRoles = [
  ['donor', 'Share or sell surplus food', 'sale'],
  ['receiver', 'Find food nearby or post your own', 'groceries'],
  ['ngo', 'Collect donations to redistribute', 'donation'],
  ['organiser', 'Host events and share leftovers', 'calendar'],
];

export function AccountForm({ register = false }) {
  const { user, loading, signIn } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const [role, setRole] = useState(['donor', 'ngo', 'organiser'].includes(params.get('role')) ? params.get('role') : 'receiver');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const demoDialog = useRef(null);
  if (loading) return <p role="status">Loading account…</p>;
  if (user) return <Navigate to={location.state?.from || '/marketplace'} replace />;

  async function authenticate(mode, details) {
    if (busy) return;
    if (!demoMode && mode === 'register' && new TextEncoder().encode(details.password).length > 72) {
      setError('That password is longer than 72 bytes. Shorten it and try again.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signIn(mode, details);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-form" aria-labelledby="auth-heading">
        <div className="auth-title"><h1 id="auth-heading">{register ? 'Create your account' : 'Sign in to Grably'}</h1>
          <p className="muted">{register ? 'Find, share and collect surplus food in your neighbourhood.' : 'Pick up where you left off with listings, requests and pickups.'}</p>
        </div>
        {demoMode && <p id="auth-demo-note" className="auth-demo-note"><strong>Demo</strong> {register
          ? 'Use a fictional display name. This account stays in this browser.'
          : <>Use <code>fakeuser1@example.test</code> and <code>grably-demo</code>. Use only fictional credentials.</>}</p>}
        <form className="fields" onSubmit={event => {
          event.preventDefault();
          authenticate(register ? 'register' : 'login', Object.fromEntries(new FormData(event.currentTarget)));
        }} aria-busy={busy} aria-describedby={demoMode ? 'auth-demo-note' : undefined}>
          {register && <label>{demoMode ? 'Fictional display name' : 'Display name'}<input name="name" maxLength="80" autoComplete={demoMode ? 'off' : 'name'} required /></label>}
          {(!demoMode || !register) && <>
          <label>Email address<span className="auth-input"><Icon name="email" />
            <input type="email" name="email" maxLength="254" autoComplete={demoMode ? 'off' : 'email'} placeholder={demoMode ? 'fakeuser1@example.test' : 'you@example.com'} required />
          </span></label>
          <div className="password-field">
            <label htmlFor="password">Password</label>
            <div className="auth-input"><Icon name="lock" />
              <input id="password" type={visible ? 'text' : 'password'} name="password" minLength={register ? 8 : undefined}
                autoComplete={demoMode || register ? 'new-password' : 'current-password'} aria-describedby={register ? 'password-hint' : undefined} required />
              <button type="button" className="auth-visibility" aria-controls="password" aria-pressed={visible}
                aria-label={visible ? 'Hide password' : 'Show password'} title={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(!visible)}><Icon name={visible ? 'eyeOff' : 'eye'} /></button>
            </div>
            {register && <small className="muted" id="password-hint">Use at least 8 characters and at most 72 bytes. Some characters use more than one byte.</small>}
          </div>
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
        <p className="auth-switch">{register ? <>Already have an account? <Link state={location.state} to="/login">Sign in</Link></> : <>New to Grably? <Link state={location.state} to="/register">Create an account</Link></>}</p>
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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const saved = savedIds.includes(id);
  const label = (saved ? 'Unsave ' : 'Save ') + (name || 'listing');
  if (!user) return <Link className={compact ? 'save-heart' : 'button secondary with-icon save-heart-label'}
    aria-label={name ? 'Sign in to save ' + name : undefined} title="Sign in to save"
    to="/login" state={{ from: '/listings/' + id }}><Icon name="heart" />{!compact && 'Sign in to save'}</Link>;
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
