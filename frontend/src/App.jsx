import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { accountHome, AccountForm, Protected, useAuth } from './auth';
import { Activity, AccountNavigation, Marketplace, Notifications, Profile, Saved, Settings, PersonalImpact } from './Account';
import { demoMode, owners, receivers, roleNames, useResource } from './api';
import { Browse, CreateListing, EditListing, ListingDetails, ManageListings } from './Listings';
import { Chat, Messages, PickupRequests, Requests } from './Requests';
import { Admin, EventDetails, EventEditor, Events, Impact } from './Community';
import { Home, Help, Footer, Team } from './Public';
import { Icon } from './Icons';
import { BrandMark } from './components/BrandMark';
import './App.css';
import './styles/theme.css';
import './styles/components.css';
import './styles/pages.css';

const titles = {
  '/marketplace': 'Marketplace', '/browse': 'Explore food', '/events': 'Events', '/login': 'Sign in',
  '/register': 'Sign up', '/profile': 'My profile', '/settings': 'Account settings', '/activity': 'My activity',
  '/saved': 'Saved food', '/pickups': 'Pickups', '/collection-history': 'Collection history', '/requests': 'My requests', '/incoming': 'Incoming requests', '/impact': 'Food-sharing impact',
  '/my-impact': 'Personal impact', '/messages': 'Messages', '/notifications': 'Notifications', '/admin': 'Administration',
  '/help': 'Help and safety', '/listings/new': 'Publish food', '/listings/manage': 'My listings',
  '/events/new': 'Create event', '/events/joined': 'Joined events', '/events/mine': 'My events',
};

export default function App() {
  const { user, loading, connectionError, signOut, sessionVersion } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const browsePositions = useRef(new Map());
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = previous; };
  }, []);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || 'light');
  const [menu, setMenu] = useState(false);
  const [accountPanel, setAccountPanel] = useState('');
  const [nearby, setNearby] = useState(null);
  const [area, setArea] = useState('');
  const notifications = useResource(user ? '/account/notifications' : null, sessionVersion);
  const reloadNotifications = notifications.reload;
  useEffect(() => {
    if (!user?.id) return;
    const timer = window.setInterval(reloadNotifications, 20000);
    window.addEventListener('focus', reloadNotifications);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reloadNotifications);
    };
  }, [user?.id, reloadNotifications]);
  useEffect(() => {
    const path = location.pathname;
    const name = titles[path] || (path.startsWith('/listings/') ? 'Food listing' :
      path.startsWith('/events/') ? 'Event details' : path.startsWith('/chat/') ? 'Request chat' : 'Page not found');
    document.title = path === '/' ? 'Grably · Share surplus food locally' : name + ' · Grably';
  }, [location.pathname]);
  useEffect(() => {
    setNearby(null);
    setArea('');
  }, [user?.id]);
  useEffect(() => {
    setMenu(false);
    setAccountPanel('');
    const saved = navigationType === 'POP' && browsePositions.current.get(location.key);
    const section = saved ? '' : location.hash.slice(1);
    if (section && section !== 'top') {
      const target = document.getElementById(section);
      target?.scrollIntoView();
      if (section === 'team' && target) {
        document.getElementById('team-heading').focus({ preventScroll: true });
        let teamTop = target.offsetTop;
        // Food and events can load above the team after navigation.
        const observer = new ResizeObserver(() => {
          if (target.offsetTop === teamTop) return;
          teamTop = target.offsetTop;
          target.scrollIntoView();
        });
        observer.observe(target.parentElement);
        const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
        function stopFollowingTeam() {
          observer.disconnect();
          for (const input of inputs) window.removeEventListener(input, stopFollowingTeam);
        }
        for (const input of inputs) window.addEventListener(input, stopFollowingTeam, { passive: true });
        return stopFollowingTeam;
      }
    } else {
      window.scrollTo({ top: saved || 0, behavior: 'instant' });
      if (saved > window.scrollY) {
        const main = document.getElementById('main');
        const observer = new ResizeObserver(() => {
          window.scrollTo({ top: saved, behavior: 'instant' });
          if (window.scrollY >= saved - 1) stop();
        });
        function stop() {
          observer.disconnect();
          for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) window.removeEventListener(event, stop);
        }
        if (main) observer.observe(main);
        for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) window.addEventListener(event, stop, { passive: true });
        return stop;
      }
    }
  }, [location.key, loading]);

  useEffect(() => {
    if (!['/browse', '/marketplace'].includes(location.pathname)) return;
    function rememberScroll() {
      browsePositions.current.set(location.key, window.scrollY);
    }
    window.addEventListener('scroll', rememberScroll, { passive: true });
    return () => window.removeEventListener('scroll', rememberScroll);
  }, [location.key, location.pathname]);

  useEffect(() => {
    if (!accountPanel && !menu) return;
    function outside(event) {
      if (!event.target.closest('[data-account-panel]')) setAccountPanel('');
      if (!event.target.closest('#main-navigation, #menu-toggle')) setMenu(false);
    }
    function escape(event) {
      if (event.key !== 'Escape') return;
      if (accountPanel) {
        setAccountPanel('');
        document.querySelector('[data-account-panel="' + accountPanel + '"] > button')?.focus();
      } else {
        setMenu(false);
        document.getElementById('menu-toggle')?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [accountPanel, menu]);

  function toggleTheme(event) {
    const root = document.documentElement;
    if (root.classList.contains('theme-reveal')) return;
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    function applyTheme() {
      root.dataset.theme = nextTheme;
      setTheme(nextTheme);
      try {
        localStorage.setItem('grably-theme', nextTheme);
      } catch {
        // The theme still works when storage is blocked.
      }
    }
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      applyTheme();
      return;
    }

    const button = event.currentTarget.getBoundingClientRect();
    const x = button.left + button.width / 2;
    const y = button.top + button.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty('--theme-origin', `${x}px ${y}px`);
    root.style.setProperty('--theme-radius', `${radius}px`);
    root.classList.add('theme-reveal');
    const transition = document.startViewTransition(() => flushSync(applyTheme));
    transition.ready.catch(() => {});
    transition.finished.finally(() => root.classList.remove('theme-reveal'));
  }

  async function logout() {
    setError('');
    setAccountPanel('');
    try {
      await signOut();
      setNearby(null);
      setArea('');
      navigate('/');
    } catch (failure) {
      setError(failure.message);
    }
  }

  const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  const homePath = user ? accountHome(user) : '/';
  const teamLink = (user ? '/marketplace' : '/') + '#team';
  const isAdmin = user?.role === 'admin';
  const fullWidthHome = location.pathname === '/' || (user && location.pathname === '/marketplace');
  const activeSection = location.pathname === '/' ? location.hash.slice(1) || 'top' : '';
  const homeTargets = { food: '/browse', upcoming: '/events', how: '/help#how', about: '/help#about',
    faq: '/help#faq', safety: '/help#safety', privacy: '/help#privacy', reporting: '/help#reporting', team: teamLink };
  const home = loading ? <p role="status" className="shell">Loading Grably…</p>
    : user ? <Navigate to={Object.hasOwn(homeTargets, activeSection) ? homeTargets[activeSection] : homePath} replace /> : <Home setNearby={setNearby} />;
  const themeControl = <button className="secondary theme-toggle" aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
    <svg key={theme} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      {theme === 'dark' ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>
        : <path d="M20.8 14.3A9 9 0 0 1 9.7 3.2a9 9 0 1 0 11.1 11.1Z" />}
    </svg>
  </button>;
  const navigation = <header className={user ? 'site-header marketplace-header' : location.pathname === '/' ? 'site-header home-header' : 'site-header'}>
      <div className="shell header-inner">
        <Link to={user ? homePath : '/#top'} className="brand"><BrandMark />Grably</Link>
        <button id="menu-toggle" className="menu-toggle secondary" aria-expanded={menu} aria-controls="main-navigation" onClick={() => { setMenu(!menu); setAccountPanel(''); }}>Menu</button>
        <nav id="main-navigation" className={menu ? 'expanded' : ''} aria-label="Main navigation">
          {user ? <>
            <Link to={homePath} aria-current={location.pathname === homePath && !location.hash ? 'page' : undefined}>{isAdmin ? 'Administration' : 'Home'}</Link>
            <NavLink to={user.role === 'ngo' ? '/browse?type=donation' : '/browse'}>Explore Food</NavLink>
            <NavLink to="/events" end>Events</NavLink>
            {!isAdmin && <NavLink to="/activity">My Activity</NavLink>}
            <Link to={teamLink} aria-current={location.pathname === '/marketplace' && location.hash === '#team' ? 'location' : undefined}>Our Team</Link>
          </> : <>
            <NavLink to="/browse">Explore Food</NavLink>
            <NavLink to="/events">Events</NavLink>
            <Link to="/#how" aria-current={activeSection === 'how' ? 'location' : undefined}>How It Works</Link>
            <Link to="/#team" aria-current={activeSection === 'team' ? 'location' : undefined}>Our Team</Link>
          </>}
        </nav>
        <div className="header-actions">
          {themeControl}
          {user ? <>
            <Notifications resource={notifications} open={accountPanel === 'notifications'} toggle={() => { setMenu(false); setAccountPanel(accountPanel === 'notifications' ? '' : 'notifications'); }} close={() => setAccountPanel('')} />
            <AccountMenu user={user} logout={logout} open={accountPanel === 'account'} toggle={() => { setMenu(false); setAccountPanel(accountPanel === 'account' ? '' : 'account'); }} close={() => setAccountPanel('')} />
          </> : !loading && <>
            <NavLink className="header-sign-in" to="/login">Sign In</NavLink>
            <NavLink className="header-button" to="/register">Sign Up</NavLink>
          </>}
        </div>
      </div>
    </header>;
  const connection = connectionError && <div className="connection-state" role="alert">
      <span>Connected mode · {connectionError}</span><button className="secondary" onClick={() => window.location.reload()}>Retry connection</button>
    </div>;
  const layout = user ? 'marketplace-layout' : 'public-layout';
  const workspace = { navigation, connection, error };
  return <>
    <a className="skip" href="#main">Skip to content</a>
      <Routes key={(user?.id || 'public') + ':' + sessionVersion}>
        <Route element={<AuthLayout themeControl={themeControl} connection={connection} />}>
          <Route path="/login" element={<AccountForm />} />
          <Route path="/register" element={<AccountForm key="register" register />} />
        </Route>
        <Route element={<Protected><Workspace {...workspace} type="account" /></Protected>}>
          <Route path="/activity" element={<Activity notifications={notifications} />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings theme={theme} toggleTheme={toggleTheme} />} />
          <Route path="/saved" element={<Protected roles={receivers}><Saved /></Protected>} />
          <Route path="/listings/manage" element={<Protected roles={owners}><ManageListings /></Protected>} />
          <Route path="/requests" element={<Protected roles={receivers}><Requests key="mine" /></Protected>} />
          <Route path="/incoming" element={<Protected roles={owners}><Requests key="incoming" incoming /></Protected>} />
          <Route path="/pickups" element={<Protected roles={receivers}><PickupRequests key="pickups" /></Protected>} />
          <Route path="/collection-history" element={<Protected roles={receivers}><PickupRequests key="history" history /></Protected>} />
          <Route path="/notifications" element={<Notifications resource={notifications} page />} />
          <Route path="/my-impact" element={<Protected roles={receivers}><PersonalImpact /></Protected>} />
          <Route path="/events/joined" element={<Protected roles={receivers}><Events key="joined" joined /></Protected>} />
          <Route path="/events/mine" element={<Protected roles={['organiser']}><Events key="mine" mine /></Protected>} />
        </Route>
        <Route element={<Protected roles={receivers}><Workspace {...workspace} type="messaging" /></Protected>}>
          <Route path="/messages" element={<Messages />} />
          <Route path="/chat/:id" element={<ChatRoute />} />
        </Route>
        <Route element={<Protected><Workspace {...workspace} type="admin" /></Protected>}>
          <Route path="/admin" element={<Protected roles={['admin']}><Admin /></Protected>} />
        </Route>
        <Route element={<Protected><Workspace {...workspace} type="listing-editor" /></Protected>}>
          <Route path="/listings/new" element={<Protected roles={owners}><CreateListing /></Protected>} />
          <Route path="/listings/:id/edit" element={<Protected roles={owners}><EditListing /></Protected>} />
        </Route>
        <Route element={<SiteLayout {...workspace} layout={layout} homePath={homePath} teamLink={teamLink} fullWidth={fullWidthHome} />}>
          <Route path="/" element={home} />
          <Route path="/help" element={<Help />} />
          <Route path="/browse" element={<Browse nearby={nearby} setNearby={setNearby} />} />
          <Route path="/dashboard" element={<Protected><Navigate to={homePath} replace /></Protected>} />
          <Route path="/marketplace" element={<Protected>
            <div className="shell content market-content"><Marketplace nearby={nearby} setNearby={setNearby} area={area} setArea={setArea} /></div>
            <Team />
          </Protected>} />
          <Route path="/listings/:id" element={<ListingDetails />} />
          <Route path="/events" element={<Events key="public" />} />
          <Route path="/events/new" element={<Protected roles={['organiser']}><EventEditor /></Protected>} />
          <Route path="/events/:id" element={<EventDetails />} />
          <Route path="/events/:id/edit" element={<Protected roles={['organiser']}><EventEditor key="edit" edit /></Protected>} />
          <Route path="/impact" element={<Impact />} />
        <Route path="*" element={<section className="panel narrow"><h1>Page not found</h1><p>This link may have moved or expired.</p>
          <div className="actions"><Link className="button" to="/">Back to Home</Link><Link className="button secondary" to="/browse">Browse food</Link></div>
        </section>} />
        </Route>
      </Routes>
  </>;
}

function SiteLayout({ navigation, layout, homePath, teamLink, fullWidth, connection, error }) {
  const dedicatedMap = new URLSearchParams(useLocation().search).get('view') === 'map';
  return <>
    {navigation}
    <main id="main" tabIndex={-1} className={(fullWidth ? 'content home-content ' : 'shell content ') + layout}>
      {connection}
      {error && <p className="notice error" role="alert">{error}</p>}
      <Outlet />
    </main>
    {!dedicatedMap && <Footer homePath={homePath} teamLink={teamLink} />}
  </>;
}

function Workspace({ navigation, connection, error, type }) {
  const { user } = useAuth();
  return <>
    {navigation}
    <main id="main" tabIndex={-1} className={type + '-workspace shell content'}>
      {connection}
      {error && <p className="notice error" role="alert">{error}</p>}
      {type === 'account' ? <div className="account-layout">
        <AccountNavigation />
        <div className="workspace-body"><Outlet /></div>
      </div> : <>
        {type === 'admin' && user.role === 'admin' && <nav className="admin-nav" aria-label="Administration sections">
          <Link to="/admin">Overview</Link><Link to="/admin#moderation">Listing reports</Link><Link to="/admin#users">Users</Link>
        </nav>}
        <Outlet />
      </>}
    </main>
  </>;
}

function AuthLayout({ themeControl, connection }) {
  return <div className="auth-page">
    <header className="auth-header">
      <Link to="/" className="brand"><BrandMark />Grably</Link>
      <div className="actions">
        <Link className="auth-back" to="/"><Icon name="arrowLeft" size={16} /> Back to home</Link>
        {themeControl}
      </div>
    </header>
    <div className="auth-body"><aside className="auth-art" aria-hidden="true"><img src="/illustrations/auth.svg" alt="" /><p>Good food deserves a second chance.</p></aside>
    <main id="main" className="auth-main" tabIndex={-1}>{connection}<Outlet /></main></div>
    <div className="auth-links" aria-label="Account help">
      <Link to="/help#privacy">Privacy</Link><Link to="/help#contact">Help</Link>
    </div>
  </div>;
}

function ChatRoute() {
  const location = useLocation();
  return <Chat key={location.pathname} />;
}

function AccountMenu({ user, logout, open, toggle, close }) {
  const initials = user.name.split(' ').filter(Boolean).slice(0, 2).map(word => word[0]).join('');
  return <div className="account-menu" data-account-panel="account">
    <button type="button" className="secondary account-trigger" aria-label={demoMode ? 'Account menu, demo mode' : 'Account menu'} aria-expanded={open} aria-controls="account-options" onClick={toggle}>
      <span className="account-avatar" aria-hidden="true">{initials}</span><span>Account</span>{demoMode && <small className="demo-indicator">Demo</small>}<Icon name="chevron" size={14} />
    </button>
    {open && <div id="account-options" onClick={event => { if (event.target.closest('a')) close(); }}>
      <div className="account-identity"><span className="account-avatar" aria-hidden="true">{initials}</span>
        <div><strong>{user.name}</strong><small>{roleNames[user.role]}</small></div>{demoMode && <small>Demo</small>}</div>
      <NavLink to="/profile"><Icon name="user" size={16} /> My Profile</NavLink>
      <NavLink to="/settings"><Icon name="settings" size={16} /> Account settings</NavLink>
      <hr />
      {user.role === 'admin' ? <>
        <Link to="/admin"><Icon name="activity" size={16} /> Admin Dashboard</Link>
        <Link to="/admin#moderation">Moderation</Link>
        <Link to="/admin#users">View Users</Link>
      </> : null}
      {owners.includes(user.role) && <NavLink to="/listings/manage"><Icon name="box" size={16} /> My Listings</NavLink>}
      {owners.includes(user.role) && <NavLink to="/incoming"><Icon name="inbox" size={16} /> Incoming Requests</NavLink>}
      {receivers.includes(user.role) && <NavLink to="/requests"><Icon name="clock" size={16} /> My Requests</NavLink>}
      {receivers.includes(user.role) && <NavLink to="/messages"><Icon name="chat" size={16} /> Messages</NavLink>}
      {user.role !== 'admin' && <NavLink to="/saved"><Icon name="heart" size={16} /> Saved Food</NavLink>}
      {user.role !== 'admin' && <NavLink to={user.role === 'organiser' ? '/events/mine' : '/events/joined'}><Icon name="calendar" size={16} /> My Events</NavLink>}
      <hr /><Link to="/help"><Icon name="help" size={16} /> Help</Link>
      {demoMode && <Link to="/settings#demo-accounts"><Icon name="user" size={16} /> Switch demo account</Link>}
      <button className="secondary account-signout" onClick={logout}><Icon name="logout" size={16} /> Sign Out</button>
    </div>}
  </div>;
}
