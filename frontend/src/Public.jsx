import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClock, useResource, formatDate, foodQuantity, demoMode } from './api';
import { ListingCard } from './Listings';
import { CategoryIcon, Icon } from './Icons';

const steps = [
  ['Find food', [
    ['Browse nearby', 'Find donations and food for sale near you.'],
    ['Request and chat', 'Sign in to request a listing and speak with its publisher.'],
    ['Pick up before expiry', 'After approval, open private pickup details in chat or My Requests. Confirm collection at handover.'],
  ]],
  ['Share food', [
    ['Capture and list', 'Take a live photo and enter quantity, expiry and pickup details.'],
    ['Review requests', 'Open Incoming Requests and approve one person to collect the listing.'],
    ['Confirm handover', 'Use chat to arrange the pickup and mark the food collected once it has changed hands.'],
  ]],
];
const categories = [
  ['Cooked food', 'category=Cooked+food', 'cooked'], ['Groceries', 'category=Groceries', 'groceries'],
  ['Fruit & vegetables', 'category=Produce', 'produce'], ['Bakery', 'category=Bakery', 'bakery'],
  ['Free donations', 'type=donation', 'donation'], ['Surplus sales', 'type=sale', 'sale'],
];
const faqs = [
  ['Which accounts can publish food?', 'Donors, receivers and event organisers can donate or sell. NGO accounts can request donations and paid food for collection.'],
  ['How do I pay for a sale?', 'The publisher lists the price in INR. Agree on payment and collection directly with the publisher.'],
  ['When should I allow camera and location access?', 'Allow camera and location access when you capture a listing photo. Browsing works without either permission. To use Nearby, allow your browser to share your current location.'],
  ['What happens when a listing expires?', 'It leaves public discovery. New requests, pickup access for receivers and collection confirmation are blocked after expiry.'],
  ['How do I report a listing?', 'Sign in and choose Report listing on the food detail page. Select the reason so an administrator can review it.'],
];

function sectionStatus(resource, empty) {
  if (resource.error) return <div className="section-state notice error" role="alert">
    <p>This section could not load.</p><button className="secondary" onClick={resource.reload}>Try again</button>
  </div>;
  if (!resource.data) return <p className="section-state" role="status">Loading…</p>;
  return empty;
}

function HomeSection({ id, band, children }) {
  return <section id={id} className={band ? 'home-section home-band' : 'home-section'}><div className="shell">{children}</div></section>;
}

function HowItWorks() {
  return <HomeSection id="how">
    <h2>How Grably works</h2>
    <div className="workflows">
      {steps.map(([label, items]) => <section key={label}>
        <h3>{label}</h3>
        <ol>{items.map(([title, description]) => <li key={title}>
          <strong>{title}</strong><p>{description}</p>
        </li>)}</ol>
      </section>)}
    </div>
    <div className="event-tip">
      <Icon name="calendar" />
      <div><h3>Hosting an event?</h3><p>Create an event with a seat limit. After it ends, donate leftover food from My Events.</p></div>
      <Link to="/events">Browse events</Link>
    </div>
  </HomeSection>;
}

const heroTitle = 'Surplus food for local pickup';

function HeroHeading() {
  const [length, setLength] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? heroTitle.length : 1);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const started = performance.now();
    let frame;
    function type(now) {
      const count = Math.min(heroTitle.length, 1 + Math.floor((now - started) / 32));
      setLength(count);
      if (count < heroTitle.length) frame = requestAnimationFrame(type);
    }
    frame = requestAnimationFrame(type);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <h1 aria-label={heroTitle}>
    <span className="hero-title-full" aria-hidden="true">{heroTitle}</span>
    <span className="hero-title-typed" aria-hidden="true">{heroTitle.slice(0, length)}</span>
  </h1>;
}

function PickupPreview() {
  return <figure className="pickup-preview">
    <figcaption>From listing to pickup</figcaption>
    <ol>
      <li><span className="pickup-step-icon"><Icon name="location" /></span>
        <div><strong>Approximate area</strong><p>Visible on the public map</p></div></li>
      <li><span className="pickup-step-icon"><Icon name="chat" /></span>
        <div><strong>Request and arrange collection</strong><p>Talk with the person sharing the food</p></div></li>
      <li><span className="pickup-step-icon"><Icon name="lock" /></span>
        <div><strong>Private pickup details</strong><p>Shared with the approved requester</p></div></li>
    </ol>
  </figure>;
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
    for (const section of document.querySelectorAll('#how, #food, #upcoming, #community-impact')) observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const filter = demoMode ? '' : '?excludeDemo=1';
  const food = useResource('/listings' + filter);
  const events = useResource('/events' + filter);
  const impact = useResource('/impact' + filter);
  const now = useClock();
  const active = food.data?.listings.filter(item => Date.parse(item.expiresAt) > now).slice(0, 3);
  const upcoming = events.data?.filter(item => Date.parse(item.startsAt) > now).slice(0, 3);
  return <>
    <section id="top" className="hero"><div className="shell home-hero">
      <div className="hero-copy">
        <HeroHeading />
        <p>Donate or sell extra meals and groceries from your household, restaurant or event. Nearby people and NGOs can request food and arrange collection.</p>
        <div className="actions hero-actions">
          <Link className="button" to="/browse">Explore Food</Link>
          <Link className="button secondary" to="/register">Get Started</Link>
        </div>
      </div>
      <PickupPreview />
    </div></section>
    <HomeSection id="categories" band>
      <h2>Explore categories</h2>
      <div className="category-grid">{categories.map(([label, query, icon]) =>
        <Link key={label} to={'/browse?' + query}><CategoryIcon name={icon} size={20} />{label}</Link>
      )}</div>
    </HomeSection>
    <HomeSection id="food">
      <div className="heading"><h2>Available food</h2><Link to="/browse">View all listings</Link></div>
      {active?.length ? <div className="cards">{active.map(item => <ListingCard key={item.id} listing={item} now={now} />)}</div> :
        sectionStatus(food, <p className="section-state">No food is available right now. <Link to="/listings/new?type=donation">Have surplus to share?</Link></p>)}
    </HomeSection>
    <HowItWorks />
    <HomeSection id="upcoming" band>
      <div className="heading"><h2>Upcoming events</h2><Link to="/events">View all events</Link></div>
      {upcoming?.length ? <ul className="home-events">{upcoming.map(event => <li key={event.id}>
        <div><h3><Link to={'/events/' + event.id}>{event.name}</Link></h3>
          <p><time dateTime={event.startsAt}>{formatDate(event.startsAt)}</time> · {event.area}</p></div>
        <span>{!event.remainingSeats ? 'Full' : event.remainingSeats === 1 ? '1 seat left' : event.remainingSeats + ' seats left'}</span>
      </li>)}</ul> : sectionStatus(events, <p className="section-state">No upcoming events are listed yet.</p>)}
    </HomeSection>
    <HomeSection id="safety"><div className="heading"><h2>Food safety and pickup privacy</h2>
      <Link to="/help#safety">Read the safety guidance</Link></div>
      <p id="privacy" className="muted">Listings and photos are public. The publisher and approved requester can see exact pickup details.</p>
      <Link id="reporting" to="/help#reporting">How to report a listing</Link>
    </HomeSection>
    <HomeSection id="community-impact" band>
      <div className="heading"><h2>Community impact</h2><Link to="/impact">View impact</Link></div>
      {impact.data?.completedCollections ? <div className="home-impact">
        <p><strong>{impact.data.completedCollections.toLocaleString('en-IN')}</strong> completed {impact.data.completedCollections === 1 ? 'collection' : 'collections'}</p>
        <ul>{impact.data.quantities.map(({ quantity, unit }) => <li key={unit}>{foodQuantity(quantity, unit)} collected</li>)}</ul>
      </div> : sectionStatus(impact, <p className="section-state">No completed collections yet. Food totals appear once a pickup is confirmed.</p>)}
    </HomeSection>
    <About />
    <Faq />
    <Team />
  </>;
}

function Safety() {
  return <HomeSection id="safety">
      <h2>Food safety and pickup privacy</h2>
      <div className="safety-grid">
        <div>
          <h3>Before you share or collect</h3>
          <p>Use clean containers, store food at safe temperatures and list known allergens. Ask the publisher about storage or ingredients if you are unsure.</p>
          <p>A camera photo and expiry timer cannot establish whether food is safe. Only share or collect food you are confident has been handled safely.</p>
          <p id="reporting">Use <strong>Report listing</strong> on a listing’s detail page if something looks unsafe or misleading.</p>
          <p><a href="https://www.fssai.gov.in/upload/uploadfiles/files/Gazette_Notification_Surplus_Food_06_08_2019.pdf">FSSAI surplus food guidance</a> · <a href="https://www.who.int/activities/promoting-safe-food-handling/five-key-to-safer-food/">WHO’s five keys to safer food</a></p>
        </div>
        <div id="privacy">
          <h3>What others can see</h3>
          <p>Your display name, listing description, photograph and approximate pickup area are public. Exact pickup details are visible to the publisher and the requester with active approval.</p>
          <p>{demoMode ? 'Demo privacy is an interface simulation. Use fictional information and keep personal details out of listings and messages.' :
            'Only request participants can open their chat. Keep private addresses and personal details out of public text and photographs.'}</p>
        </div>
      </div>
  </HomeSection>;
}

function About() {
  return <HomeSection id="about" band><div className="mission">
      <h2>About Grably</h2>
      <p>Grably is a Chitkara University student project that helps people keep surplus food in their neighbourhood. Households, restaurants and event organisers can list extra food for donation or sale. Individuals and NGOs can request what they need and arrange local pickup.</p>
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
      <p>For questions about a particular pickup, open its request chat. To flag a food listing for moderation, use the report option on its details page.</p>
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
  </div></section>;
}

export function Footer({ homePath, teamLink }) {
  const information = homePath === '/' ? '/' : '/help';
  const groups = [
    ['Explore', [['Explore Food', '/browse'], ['Events', '/events'], ['Community impact', '/impact']]],
    ['Grably', [['How It Works', information + '#how'], ['About', information + '#about'], ['Our Team', teamLink]]],
    ['Help and safety', [['Help', '/help'], ['Food safety', '/help#safety'],
      ['Pickup privacy', '/help#privacy'], ['Report a listing', '/help#reporting']]],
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
