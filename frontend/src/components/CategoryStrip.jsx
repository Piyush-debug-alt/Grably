import { Link } from 'react-router-dom';
import { CATEGORIES, LISTING_TYPES } from '../constants/listingOptions';

// Used on the public homepage and the signed-in marketplace.
// Food categories (one even row) and listing types/audiences (a separate group) come from listingOptions.js.
export function CategoryStrip({ explore = '/browse' }) {
  const link = (param, value) => explore + (explore.includes('?') ? '&' : '?') + new URLSearchParams({ [param]: value });
  return <div className="category-strip">
    <h2>Explore food by category</h2>
    <ul className="category-row" aria-label="Food categories">
      {CATEGORIES.map(item => <li key={item.value}>
        <Link to={link('category', item.value)}>
          <img src={item.art} alt="" width="96" height="96" loading="lazy" /><span>{item.label}</span></Link>
      </li>)}
    </ul>
    <div className="discovery-shortcuts">
      <ul className="audience-row" aria-label="Browse by listing type">
        <li><Link to={explore}>All food</Link></li>
        {LISTING_TYPES.map(item => <li key={item.value}>
          <Link to={link('type', item.value)}><img src={'/categories/' + item.icon + '.svg'} alt="" width="24" height="24" />{item.label}</Link>
        </li>)}
      </ul>
      <nav className="audience-shortcut" aria-label="Browse by donation audience">
        <Link to={link('audience', 'animal_shelters')}><img src="/categories/shelter.svg" alt="" width="24" height="24" />Animal shelter donations</Link>
      </nav>
    </div>
  </div>;
}
