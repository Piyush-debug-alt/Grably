import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClock, useResource, formatDate, demoMode } from './api';
import { ListingCard } from './Listings';
import { CategoryIcon } from './Icons';

const steps = [
  ['Receiver / Buyer', [
    ['Discover food', 'Browse surplus meals and groceries nearby.', 'find'],
    ['Request food', 'Choose an available listing and send a request.', 'form'],
    ['Coordinate pickup', 'After approval, view the pickup address and talk with the donor in chat.', 'chat'],
    ['Collect food', 'Pick up your food and confirm the collection.', 'check'],
  ]],
  ['Donor / Seller', [
    ['Capture food', 'Take a photograph with Grably’s live camera.', 'camera'],
    ['Create a listing', 'Enter food details, quantity, expiry and a private pickup address.', 'form'],
    ['Approve a request', 'Review incoming requests and choose a receiver.', 'check'],
    ['Share food', 'Arrange pickup in chat and confirm the handover.', 'chat'],
  ]],
  ['NGO', [
    ['Discover donations', 'Filter the food listings to find donations nearby.', 'find'],
    ['Request donations', 'Choose food your organisation can use.', 'form'],
    ['Coordinate collection', 'Arrange pickup with the donor after approval.', 'chat'],
    ['Redistribute food', 'Collect and redistribute the food responsibly.', 'check'],
  ]],
  ['Event Organiser', [
    ['Create an event', 'Publish event details and set the number of seats.', 'calendar'],
    ['Manage participation', 'Track joins and remaining seats in My Events.', 'form'],
    ['Complete the event', 'Find the completed event in My Events and set aside suitable surplus food.', 'check'],
    ['Donate leftovers', 'Create a donation from the completed event.', 'camera'],
  ]],
];
const stepIcons = {
  find: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 5 5',
  form: 'M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6',
  chat: 'M4 5h16v11h-9l-5 4v-4H4V5Zm4 5h8m-8 3h5',
  check: 'M20 7 10 17l-5-5',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3V7Zm12 6a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  calendar: 'M4 6h16v14H4V6Zm0 4h16M8 3v5m8-5v5',
};
const groups = [
  ['Households', 'Share extra portions or groceries you can safely pass on.', '/listings/new', 'Donate'],
  ['Restaurants', 'List surplus as a donation or a sale and give people a clear pickup window.', '/listings/new?type=sale', 'List surplus'],
  ['NGOs', 'Find donations that your organisation can collect and redistribute.', '/browse?type=donation', 'Browse donations'],
  ['Event organisers', 'Create a community event or share safe leftovers after it ends.', '/events', 'Explore events'],
  ['Individuals', 'Look for meals and groceries in your area before creating an account.', '/browse', 'Explore food'],
];
const faqs = [
  ['How do I donate food?', 'Sign in with a donor, receiver or event organiser account, choose Donate Food and capture a live photo. Include the quantity, expiry and any known allergens.'],
  ['Can I sell surplus food?', 'Yes. Choose Sale and set a price in INR. Agree on payment directly with the receiver.'],
  ['How do I request and collect food?', 'Open an available listing and send a request. After approval, use the pickup address and request chat to agree on collection.'],
  ['When do I need an account?', 'You can browse food, events, impact and help as a visitor. Sign in to publish, save, request, report, chat or join.'],
  ['How should I check food safety?', 'Read the donor’s ingredients, allergens, handling notes and expiry. Ask about anything unclear and decline food if you are unsure it is safe.'],
  ['Who can see my location?', 'Visitors see your approximate area and rounded map position. The private pickup address is available to you and to the receiver with an active approval.'],
];

function sectionStatus(resource, empty) {
  if (resource.error) return <p className="notice" role="status">Live data is temporarily unavailable. <button className="secondary" onClick={resource.reload}>Retry</button></p>;
  if (!resource.data) return <p role="status">Loading…</p>;
  return empty;
}

function HomeSection({ id, band, children }) {
  return <section id={id} className={band ? 'home-section home-band' : 'home-section'}><div className="shell">{children}</div></section>;
}

function HowItWorks() {
  const [role, setRole] = useState(0);
  return <HomeSection id="how">
    <h2>How Grably works</h2>
    <div className="process-roles" role="group" aria-label="Choose a role">
      {steps.map(([label], index) => <button type="button" key={label} aria-pressed={role === index} onClick={() => setRole(index)}>{label}</button>)}
    </div>
    <ol className="process-steps" key={role}>
      {steps[role][1].map(([title, description, icon], index) => <li key={title}>
        <span className="process-number" aria-hidden="true">{index + 1}</span>
        <div>
          <h3><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={stepIcons[icon]} /></svg>{title}</h3>
          <p>{description}</p>
        </div>
      </li>)}
    </ol>
  </HomeSection>;
}

const heroTitle = 'Good food belongs on a plate.';

function HeroHeading() {
  const [length, setLength] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? heroTitle.length : 1);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let count = 1;
    const timer = window.setInterval(() => {
      count++;
      setLength(count);
      if (count === heroTitle.length) window.clearInterval(timer);
    }, 42);
    return () => window.clearInterval(timer);
  }, []);

  return <h1 aria-label={heroTitle}>
    <span className="hero-title-full" aria-hidden="true">{heroTitle}</span>
    <span className="hero-title-typed" aria-hidden="true">{heroTitle.slice(0, length)}</span>
  </h1>;
}

export function Home() {
  useEffect(() => {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('revealed');
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -28px' });
    for (const section of document.querySelectorAll('.home-section')) observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const food = useResource('/listings');
  const events = useResource('/events');
  const impact = useResource('/impact');
  const now = useClock();
  const active = food.data?.listings.filter(item => Date.parse(item.expiresAt) > now).slice(0, 3);
  const upcoming = events.data?.filter(item => Date.parse(item.startsAt) > now).slice(0, 3);
  return <>
    <section id="top" className="hero"><div className="shell home-hero">
      <div className="hero-copy">
        <HeroHeading />
        <p>Find surplus meals and groceries for local pickup. Share what your household, restaurant or event has left over.</p>
        <div className="actions hero-actions">
          <Link className="button" to="/register">Sign Up</Link>
          <Link className="button outline" to="/login">Sign In</Link>
        </div>
      </div>
    </div></section>
    <HowItWorks />
    <HomeSection band>
      <h2>Explore categories</h2>
      <div className="category-grid">{[['Cooked food', 'category=Cooked+food', 'cooked'], ['Groceries', 'category=Groceries', 'groceries'], ['Fruits & vegetables', 'category=Produce', 'produce'], ['Bakery products', 'category=Bakery', 'bakery'], ['Donations', 'type=donation', 'donation'], ['Surplus for sale', 'type=sale', 'sale']].map(([label, query, icon]) =>
        <Link key={label} to={'/browse?' + query}><CategoryIcon name={icon} size={24} />{label}</Link>
      )}</div>
    </HomeSection>
    <HomeSection id="food" band>
      <div className="heading"><h2>Available food</h2><Link to="/browse">View all listings</Link></div>
      {active?.length ? <div className="cards">{active.map(item => <ListingCard key={item.id} listing={item} now={now} />)}</div> : sectionStatus(food, <p>There’s no food available yet. <Link to="/listings/new">Share the first listing.</Link></p>)}
    </HomeSection>
    <HomeSection id="upcoming">
      <div className="heading"><h2>Upcoming events</h2><Link to="/events">View all events</Link></div>
      {upcoming?.length ? <div className="cards">{upcoming.map(event => <article className="panel" key={event.id}>
        <h3><Link to={'/events/' + event.id}>{event.name}</Link></h3><p>{formatDate(event.startsAt)} · {event.area}</p><p>{event.remainingSeats} seats available</p>
      </article>)}</div> : sectionStatus(events, <p>No upcoming events. <Link to="/events">Browse events</Link></p>)}
    </HomeSection>
    <HomeSection>
      <h2>Who can use Grably</h2>
      <div className="community-list">{groups.map(([name, detail, url, action]) => <article key={name}>
        <h3>{name}</h3><p>{detail}</p>
        <Link to={url}>{action}</Link>
      </article>)}</div>
    </HomeSection>
    <Safety />
    <HomeSection band>
      <div className="heading"><h2>Grably’s impact</h2><Link to="/impact">View impact</Link></div>
      {impact.data ? <dl className="home-stats">{[['Food listings', impact.data.totalListings], ['Collections completed', impact.data.completedCollections], ['Community events', impact.data.totalEvents]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : sectionStatus(impact)}
    </HomeSection>
    <About />
    <Faq />
    <Team />
  </>;
}

function Safety() {
  return <HomeSection id="safety">
      <h2>Trust, privacy and food safety</h2>
      <div className="safety-grid">
        <div>
          <h3>Before you share or collect</h3>
          <p>Use clean, covered containers, separate raw and cooked food, and follow safe storage instructions. Share known allergens and use the expiry countdown to plan collection. Ask the donor if anything is unclear.</p>
          <p>{demoMode ? 'Demo photos stay in the current tab. Pickup details and messages are fictional examples.' :
            'Grably records the time of capture on the server and stores a protected hash of the capture location.'} A photo cannot verify food safety, allergens or authenticity.</p>
          <p id="reporting">Use <strong>Report listing</strong> on a listing’s detail page if something looks unsafe or misleading.</p>
          <p><a href="https://www.fssai.gov.in/upload/uploadfiles/files/Gazette_Notification_Surplus_Food_06_08_2019.pdf">FSSAI surplus food guidance</a> · <a href="https://www.who.int/activities/promoting-safe-food-handling/five-key-to-safer-food/">WHO’s five keys to safer food</a></p>
        </div>
        <div id="privacy">
          <h3>What others can see</h3>
          <p>Public listings show your display name, food details and an approximate map location. The pickup view is available to the owner and the receiver with active approval.</p>
          <p>{demoMode ? 'Demo privacy is an interface simulation. Use fictional information and keep personal details out of listings and messages.' :
            'Only request participants can open their chat. Your theme and recently viewed listings are kept in this browser. Keep personal details out of public listing fields.'}</p>
        </div>
      </div>
  </HomeSection>;
}

function About() {
  return <HomeSection id="about" band><div className="mission">
      <h2>About Grably and our mission</h2>
      <p className="mission-lead">A meal left over in one kitchen can be useful in another.</p>
      <p>Households can share extra portions, restaurants can donate or sell unsold food, NGOs can coordinate redistribution, and event organisers can offer leftovers. Grably is built around surplus and responsible local pickup. People arrange collection together through a request and approval process.</p>
      <p>Keeping usable food in the community helps reduce waste and makes it easier to share what is already available.</p>
  </div></HomeSection>;
}

function Faq() {
  return <HomeSection id="faq">
      <h2>Frequently asked questions</h2>
      {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
  </HomeSection>;
}

export function Help() {
  return <article className="help-page"><h1>Help with Grably</h1><HowItWorks /><Safety /><Faq />
    <HomeSection id="contact"><h2>Getting help</h2>
      <p>Use request chat to coordinate a pickup. Use the report option on a listing to flag an issue for moderation.</p>
      <p className="muted">Grably does not offer a general support inbox or an account recovery service.</p>
    </HomeSection><About /></article>;
}

const teamMembers = [
  { initials: 'JK', name: 'Jasanpreet Kaur', role: 'Listings and Data Layer',
    work: 'Camera capture, listing APIs, MongoDB schemas, expiry management and geospatial search.' },
  { initials: 'MJ', name: 'Manav Jain', role: 'Backend and Security',
    work: 'Authentication, role-based access, the SQL database, request approval and DevOps.' },
  { initials: 'PM', name: 'Piyush Mehta', role: 'Frontend and Real-Time Communication',
    work: 'React frontend, maps, Socket.io chat, events and the impact dashboard.' },
];

export function Team() {
  return <section id="team" className="home-section team-section" aria-labelledby="team-heading"><div className="shell">
    <h2 id="team-heading" tabIndex={-1}>Our Team</h2>
    <p className="muted">Meet the three students who built Grably at Chitkara University.</p>
    <div className="team-members">
      {teamMembers.map(member => <article key={member.name}>
        <span className="team-avatar" aria-hidden="true">{member.initials}</span>
        <div>
          <h3>{member.name}</h3>
          <p className="team-role">{member.role}</p>
          <p className="muted">{member.work}</p>
        </div>
      </article>)}
    </div>
    <p className="team-credit muted">Project guidance by Dr. Astha Gupta</p>
  </div></section>;
}

export function Footer({ homePath, teamLink }) {
  const help = homePath === '/' ? '/' : '/help';
  const groups = [
    ['Explore', [['Explore Food', '/browse'], ['Free Donations', '/browse?type=donation'],
      ['Surplus Sales', '/browse?type=sale'], ['Events', '/events']]],
    ['Grably', [['About Us', help + '#about'], ['Our Team', teamLink],
      ['How It Works', help + '#how'], ['Our Impact', '/impact']]],
    ['Help and Safety', [['Frequently Asked Questions', help + '#faq'], ['Food Safety', help + '#safety'],
      ['Privacy Information', help + '#privacy'], ['Reporting guidance', help + '#reporting'], ['Getting help', '/help#contact']]],
  ];
  return <footer className="site-footer"><div className="shell">
    <div className="footer-main">
      <div className="footer-brand">
        <Link to={homePath} className="brand">Grably</Link>
        <p>Find, donate or sell surplus meals and groceries for local pickup.</p>
      </div>
      <nav className="footer-links" aria-label="Footer">
        {groups.map(([heading, links]) => <div key={heading}>
          <h2>{heading}</h2>
          <ul>{links.map(([label, to]) => <li key={label}><Link to={to}>{label}</Link></li>)}</ul>
        </div>)}
      </nav>
    </div>
    <div className="footer-bottom">
      <p>© {new Date().getFullYear()} Grably</p>
      <p>A student initiative developed at Chitkara University.</p>
    </div>
  </div></footer>;
}
