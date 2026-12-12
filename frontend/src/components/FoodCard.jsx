import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import L from 'leaflet';
import { money, foodQuantity } from '../api';
import { SaveButton } from '../auth';
import { Icon } from '../Icons';
import { Expiry } from './ExpiryTimer';

// Public map point (approximate area only). Never reads private pickup data.
export function publicPoint(listing) {
  const point = listing.location?.coordinates;
  if (!Array.isArray(point) || point.length !== 2) return null;
  const [lng, lat] = point;
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 ? [lat, lng] : null;
}

export function ListingPhoto({ listing, className, lazy = false, onError }) {
  const [failed, setFailed] = useState(false);
  if (failed || !listing.imageUrl || listing.mediaHidden) {
    // Neutral fallback: never a stock or AI image.
    const label = listing.demo ? 'Demo listing · no photograph' : 'No photograph available';
    return <div className={(className || '') + ' photo-fallback'} role="img" aria-label={label}><Icon name="box" size={28} />
      {listing.demo && <small aria-hidden="true">{label}</small>}</div>;
  }
  return <img className={className} src={listing.imageUrl} alt={listing.name} loading={lazy ? 'lazy' : undefined} onError={() => {
    setFailed(true);
    onError?.();
  }} />;
}

const unavailable = { reserved: 'Reserved', collected: 'Collected', expired: 'Expired', withdrawn: 'Withdrawn' };

export function FoodCard({ listing, now, onSavedChange, nearby }) {
  const { pathname, search } = useLocation();
  const browseFrom = pathname === '/browse' || pathname === '/marketplace' ? pathname + search : null;
  const point = publicPoint(listing);
  const km = nearby && point ? L.latLng(nearby.lat, nearby.lng).distanceTo(point) / 1000 : null;
  const expired = Date.parse(listing.expiresAt) <= now;
  const terminal = listing.status === 'collected' || listing.status === 'withdrawn';
  const status = expired && !terminal ? 'Expired' : unavailable[listing.status];
  return <article className="food-card">
    <Link className="food-card-media" to={'/listings/' + listing.id} state={{ browseFrom }} tabIndex={-1} aria-hidden="true">
      <ListingPhoto key={listing.imageUrl} listing={listing} className="food-card-photo" lazy />
      {status ? <span className="food-card-status">{status}</span> : <Expiry badge date={listing.expiresAt} now={now} />}
    </Link>
    <div className="food-card-body">
      <h3><Link className="product-link" to={'/listings/' + listing.id} state={{ browseFrom }}>{listing.name}</Link></h3>
      {listing.ownerName && <p className="food-card-by">{listing.type === 'sale' ? 'Sold by' : 'Donated by'} {listing.ownerName}</p>}
      {listing.audience === 'animal_shelters' && <p className="food-card-by"><strong>Animal shelter donation</strong></p>}
      <div className="food-card-row">
        <strong className={listing.type === 'sale' ? 'food-card-price' : 'food-card-price free'}>{listing.type === 'sale' ? money(listing.price) + ' total' : 'Free'}</strong>
        <span>{foodQuantity(listing.quantity, listing.unit)}</span>
      </div>
      <p className="food-card-place"><Icon name="location" size={14} />{listing.area}
        {km !== null && <span> · {km < 1 ? '< 1 km' : '~' + Math.round(km) + ' km'}</span>}</p>
    </div>
    <SaveButton id={listing.id} name={listing.name} onChange={onSavedChange} compact />
  </article>;
}
