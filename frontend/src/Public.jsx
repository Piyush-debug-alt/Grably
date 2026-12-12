import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useClock, useResource, formatDate, foodQuantity, demoMode } from './api';
import { ListingCard } from './Listings';
import { Icon } from './Icons';
import { SearchBar } from './components/SearchBar';
import { CategoryStrip } from './components/CategoryStrip';
import { BrandMark } from './components/BrandMark';
import { WhyArt } from './components/WhyArt';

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
const faqs = [
  ['Which accounts can publish food?', 'Households, restaurants and event organisers can donate or sell. NGO accounts can request donations and food for sale. Animal shelter donations are free and can be requested only by NGO accounts registered as animal shelters.'],
  ['How do I pay for a sale?', 'Grably does not process payments or delivery. The price is shown in INR. After the publisher approves your request, agree on payment and collection directly with them.'],
  ['Why does Grably need my camera and location?', 'The publishing form uses your live camera and supplied location. The server validates and strips metadata from the JPEG, records its receipt time and hashes the supplied coordinates. Browsing works without either permission.'],
  ['What happens when a listing expires?', 'It disappears from public discovery. New requests, requester pickup access and collection confirmation are blocked after expiry.'],
  ['Who can see the pickup address?', 'The public sees the approximate area. The exact address is available to the publisher and to the requester while their approval is active.'],
  ['How do I report a listing?', 'Sign in and choose Report listing on the food detail page. Pick a reason so an administrator can review it.'],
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


const reasons = [
  ['Reduce food waste', 'Meals and groceries reach people before they expire.', 'cooked'],
  ['Find affordable surplus', 'Browse free donations and surplus sales near you.', 'sale'],
  ['Share with neighbours and NGOs', 'Households, restaurants and organisers can share extra food.', 'donation'],
  ['Pickup stays private', 'The public sees an approximate area. The exact address unlocks only after approval.', 'other'],
];

function WhyGrably() {
  return <HomeSection id="why" band>
    <h2 className="why-title">Why use Grably?</h2>
    <div className="why-grid">
      {reasons.map(([title, text, art], index) => <article key={title} className={'why-item why-' + index}>
        <img src={'/categories/' + art + '.svg'} alt="" width="56" height="56" loading="lazy" />
        <div><h3>{title}</h3><p>{text}</p></div>
      </article>)}
      <div className="why-center"><WhyArt /></div>
    </div>
  </HomeSection>;
}


export function Home({ setNearby }) {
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
  const filter = demoMode ? '' : '?excludeDemo=1';
  const food = useResource('/listings' + filter);
  const events = useResource('/events' + filter);
  const impact = useResource('/impact' + filter);
  const now = useClock();
  const active = food.data?.listings.filter(item => Date.parse(item.expiresAt) > now).slice(0, 3);
  const upcoming = events.data?.filter(item => Date.parse(item.startsAt) > now).slice(0, 3);
  return <>
    <section id="top" className="hero hero-rich"><div className="shell home-hero">
      <div className="hero-copy">
        <p className="eyebrow">Surplus food · local pickup</p>
        <h1>Good food deserves a second chance.</h1>
        <p>Find free and surplus meals and groceries near you, or share what you can’t finish. Pickup is arranged directly with the publisher.</p>
        <SearchBar setNearby={setNearby} />
        <div className="actions hero-actions">
          <Link className="button" to="/browse">Explore Food</Link>
          <Link className="button secondary" to="/listings/new?type=donation">Share surplus food</Link>
        </div>
      </div>
      <div className="hero-art" aria-hidden="true"><img src="/illustrations/hero.svg" alt="" width="520" height="440" /></div>
    </div></section>
    <HomeSection id="categories"><CategoryStrip /></HomeSection>
    <HomeSection id="food">
      <div className="heading"><h2>Available food</h2><Link to="/browse">View all listings</Link></div>
      {active?.length ? <div className="cards">{active.map(item => <ListingCard key={item.id} listing={item} now={now} />)}</div> :
        sectionStatus(food, <p className="section-state">No food is available right now. <Link to="/listings/new?type=donation">Have surplus to share?</Link></p>)}
    </HomeSection>
    <WhyGrably />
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
          <p>The listing form uses the live camera. The server validates the JPEG, removes image metadata, records when it received the upload, hashes the supplied coordinates and enforces expiry. Grably relies on the uploader for the authenticity of the photo and location. Donors and recipients assess food condition and suitability themselves.</p>
          <p>Keep addresses and other personal information out of public descriptions and photographs.</p>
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
    <div className="faq-list">
      {faqs.map(([question, answer]) => <details key={question} className="faq-item">
        <summary>{question}<span className="faq-icon" aria-hidden="true" /></summary>
        <p>{answer}</p>
      </details>)}
    </div>
  </HomeSection>;
}

export function Help() {
  return <article className="help-page"><h1>Help with Grably</h1><HowItWorks /><Safety /><Faq />
    <HomeSection id="contact"><h2>Getting help</h2>
      <p>For questions about a particular pickup, open its request chat. To flag a food listing for moderation, use the report option on its details page.</p>
    </HomeSection><About /></article>;
}

const teamMembers = [
  { name: 'Jasanpreet Kaur', role: 'Listings & Data', work: 'Food publishing, camera capture, MongoDB and expiry management.' },
  { name: 'Manav Jain', role: 'Backend & Security', work: 'Authentication, SQL database, request approvals and deployment.' },
  { name: 'Piyush Mehta', role: 'Frontend & Real-Time', work: 'Website interface, maps, chat, events and impact dashboard.' },
];

export function Team() {
  return <section id="team" className="home-section team-section" aria-labelledby="team-heading"><div className="shell">
    <h2 id="team-heading" tabIndex={-1}>Our Team</h2>
    <p className="muted">Grably was built by three students at Chitkara University as part of their Back End Engineering-II project.</p>
    <div className="team-members">
      {teamMembers.map(member => <article key={member.name}>
        <h3>{member.name}</h3>
        <p className="team-role">{member.role}</p>
        <hr />
        <p>{member.work}</p>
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
        <Link to={homePath} className="brand"><BrandMark />Grably</Link>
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
