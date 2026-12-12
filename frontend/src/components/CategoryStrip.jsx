import { Link } from 'react-router-dom';
import { CATEGORIES, LISTING_TYPES } from '../constants/listingOptions';

// Food categories and listing types are separate groups. Values come from listingOptions.js.
export function CategoryStrip() {
  return <div className="category-strip">
    <ul className="category-scroll" aria-label="Food categories">
      {CATEGORIES.map(item => <li key={item.value}>
        <Link to={'/browse?' + new URLSearchParams({ category: item.value })}>
          <img src={item.art} alt="" width="84" height="84" loading="lazy" /><span>{item.label}</span></Link>
      </li>)}
    </ul>
    <ul className="type-links" aria-label="Listing types">
      {LISTING_TYPES.map(item => <li key={item.value}>
        <Link to={'/browse?type=' + item.value}><img src={'/categories/' + item.icon + '.svg'} alt="" width="28" height="28" />{item.label}</Link>
      </li>)}
    </ul>
  </div>;
}
