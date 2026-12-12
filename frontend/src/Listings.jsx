import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, owners, receivers, localDate, formatDate, money, foodQuantity, position, useResource, useClock, demoMode } from './api';
import { demoAreaLocations } from './demoData';
import { ConfirmButton, SaveButton, useAuth } from './auth';
import { CategoryIcon, Icon } from './Icons';
import { CATEGORIES, UNITS, countUnits } from './constants/listingOptions';
import { Expiry } from './components/ExpiryTimer';
import { FoodCard, ListingPhoto, publicPoint } from './components/FoodCard';

export { FoodCard as ListingCard };
const ListingCard = FoodCard;

const recentKey = demoMode ? 'grably-demo-recent-v1' : 'grably-recent';

function recentListings() {
  try {
    const value = JSON.parse(localStorage.getItem(recentKey) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function areaPopup(items, navigate, browseFrom) {
  const popup = document.createElement('div');
  popup.className = 'map-popup';
  const title = document.createElement('strong');
  title.textContent = 'Approximate pickup area';
  popup.append(title);
  for (const item of items) {
    const link = document.createElement('a');
    link.href = '/listings/' + encodeURIComponent(item.id);
    link.textContent = item.name;
    link.addEventListener('click', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      navigate(link.getAttribute('href'), { state: { browseFrom } });
    });
    popup.append(link);
  }
  return popup;
}

function ListingMap({ listings, selected, single = false, saved = false }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const browseFrom = pathname === '/browse' ? pathname + search : null;
  const element = useRef(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const map = useRef(null);
  const areas = useRef(new Map());
  const bounds = useRef(null);
  const hasPoints = listings.some(publicPoint);
  const showMap = !single || hasPoints;

  function fit() {
    if (!map.current || !bounds.current?.isValid()) return;
    map.current.fitBounds(bounds.current, { padding: [30, 30], maxZoom: single ? 14 : 13, animate: false });
  }

  useEffect(() => {
    if (!showMap) return;
    const instance = L.map(element.current, { scrollWheelZoom: false, zoomAnimation: false, maxZoom: 14 }).setView([30.7, 76.7], 10);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>', maxZoom: 18,
    });
    let hasTiles = false;
    setTilesFailed(false);
    tiles.on('tileerror', () => { if (!hasTiles) setTilesFailed(true); });
    tiles.on('tileload', () => { hasTiles = true; setTilesFailed(false); });
    tiles.addTo(instance);
    map.current = instance;
    const resize = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    resize.observe(element.current);
    return () => { resize.disconnect(); instance.remove(); map.current = null; };
  }, [showMap]);

  useEffect(() => {
    if (!map.current) return;
    const layer = L.layerGroup().addTo(map.current);
    areas.current.clear();
    bounds.current = L.latLngBounds([]);
    const groups = new Map();
    for (const item of listings) {
      const point = publicPoint(item);
      if (!point) continue;
      const key = String(point);
      if (!groups.has(key)) groups.set(key, { point, items: [] });
      groups.get(key).items.push(item);
    }
    for (const { point, items } of groups.values()) {
      // A 0.02-degree rounding cell fits inside this area, even at the equator.
      const area = L.circle(point, { radius: 1600, color: '#24734b', fillOpacity: 0.16, weight: 2 }).addTo(layer);
      if (single) area.bindTooltip('Approximate pickup area');
      else {
        area.bindPopup(areaPopup(items, navigate, browseFrom), { maxWidth: 220, maxHeight: 240 });
        for (const item of items) areas.current.set(item.id, area);
      }
      bounds.current.extend(area.getBounds());
    }
    fit();
    return () => { layer.remove(); areas.current.clear(); };
  }, [listings, single, showMap, navigate, browseFrom]);

  useEffect(() => {
    if (selected == null) {
      map.current?.closePopup();
      return;
    }
    const area = areas.current.get(selected);
    if (area && !area.isPopupOpen()) {
      map.current.panInside(area.getLatLng(), { padding: [24, 24], animate: false });
      area.openPopup();
    }
  }, [selected, listings]);

  if (!showMap) return <p className="map-empty muted">Approximate map location is unavailable for this listing.</p>;
  return <div className="map-frame">
    {!single && <div className="map-controls">
      <span className="map-legend">Approximate pickup areas</span>
      <button type="button" className="secondary" disabled={!hasPoints} onClick={fit}>{saved ? 'Fit to Saved Areas' : 'Fit to Results'}</button>
    </div>}
    <div className="map" ref={element} role="region" aria-label="Map of approximate pickup locations" />
    {tilesFailed && <p className="map-tile-notice muted" role="status">Map background unavailable.{hasPoints && ' Approximate areas are still available.'}</p>}
  </div>;
}

export function PrivatePickupMap({ point, center, onSelect }) {
  const element = useRef(null);
  const map = useRef(null);
  const initialCenter = useRef(center || (point && [point.lat, point.lng]) || [30.7, 76.7]);
  const lat = point?.lat;
  const lng = point?.lng;
  useEffect(() => {
    const instance = L.map(element.current, { scrollWheelZoom: false }).setView(initialCenter.current, 15);
    // Fetch coarse background tiles only. The exact pin is drawn locally.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxNativeZoom: 12, maxZoom: 19, referrerPolicy: 'origin',
    }).addTo(instance);
    if (onSelect) instance.on('click', ({ latlng }) => {
      const { lat, lng } = latlng.wrap();
      onSelect({ lat, lng });
    });
    map.current = instance;
    return () => { instance.remove(); map.current = null; };
  }, [onSelect]);
  useEffect(() => {
    if (lat == null || lng == null) return;
    const instance = map.current;
    const marker = L.circleMarker([lat, lng], { radius: 8, color: '#24734b', fillOpacity: 0.9 }).addTo(instance);
    instance.panTo([lat, lng], { animate: false });
    return () => marker.remove();
  }, [lat, lng, onSelect]);
  return <div className="map private-pickup-map" ref={element} role="region"
    tabIndex={onSelect ? 0 : undefined} onKeyDown={onSelect ? event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const { lat, lng } = map.current.getCenter().wrap();
      onSelect({ lat, lng });
    } : undefined}
    aria-label={onSelect ? 'Select the private pickup point' : 'Private map of exact pickup location'} />;
}

export function ListingViews({ view, onChange }) {
  return <div className="view-toggle" role="group" aria-label="Results view">
    {['Grid', 'List', 'Map'].map(label => {
      const value = label.toLowerCase();
      return <button key={value} type="button" className="secondary with-icon"
        aria-pressed={view === value} onClick={() => onChange(value)}>
        <Icon name={value} size={16} /> {label}
      </button>;
    })}
  </div>;
}

export function ResultsMap({ listings, now, onSavedChange, saved = false, nearby }) {
  const [selected, setSelected] = useState(null);
  const [mobileResults, setMobileResults] = useState(false);
  const selectedId = listings.some(item => item.id === selected) ? selected : null;
  return <section className={'map-workspace' + (mobileResults ? ' showing-results' : '')} aria-label={saved ? 'Saved food map' : 'Marketplace map'}>
    <button type="button" className="secondary map-mobile-toggle" onClick={() => setMobileResults(value => !value)}>
      {mobileResults ? 'Show map' : 'Show results'}
    </button>
    <div className="map-result-list">
      {listings.map(item => <div key={item.id} id={'map-result-' + item.id} className={selectedId === item.id ? 'map-result selected' : 'map-result'}>
        <ListingCard listing={item} now={now} onSavedChange={onSavedChange} nearby={nearby} />
        {publicPoint(item) && <button type="button" className="secondary map-select" aria-pressed={selectedId === item.id} onClick={() => {
          setSelected(item.id);
          setMobileResults(false);
        }}>Show on map</button>}
      </div>)}
    </div>
    <ListingMap listings={listings} selected={selectedId} saved={saved} />
  </section>;
}

export function FoodSearch({ query = '', onSearch }) {
  const [value, setValue] = useState(query);
  useEffect(() => setValue(query), [query]);
  return <form className="food-search" role="search" onSubmit={event => {
    event.preventDefault();
    onSearch(value.trim());
  }}>
    <Icon name="search" size={20} />
    <input type="text" name="q" aria-label="Search food" maxLength="80" placeholder="Search food" value={value} onChange={event => setValue(event.target.value)} />
    {value && <button type="button" className="clear-search" title="Clear search" aria-label="Clear search" onClick={() => { setValue(''); onSearch(''); }}><Icon name="close" size={16} /></button>}
    <button type="submit">Search</button>
  </form>;
}

const types = [['', 'All food'], ['donation', 'Free donations'], ['sale', 'For sale']];
const diets = [['', 'Any diet'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'],
  ['non-vegetarian', 'Non-vegetarian'], ['unspecified', 'Unspecified']];
const filterKeys = ['category', 'type', 'diet', 'area', 'minPrice', 'maxPrice', 'nearby', 'km', 'expiresWithin'];

function FilterChoices({ name, options, selected }) {
  return <div className="filter-choices">{options.map(([value, label]) => <label key={value}>
    <input type="radio" name={name} value={value} defaultChecked={selected === value} />{label}
  </label>)}</div>;
}

function AdvancedFilters({ params, formId, onApply, onReset, shelterBrowse }) {
  const [type, setType] = useState(params.get('type') || '');
  const [near, setNear] = useState(params.get('nearby') === '1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function apply(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (values.get('minPrice') && values.get('maxPrice') && Number(values.get('minPrice')) > Number(values.get('maxPrice'))) {
      setError('Maximum price must be at least the minimum price.');
      return;
    }
    setBusy(true);
    setError('');
    try { await onApply(values); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <>
    <form id={formId} className="filter-body" onSubmit={apply}>
      <fieldset><legend>Category</legend><FilterChoices name="category" selected={params.get('category') || ''}
        options={[[ '', 'All categories'], ...CATEGORIES.map(item => [item.value, item.label])]} /></fieldset>
      {!shelterBrowse && <fieldset onChange={event => setType(event.target.value)}><legend>Listing type</legend>
        <FilterChoices name="type" selected={type} options={types} /></fieldset>}
      <fieldset><legend>Dietary preferences</legend><FilterChoices name="diet" selected={params.get('diet') || ''} options={diets} /></fieldset>
      {!shelterBrowse && type === 'sale' && <fieldset><legend>Price range</legend><div className="filter-price">
        <label>Min price (INR)<input name="minPrice" type="number" min="0" max="100000" step=".01" defaultValue={params.get('minPrice') || ''} /></label>
        <label>Max price (INR)<input name="maxPrice" type="number" min="0" max="100000" step=".01" defaultValue={params.get('maxPrice') || ''} /></label>
      </div></fieldset>}
      <fieldset><legend>Location and distance</legend>
        <label className="check-label"><input type="checkbox" name="nearby" value="1" checked={near} onChange={event => setNear(event.target.checked)} /> Nearby discovery</label>
        <p className="muted filter-hint">Nearby uses your browser location. You may be asked for permission when you apply.</p>
        {near ? <label>Distance radius<select name="km" defaultValue={params.get('km') || '10'}>
          {[5, 10, 25, 50].map(km => <option key={km} value={km}>{km} km</option>)}
        </select></label> : <label>Pickup area<input name="area" maxLength="80" placeholder="Neighbourhood or city" defaultValue={params.get('area') || ''} /></label>}
      </fieldset>
      <fieldset><legend>Availability</legend><FilterChoices name="expiresWithin" selected={params.get('expiresWithin') ? '24' : ''}
        options={[[ '', 'Available now'], ['24', 'Expiring soon']]} /></fieldset>
    </form>
    <div className="filter-footer">
      {error && <p role="alert" className="notice error">{error}</p>}
      <div className="actions"><button className="secondary" type="button" disabled={busy} onClick={onReset}>Reset all</button>
        <button type="submit" form={formId} disabled={busy}>{busy ? 'Applying…' : 'Apply filters'}</button></div>
    </div>
  </>;
}

const emptyListings = [];

export function Browse({ nearby, setNearby }) {
  const [params, setParams] = useSearchParams();
  const [geoError, setGeoError] = useState('');
  const [locating, setLocating] = useState(false);
  const view = ['list', 'map'].includes(params.get('view')) ? params.get('view') : 'grid';
  const drawer = useRef(null);
  const filterButton = useRef(null);
  const [drawerVersion, setDrawerVersion] = useState(0);
  const [history] = useState(recentListings);
  const wantsNearby = params.get('nearby') === '1';
  const usingNearby = wantsNearby && !!nearby;
  const needsLocation = wantsNearby && !nearby;
  const query = new URLSearchParams(params);
  const requestedPage = Number(params.get('page'));
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 1000 ? requestedPage : 1;
  const type = params.get('type');
  const shelterBrowse = params.get('audience') === 'animal_shelters';
  const recent = history.filter(item => (item.audience === 'animal_shelters') === shelterBrowse);
  const expiring = params.get('expiresWithin');
  query.delete('nearby');
  query.delete('view');
  query.delete('lat');
  query.delete('lng');
  if (shelterBrowse) {
    query.delete('type');
    query.delete('minPrice');
    query.delete('maxPrice');
  }
  if (!demoMode) query.set('excludeDemo', '1');
  if (page === 1) query.delete('page');
  if (usingNearby) {
    query.set('lat', nearby.lat);
    query.set('lng', nearby.lng);
  } else {
    query.delete('km');
    if (query.get('sort') === 'distance') query.delete('sort');
  }
  const { data, error, reload } = useResource(needsLocation ? null : '/listings?' + query);
  const now = useClock();
  const expired = data?.listings.filter(item => Date.parse(item.expiresAt) <= now).length;
  const active = useMemo(() => data?.listings.filter(item => Date.parse(item.expiresAt) > Date.now()), [data, expired]);
  let resultsStatus = 'Loading listings…';
  if (needsLocation) resultsStatus = 'Location needed for nearby results';
  else if (error) resultsStatus = 'Listings unavailable';
  else if (active) {
    const label = active.length === 1 ? ' listing' : ' listings';
    resultsStatus = active.length + label + (page > 1 || data.hasNext ? ' on this page' : ' available');
  }
  const category = params.get('category') === 'Produce' ? 'Fruits and vegetables' : params.get('category');
  const selected = [
    [category, ['category']], [types.find(([key]) => key === type)?.[1], ['type']],
    [diets.find(([key]) => key && key === params.get('diet'))?.[1], ['diet']],
    [params.get('area'), ['area']], [minMaxLabel(params), ['minPrice', 'maxPrice']],
    [params.has('nearby') && (usingNearby ? 'Within ' + (params.get('km') || 10) + ' km' : 'Nearby · location needed'), ['nearby', 'km']],
    [expiring && 'Expiring soon', ['expiresWithin']],
  ].filter(([label]) => label);


  function update(changes, remove = []) {
    const next = new URLSearchParams(params);
    for (const key of [...remove, 'page']) next.delete(key);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  }

  function setType(value) {
    update({ type: value }, value === 'sale' ? [] : ['minPrice', 'maxPrice']);
  }

  async function apply(values) {
    const openDrawer = drawer.current;
    const changes = Object.fromEntries([...values].map(([key, value]) => [key, value.trim()]));
    if (changes.nearby && !nearby) setNearby(await position());
    if (!openDrawer?.open) return;
    if (!changes.nearby && params.get('sort') === 'distance') changes.sort = '';
    update(changes, filterKeys);
    openDrawer.close();
  }

  function reset() {
    update(params.get('sort') === 'distance' ? { sort: '' } : {}, filterKeys);
    setGeoError('');
    if (drawer.current.open) drawer.current.close();
  }

  function removeFilter(keys) {
    if (keys.includes('type')) keys = [...keys, 'minPrice', 'maxPrice'];
    update(keys.includes('nearby') && params.get('sort') === 'distance' ? { sort: '' } : {}, keys);
  }

  async function useNearby() {
    setGeoError('');
    if (usingNearby) {
      update({ nearby: '', sort: params.get('sort') === 'distance' ? '' : params.get('sort'), km: '' });
      return;
    }
    setLocating(true);
    try {
      setNearby(nearby || await position());
      update({ nearby: '1', area: '', sort: 'distance' });
    } catch (failure) {
      setGeoError(failure.message);
    } finally {
      setLocating(false);
    }
  }

  return <>
    <div className="browse-heading"><h1>Explore food &amp; groceries</h1>
      <p className="muted">Find donations and surplus food for local pickup.</p>
    </div>
    <section className="browse-controls" aria-label="Find food">
      <div className="market-tools browse-tools">
        <details className="market-location">
          <summary><Icon name="location" /><span>{params.get('area') || (usingNearby ? 'Near me' : 'Pickup area')}</span><Icon name="chevron" size={16} /></summary>
          <div className="panel market-location-panel"><form className="fields" onSubmit={event => {
            event.preventDefault();
            const area = new FormData(event.currentTarget).get('area').trim();
            update({ area, nearby: '', km: '', sort: query.get('sort') === 'distance' ? '' : query.get('sort') });
            event.currentTarget.closest('details').open = false;
          }}>
            <label>Pickup area<input key={params.get('area') || ''} name="area" maxLength="80" defaultValue={params.get('area') || ''} /></label>
            <button>Set area</button>
          </form></div>
        </details>
        <FoodSearch query={params.get('q') || ''} onSearch={q => update({ q })} />
        <button id="browse-filters" ref={filterButton} type="button" className="secondary filter-toggle" aria-haspopup="dialog" aria-controls="advanced-filters" onClick={() => {
          setDrawerVersion(version => version + 1);
          drawer.current.showModal();
        }}><Icon name="filter" size={16} /> Filters {selected.length > 0 && <span className="filter-count">{selected.length}</span>}</button>
      </div>
      <div className="quick-filters" aria-label="Quick filters">
        <button type="button" className="secondary" aria-pressed={!shelterBrowse}
          onClick={() => update({ audience: '' })}>Food for people</button>
        <button type="button" className="secondary" aria-pressed={shelterBrowse}
          onClick={() => update({ audience: 'animal_shelters', type: '', minPrice: '', maxPrice: '', sort: '' })}>Animal shelter donations</button>
        {!shelterBrowse && <>
        <button type="button" className="secondary" aria-pressed={!type} onClick={() => setType('')}>All food</button>
        <button type="button" className="secondary" aria-pressed={type === 'donation'} onClick={() => setType(type === 'donation' ? '' : 'donation')}>Free donations</button>
        <button type="button" className="secondary" aria-pressed={type === 'sale'} onClick={() => setType(type === 'sale' ? '' : 'sale')}>For sale</button>
        </>}
        <button id="nearby" type="button" className="secondary" aria-pressed={usingNearby} disabled={locating} onClick={useNearby}>{locating ? 'Locating…' : 'Nearby'}</button>
        <button type="button" className="secondary" aria-pressed={!!expiring} onClick={() => update({ expiresWithin: expiring ? '' : '24', sort: expiring ? '' : 'expiry' })}>Expiring soon</button>
      </div>
      {needsLocation && <p className="muted">Turn on Nearby to restore the distance filter.</p>}
      {geoError && <p className="notice error" role="alert">{geoError}</p>}
      <dialog ref={drawer} id="advanced-filters" className="filter-drawer" aria-labelledby="filter-title"
        onClick={event => { if (event.target === event.currentTarget) drawer.current.close(); }}
        onClose={() => filterButton.current?.focus({ preventScroll: true })}>
        <div className="filter-drawer-inner">
          <header><h2 id="filter-title">Filters</h2><button type="button" className="secondary" aria-label="Close filters" onClick={() => drawer.current.close()}><Icon name="close" /></button></header>
          <AdvancedFilters key={drawerVersion} formId="filter-draft" params={params} onApply={apply} onReset={reset} shelterBrowse={shelterBrowse} />
        </div>
      </dialog>
    </section>
    <div className="results-toolbar">
      <div>
        <p role="status">{resultsStatus}</p>
      </div>
      <div className="actions">
        <label className="sort-control">Sort <select aria-label="Sort results" value={query.get('sort') || (usingNearby ? 'distance' : 'newest')} onChange={event => update({ sort: event.target.value })}>
          <option value="newest">Newest</option><option value="expiry">Expiring first</option><option value="price">Lowest price</option>
          {usingNearby && <option value="distance">Nearest</option>}
        </select></label>
        <ListingViews view={view} onChange={value => {
          const next = new URLSearchParams(params);
          if (value === 'grid') next.delete('view');
          else next.set('view', value);
          setParams(next, { replace: true });
        }} />
      </div>
    </div>
    {selected.length > 0 && <div className="filter-chips" aria-label="Active filters">
      {selected.map(([label, keys]) => <button key={keys[0]} type="button" className="secondary" aria-label={'Remove ' + label + ' filter'} onClick={() => removeFilter(keys)}>{keys[0] === 'category' && <CategoryIcon name={params.get('category')} size={16} />}{label}<Icon name="close" size={14} /></button>)}
      <button type="button" className="clear-filters" onClick={reset}>Clear all</button>
    </div>}
    {error && <p className="notice error" role="alert">{error} <button className="secondary" onClick={reload}>Retry</button></p>}
    {active?.length === 0 && <div className="section-state empty-results">
      <p>No available food matches this search.</p>
      {(selected.length > 0 || params.has('q') || page > 1) && <button type="button" className="secondary" onClick={() => {
        setParams({ ...(view !== 'grid' && { view }), ...(shelterBrowse && { audience: 'animal_shelters' }) });
        setGeoError('');
      }}>Clear search and filters</button>}
    </div>}
    {view === 'map' && <ResultsMap listings={active || emptyListings} now={now} nearby={usingNearby ? nearby : null} />}
    {view !== 'map' && active?.length > 0 &&
      <div className={view === 'list' ? 'listing-rows' : 'cards'}>{active.map(listing =>
        <ListingCard key={listing.id} listing={listing} now={now} nearby={usingNearby ? nearby : null} />)}</div>}
    {data && (page > 1 || data.hasNext) && <div className="actions">
      <button className="secondary" disabled={page === 1} onClick={() => setParams({ ...Object.fromEntries(params), page: page - 1 })}>Previous</button>
      <span>Page {page}</span>
      <button className="secondary" disabled={!data.hasNext || page >= 1000} onClick={() => setParams({ ...Object.fromEntries(params), page: page + 1 })}>Next</button>
    </div>}
    {view !== 'map' && recent.length > 0 && <section className="dashboard-section"><h2>Recently viewed</h2><div className="actions">
      {recent.map(item => <Link key={item.id} to={'/listings/' + item.id}>{item.name}</Link>)}
    </div></section>}
  </>;
}

function minMaxLabel(params) {
  const min = params.get('minPrice');
  const max = params.get('maxPrice');
  if (min && max) return money(Number(min)) + ' to ' + money(Number(max));
  if (min) return 'From ' + money(Number(min));
  if (max) return 'Up to ' + money(Number(max));
  return '';
}

export function ListingDetails() {
  const { id } = useParams();
  return <ListingPage key={id} id={id} />;
}

function ListingPage({ id }) {
  const location = useLocation();
  const navigate = useNavigate();
  const browseFrom = typeof location.state?.browseFrom === 'string' ? location.state.browseFrom : '';
  const [params] = useSearchParams();
  const largeMap = params.get('view') === 'map';
  const { data: publicListing, error, reload: reloadListing } = useResource('/listings/' + id);
  const { user } = useAuth();
  const mayRequest = receivers.includes(user?.role);
  const canOwn = owners.includes(user?.role);
  const owned = useResource(canOwn && error ? '/listings/mine' : null);
  const requests = useResource(mayRequest ? '/requests/mine' : null);
  const [submitted, setSubmitted] = useState(null);
  const [suitabilityConfirmed, setSuitabilityConfirmed] = useState(false);
  const storedRequest = requests.data?.find(item => item.listingId === id) || submitted;
  const listing = publicListing || owned.data?.find(item => item.id === id);
  const shelterDonation = listing?.audience === 'animal_shelters';
  const mapListings = useMemo(() => listing ? [listing] : [], [listing]);
  const related = useResource(listing?.category ? '/listings?' + new URLSearchParams({
    category: listing.category, ...(shelterDonation && { audience: 'animal_shelters' }), ...(!demoMode && { excludeDemo: '1' }),
  }) : null);
  const now = useClock();
  const request = storedRequest && ['approved', 'pending'].includes(storedRequest.status) &&
    Date.parse(storedRequest.expiresAt || listing?.expiresAt) <= now
    ? { ...storedRequest, status: 'expired' } : storedRequest;
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState('');
  const photoDialog = useRef(null);
  const [failedPhoto, setFailedPhoto] = useState(null);
  const url = '/listings/' + id;
  useEffect(() => {
    if (!publicListing || (!demoMode && publicListing.demo)) return;
    const recent = recentListings().filter(item => item.id !== id).slice(0, 4);
    try { localStorage.setItem(recentKey, JSON.stringify([{ id, name: publicListing.name, audience: publicListing.audience }, ...recent])); }
    catch { /* Browsing works without local storage. */ }
  }, [publicListing, id]);

  async function sendRequest() {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      setSubmitted(await api('/requests', { method: 'POST', body: { listingId: id, suitabilityConfirmed, listingUpdatedAt: listing.updatedAt } }));
      requests.reload();
    } catch (error) {
      setFailure(error.message);
      if (error.status === 409) {
        setSuitabilityConfirmed(false);
        reloadListing();
      }
      requests.reload();
    }
    finally { setBusy(false); }
  }

  const owner = !!user && listing?.ownerId === user.id;
  const available = listing?.status === 'available' && Date.parse(listing.expiresAt) > now;
  let actions;
  if (owner) actions = <>
    {canOwn && <Link className="button" to="/listings/manage">Manage listing</Link>}
    <Link className={available ? 'button secondary' : 'button'} to="/incoming">View incoming requests</Link>
  </>;
  else if (request) actions = <>
    <Link className="button" to={'/requests?status=' + request.status + '#request-' + request.id}>{request.status === 'approved' ? 'View pickup details' : 'View request'}</Link>
    {request.status === 'approved' && <Link className="button secondary with-icon" to={'/chat/' + request.id}><Icon name="chat" size={16} /> Open chat</Link>}
  </>;
  else if (!available) actions = <Link className="button secondary" to="/browse">Find available food</Link>;
  else if (!user) actions = <Link className="button" to="/login" state={{ from: url }}>Sign in to request</Link>;
  else if (shelterDonation && (user.role !== 'ngo' || user.ngoType !== 'animal_shelter')) actions = <p className="muted">Only accounts registered as Animal Shelters can request this food.</p>;
  else if (!mayRequest) actions = <p className="muted">This account can browse food and review listings.</p>;
  else if (requests.error) actions = <p role="alert">Could not check your requests. <button className="secondary" onClick={requests.reload}>Retry</button></p>;
  else actions = <>
    {shelterDonation && <label className="check-label"><input type="checkbox" checked={suitabilityConfirmed}
      onChange={event => setSuitabilityConfirmed(event.target.checked)} /> I have assessed this food for my shelter’s animals.</label>}
    <button disabled={busy || !requests.data || (shelterDonation && !suitabilityConfirmed)} onClick={sendRequest}>{busy ? 'Sending request' : listing.type === 'sale' ? 'Request to buy' : 'Request food'}</button>
  </>;

  const fromMarketplace = browseFrom === '/marketplace' || browseFrom?.startsWith('/marketplace?');
  const fromBrowse = browseFrom === '/browse' || browseFrom?.startsWith('/browse?');
  const fromResults = fromMarketplace || fromBrowse;
  const back = <Link className="back-link with-icon" to={fromResults ? browseFrom : '/browse'} onClick={event => {
    if (!fromResults || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    navigate(-1);
  }}><Icon name="arrowLeft" size={16} /> {fromMarketplace ? 'Back to marketplace' : fromBrowse ? 'Back to results' : 'Explore food'}</Link>;
  if (!listing) {
    if (!error || (canOwn && !owned.error && !owned.data) || (mayRequest && !requests.error && !requests.data)) return <p role="status">Loading listing...</p>;
    return <section className="listing-page">{back}<div className="panel listing-unavailable"><h1>{request?.listingName || 'Listing unavailable'}</h1>
      <p>{error}</p>{request && <p className="listing-request-state">Request status: {request.status}</p>}
      <div className="actions">{actions}</div></div></section>;
  }
  const foodDetails = [
    ['Diet', listing.diet === 'unspecified' ? '' : listing.diet], ['Ingredients', !shelterDonation && listing.ingredients],
    ['Allergens', listing.allergens], ['Storage', listing.storage], ['Prepared at', listing.preparedAt && formatDate(listing.preparedAt)],
  ].filter(([, value]) => value);
  // Shelter facts sit beside the request button, just before the suitability acknowledgement.
  const shelterFacts = shelterDonation ? [['Ingredients', listing.ingredients], ['Food condition', listing.foodCondition], ['Intended animals', listing.intendedAnimals]].filter(([, value]) => value) : [];
  const pickupMap = <section className={'listing-location' + (largeMap ? ' large-map' : '')}>
    <div className="heading"><div><h2>Approximate pickup location</h2><p className="muted">{listing.area}</p></div>
      {publicPoint(listing) && <Link className="button secondary" replace state={location.state} to={largeMap ? url : url + '?view=map'}>
        <Icon name={largeMap ? 'arrowLeft' : 'map'} size={16} /> {largeMap ? 'Back to listing' : 'Open Larger Map'}
      </Link>}
    </div>
    <ListingMap listings={mapListings} single />
    <p className="muted">The exact address is shared privately after approval.</p>
  </section>;
  if (largeMap) return <section className="listing-page"><h1>{listing.name}</h1>{pickupMap}</section>;
  const similar = related.data?.listings.filter(item => item.id !== id && Date.parse(item.expiresAt) > now).slice(0, 3);
  const hasPhoto = listing.imageUrl && !listing.mediaHidden && failedPhoto !== listing.imageUrl;
  return <section className="listing-page">{back}
    <div className="listing-top">
      <div className="listing-photo-col">
        {hasPhoto ? <button type="button" className="photo-zoom" onClick={() => photoDialog.current?.showModal()} aria-label="Enlarge photograph">
          <ListingPhoto key={listing.imageUrl} listing={listing} className="listing-feature-photo" onError={() => setFailedPhoto(listing.imageUrl)} />
          <span className="photo-zoom-hint"><Icon name="search" size={14} /> Enlarge</span>
        </button> : <ListingPhoto listing={failedPhoto === listing.imageUrl ? { ...listing, imageUrl: null } : listing} className="listing-feature-photo" />}
      </div>
      <div className="listing-summary">
        <p className="listing-kind">{[listing.category, shelterDonation ? 'Animal shelter donation' : listing.type === 'sale' ? 'Surplus sale' : 'Donation'].join(' / ')}</p>
        <h1>{listing.name}</h1>
        {listing.ownerName && <p className="listing-publisher"><Icon name="user" size={16} /> {listing.type === 'sale' ? 'Sold by' : 'Donated by'} {listing.ownerName}{listing.donorKind && ' · ' + listing.donorKind}</p>}
        <p className="detail-offer"><strong className={listing.type === 'sale' ? '' : 'free'}>{listing.type === 'sale' ? money(listing.price) + ' total' : 'Free donation'}</strong>
          {listing.quantity != null && <span>Whole listing · {foodQuantity(listing.quantity, listing.unit)}</span>}</p>
        <Expiry date={listing.expiresAt} now={now} />
        {listing.area && <p className="listing-area"><Icon name="location" size={16} /> {listing.area}</p>}
        {listing.pickupWindow && <p className="listing-area"><Icon name="clock" size={16} /> Pickup window: {listing.pickupWindow}</p>}
        {!available && <p className="muted">This listing is no longer available to request.</p>}
        {request && <p className="listing-request-state" role="status">Request status: {request.status} <span className="record-reference">Request #{request.id}</span></p>}
        {shelterFacts.length > 0 && <dl className="shelter-facts">{shelterFacts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        {shelterDonation && <p className="notice">The shelter must assess the ingredients and condition before requesting. The intended animal information comes from the donor.</p>}
        {failure && <p className="notice error" role="alert">{failure}</p>}
        <div className="actions listing-cta">{actions}{available && !owner && <SaveButton id={id} name={listing.name} />}</div>
      </div>
    </div>
    {hasPhoto && <dialog className="photo-dialog" ref={photoDialog} aria-label="Listing photograph" onClick={event => {
      if (event.target === event.currentTarget) photoDialog.current.close();
    }}>
      <img src={listing.imageUrl} alt={listing.name} loading="lazy" />
      <form method="dialog"><button className="secondary">Close photo</button></form>
    </dialog>}
    <div className="listing-body">
      {listing.description && <section><h2>About this listing</h2><p>{listing.description}</p></section>}
      {foodDetails.length > 0 && <section><h2>Food information</h2><dl>{foodDetails.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
      {pickupMap}
      <section><h2>Food safety and listing actions</h2>
        <p><Link to="/help#safety">Food safety guidance</Link></p>
        <div className="actions">
        {listing.status !== 'withdrawn' && (user ? !owner && <ReportListing id={id} /> : <Link to="/login" state={{ from: url }}>Sign in to report</Link>)}
        {available && <button type="button" className="secondary" onClick={async () => {
          const link = window.location.origin + url;
          try { await navigator.clipboard.writeText(link); setShare('copied'); }
          catch { setShare(link); }
        }}>Copy public link</button>}
        </div>
        {share === 'copied' && <p role="status">Listing link copied.</p>}
        {share.startsWith('http') && <label>Public link<input readOnly value={share} onFocus={event => event.target.select()} /></label>}
        <p className="record-reference listing-id">Listing ID: {id}</p>
      </section>
    </div>
    {similar?.length > 0 && <section className="similar-listings"><h2>Similar listings</h2><div className="cards">
      {similar.map(item => <ListingCard key={item.id} listing={item} now={now} />)}
    </div></section>}
  </section>;
}

function ReportListing({ id }) {
  const dialog = useRef(null);
  const button = useRef(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  async function report(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api('/account/reports', { method: 'POST', body: { ...body, listingId: id } });
      setResult('Report #' + result.id + ' submitted for review.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button ref={button} type="button" className="secondary with-icon" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
      <Icon name="flag" size={16} /> Report listing
    </button>
    <dialog ref={dialog} className="report-dialog" aria-labelledby="report-title" onClose={() => button.current.focus()}
      onClick={event => { if (event.target === event.currentTarget && !busy) dialog.current.close(); }}
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <div><h2 id="report-title">Report listing</h2>
    {result ? <><p role="status">{result}</p><button type="button" onClick={() => dialog.current.close()}>Done</button></> : <form className="fields" onSubmit={report}>
      <label>Reason<select name="reason" required defaultValue=""><option value="">Choose a reason</option>
        <option value="misleading">Misleading information</option><option value="inappropriate">Inappropriate content</option>
        <option value="unsafe food">Suspected unsafe food</option><option value="incorrect category">Incorrect category</option><option value="other">Other concern</option>
      </select></label>
      <label>Additional details <small>(optional)</small><textarea name="notes" rows="2" maxLength="350" /></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="actions"><button type="button" className="secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
        <button disabled={busy}>{busy ? 'Submitting…' : 'Submit report'}</button></div>
    </form>}
    </div></dialog>
  </>;
}

function Camera({ preview, setPhoto, existing, locating }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [facing, setFacing] = useState('environment');
  const [error, setError] = useState('');
  const video = useRef(null);
  useEffect(() => {
    if (!open) return;
    let closed = false;
    let stream;
    const element = video.current;
    async function start() {
      try {
        if (!window.isSecureContext) throw new Error('Open Grably on localhost or HTTPS to use the camera.');
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support live camera access.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } } });
        if (closed) stream.getTracks().forEach(track => track.stop());
        else element.srcObject = stream;
      } catch (failure) {
        if (closed) return;
        const messages = {
          NotAllowedError: 'Camera permission was denied. Allow camera access in your browser and try again.',
          NotFoundError: 'No camera was found. Connect a camera or use a device with one.',
          NotReadableError: 'The camera is busy. Close other apps using it and try again.',
        };
        setError(messages[failure.name] || failure.message || 'Could not open the camera.');
      }
    }
    start();
    return () => {
      closed = true;
      if (stream) stream.getTracks().forEach(track => track.stop());
      element.srcObject = null;
    };
  }, [open, facing]);

  function takePhoto() {
    const element = video.current;
    if (!element.videoWidth || !element.videoHeight) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(element.videoWidth, element.videoHeight));
    canvas.width = Math.round(element.videoWidth * scale);
    canvas.height = Math.round(element.videoHeight * scale);
    canvas.getContext('2d').drawImage(element, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (video.current !== element) return;
      if (!blob) return setError('Could not capture a photo. Try again.');
      setPhoto(blob);
      setOpen(false);
    }, 'image/jpeg', 0.85);
  }

  return <div className="camera editor-camera">
    <h3>Food photo</h3>
    {error && <p className="notice error" role="alert">{error}</p>}
    {open ? <>
      <video ref={video} onLoadedData={() => setReady(true)} muted autoPlay playsInline hidden={!!error} aria-label="Live camera preview" />
      {!ready && !error && <p role="status">Waiting for camera access…</p>}
      <div className="actions">
        <button type="button" onClick={takePhoto} disabled={!ready || !!error}>Capture Photo</button>
        <button type="button" className="secondary" onClick={() => {
          setReady(false); setError(''); setFacing(value => value === 'environment' ? 'user' : 'environment');
        }}>Switch camera</button>
        <button type="button" className="secondary" onClick={() => { setOpen(false); setError(''); }}>Close camera</button>
      </div>
    </> : <>
      {preview || existing ? <img src={preview || existing} alt={preview ? 'Captured food preview' : 'Current listing photo'} /> :
        <p className="muted">Use the in-app camera to show the food. Keep private information out of the photograph.</p>}
      <button type="button" className="secondary with-icon" disabled={locating} onClick={() => { setError(''); setReady(false); setOpen(true); }}>
        <Icon name="camera" />{preview ? 'Retake Photo' : existing ? 'Replace photo with camera' : 'Open Camera'}
      </button>
    </>}
  </div>;
}

const listingSteps = ['Food details', 'Photo & availability', 'Pickup', 'Review & publish'];

function ListingEditor({ listing, initialPickup, eventId, initialType = 'donation' }) {
  const [step, setStep] = useState(0);
  const type = listing?.type || initialType;
  const [audience, setAudience] = useState(listing?.audience || 'people');
  const shelterDonation = audience === 'animal_shelters';
  const [category, setCategory] = useState(listing?.category || CATEGORIES[0].value);
  const [unit, setUnit] = useState(listing?.unit || 'servings');
  const legacyCount = listing?.unit === unit && !Number.isInteger(listing.quantity);
  const wholeQuantity = countUnits.includes(unit) && !legacyCount;
  const [area, setArea] = useState(listing?.area || (demoMode ? 'Chandigarh' : ''));
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [capturePoint, setCapturePoint] = useState(null);
  const [pickupPoint, setPickupPoint] = useState(initialPickup || null);
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const heading = useRef(null);
  const navigate = useNavigate();
  const title = listing ? 'Edit listing' : eventId ? 'Donate event leftovers' : type === 'sale' ? 'Sell Food' : 'Donate Food';
  const point = demoMode ? demoAreaLocations[area] : pickupPoint
    ? [Math.round(pickupPoint.lng * 50) / 50, Math.round(pickupPoint.lat * 50) / 50] : listing?.location?.coordinates;
  const mapItem = useMemo(() => [{ area, location: { coordinates: point } }], [area, point?.[0], point?.[1]]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function replaceCapture(capture) {
    setPhoto(capture);
    setCapturePoint(null);
    if (!demoMode) locateCapture();
  }

  function move(next) {
    setError('');
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  function validate(form, values) {
    const fields = form.querySelectorAll('[data-step="' + step + '"] input, [data-step="' + step + '"] select, [data-step="' + step + '"] textarea');
    for (const field of fields) {
      if (!field.reportValidity()) return false;
      if (field.required && !field.value.trim()) {
        field.focus();
        setError('Complete the required fields before continuing.');
        return false;
      }
    }
    if ((step === 0 || step === 3) && countUnits.includes(unit)) {
      const quantity = Number(values.get('quantity'));
      if (!Number.isInteger(quantity) && !(legacyCount && quantity === listing.quantity)) {
        setError('Enter a whole number for ' + unit + '.');
        return false;
      }
    }
    if (step === 1 && !listing && !photo) {
      setError('Capture a food photo before continuing.');
      return false;
    }
    if ((step === 1 || step === 3) && !(Date.parse(values.get('expiresAt')) > Date.now())) {
      setError('Choose an expiry date and time in the future.');
      return false;
    }
    if (step === 1 && Date.parse(values.get('preparedAt')) > Date.now()) {
      setError('Preparation time cannot be in the future.');
      return false;
    }
    if ((step === 1 || step === 3) && !demoMode && photo && !capturePoint) {
      setError('Record your capture location before continuing.');
      return false;
    }
    if ((step === 2 || step === 3) && !demoMode && !listing && !pickupPoint) {
      setError('Choose the private pickup point on the map.');
      return false;
    }
    return true;
  }

  async function locateCapture() {
    if (locating) return;
    setError('');
    setLocating(true);
    try { setCapturePoint(await position()); }
    catch (failure) { setError(failure.message); }
    finally { setLocating(false); }
  }

  async function save(event) {
    event.preventDefault();
    if (busy || locating) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    setError('');
    if (!validate(element, form)) return;
    if (step < 3) {
      if (step === 2) {
        form.delete('pickupAddress');
        setReview(Object.fromEntries(form));
      }
      move(step + 1);
      return;
    }
    if (!listing && !photo) return setError('Capture a food photo before publishing.');
    form.set('expiresAt', new Date(form.get('expiresAt')).toISOString());
    if (eventId) form.set('eventId', eventId);
    setBusy(true);
    try {
      if (form.get('preparedAt')) form.set('preparedAt', new Date(form.get('preparedAt')).toISOString());
      if (photo) {
        if (!demoMode) {
          form.set('lat', capturePoint.lat);
          form.set('lng', capturePoint.lng);
        }
        form.set('photo', photo, 'capture.jpg');
      }
      if (!demoMode && pickupPoint) {
        form.set('pickupLat', pickupPoint.lat);
        form.set('pickupLng', pickupPoint.lng);
      }
      await api('/listings' + (listing ? '/' + listing.id : ''), { method: listing ? 'PATCH' : 'POST', body: form });
      navigate('/listings/manage', { state: { message: listing ? 'Listing updated.' : 'Listing published.' } });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="guided-editor">
    <Link className="back-link with-icon" to={eventId ? '/events/mine' : '/listings/manage'}><Icon name="arrowLeft" size={16} />
      {eventId ? 'My Events' : 'My Listings'}
    </Link>
    <h1>{title}</h1>
    {!listing && !eventId && type === 'donation' && step === 0 && <div className="segmented" role="group" aria-label="Donation audience">
      <button type="button" className="secondary" aria-pressed={!shelterDonation} onClick={() => setAudience('people')}>Donate to People</button>
      <button type="button" className="secondary" aria-pressed={shelterDonation} onClick={() => setAudience('animal_shelters')}>Donate to Animal Shelters</button>
    </div>}
    {shelterDonation && <p className="muted">Animal shelter donation · free and visible in shelter discovery</p>}
    <ol className="editor-progress" aria-label="Listing progress">
      {listingSteps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined}
        className={index < step ? 'complete' : ''}><span>{index + 1}</span><span>{label}</span></li>)}
    </ol>
    <form className="fields" noValidate onSubmit={save}>
      <input type="hidden" name="audience" value={audience} />
      <h2 ref={heading} tabIndex={-1}>{listingSteps[step]}</h2>
      <div className="fields editor-step" data-step="0" hidden={step !== 0}>
        <div className="fields two">
          <label><span>Food name <small className="req">Required</small></span><input name="name" maxLength="100" placeholder="E.g. Wholewheat bread" defaultValue={listing?.name} required /></label>
          <label>Category<select name="category" value={category} onChange={event => setCategory(event.target.value)}>{CATEGORIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        </div>
        <p className="muted">Descriptions, pickup areas and photographs are public. Keep addresses and personal information out of them.</p>
        <div className="fields">
          <input type="hidden" name="type" value={type} />
          <label hidden={type !== 'sale'}><span>Total price (INR) <small className="req">Required</small></span><input name="price" type="number" min="0.01" max="100000" step="0.01"
            defaultValue={listing?.price} required={type === 'sale'} disabled={type !== 'sale'} /></label>
          <div className="qty-row">
            <label><span>Quantity <small className="req">Required</small></span><input name="quantity" type="number" min={wholeQuantity ? '1' : '0.01'} max="100000" step={wholeQuantity ? '1' : '0.01'} defaultValue={listing?.quantity} required /></label>
            <label>Unit<select name="unit" value={unit} onChange={event => setUnit(event.target.value)}>{UNITS.map(unit => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></label>
          </div>
        </div>
        {shelterDonation && <div className="fields">
          <label>Ingredients or product label<textarea name="ingredients" maxLength="400" defaultValue={listing?.ingredients} required /></label>
          <label>Food condition<textarea name="foodCondition" maxLength="400" defaultValue={listing?.foodCondition} required /></label>
          <label>Intended animals<input name="intendedAnimals" maxLength="150" defaultValue={listing?.intendedAnimals} required /></label>
          <label className="check-label"><input type="checkbox" name="shelterFoodConfirmed" value="yes" required />
            I confirm this food is unexpired and shows no signs of spoilage.</label>
        </div>}
        <details className="optional-group" open={!!(listing?.description || listing?.allergens || listing?.ingredients || (listing?.diet && listing.diet !== 'unspecified')) || undefined}>
          <summary>Optional details <small className="muted">description, diet, allergens</small></summary>
          <div className="fields">
            <label><span>Description <small className="muted">Optional</small></span><textarea name="description" rows="3" maxLength="1000" placeholder="Anything people should know about the food" defaultValue={listing?.description} /></label>
            <div className="fields two">
              <label><span>Diet <small className="muted">Optional</small></span><select name="diet" defaultValue={listing?.diet || 'unspecified'}>
                <option value="unspecified">Unspecified</option><option value="vegetarian">Vegetarian</option>
                <option value="vegan">Vegan</option><option value="non-vegetarian">Non-vegetarian</option>
              </select></label>
              <label><span>Known allergens <small className="muted">Optional</small></span><input name="allergens" maxLength="250" defaultValue={listing?.allergens} /></label>
            </div>
            {!shelterDonation && <label><span>Ingredients <small className="muted">Optional</small></span><textarea name="ingredients" rows="2" maxLength="400" defaultValue={listing?.ingredients} /></label>}
          </div>
        </details>
      </div>
      <div className="fields editor-step" data-step="1" hidden={step !== 1}>
        {step === 1 && <Camera preview={photoUrl} setPhoto={replaceCapture} existing={listing?.imageUrl} locating={locating} />}
        {step === 1 && !demoMode && photo && <div role="status">
          {locating && 'Recording where the photo was captured…'}
          {capturePoint && 'Capture location recorded. Choose the pickup point in the next step.'}
          {!locating && !capturePoint && <button type="button" className="secondary" onClick={locateCapture}>Retry capture location</button>}
        </div>}
        <div className="fields two">
          <label><span>Expires at <small className="req">Required</small></span><input name="expiresAt" type="datetime-local" defaultValue={localDate(listing?.expiresAt)} required /></label>
          <label hidden={category !== 'Cooked food'}>Prepared at <small className="muted">Optional</small>
            <input name="preparedAt" type="datetime-local" defaultValue={localDate(listing?.preparedAt)} disabled={category !== 'Cooked food'} />
          </label>
        </div>
        <label><span>Storage instructions <small className="muted">Optional</small></span><input name="storage" maxLength="250" defaultValue={listing?.storage} /></label>
        <Link to="/help#safety" target="_blank" rel="noreferrer">Food safety guidance</Link>
      </div>
      <div className="fields editor-step" data-step="2" hidden={step !== 2}>
        {demoMode ? <label>Public pickup area<select name="area" value={area} onChange={event => setArea(event.target.value)}>
          {Object.keys(demoAreaLocations).map(value => <option key={value}>{value}</option>)}
        </select></label> : <>
          <label>Public pickup area<input name="area" maxLength="100" placeholder="Neighbourhood or town" value={area} onChange={event => setArea(event.target.value)} required /></label>
          {step === 2 && <div className="fields">
            <p className="muted">Tap the exact pickup point, or focus the map, pan with the arrow keys and press Enter to select its centre. Other users see only the approximate area until approval.</p>
            {capturePoint && <button type="button" className="secondary" onClick={() => setPickupPoint(capturePoint)}>Use capture location for pickup</button>}
            <PrivatePickupMap point={pickupPoint} center={publicPoint({ location: { coordinates: point } }) ||
              (capturePoint && [capturePoint.lat, capturePoint.lng])} onSelect={setPickupPoint} />
            <p role="status">{pickupPoint ? 'Private pickup point selected.' : 'No exact pickup point selected.'}</p>
          </div>}
        </>}
        {step === 2 && <div><p className="muted">Public map preview · approximate location</p><ListingMap listings={mapItem} single /></div>}
        {demoMode ? <p className="muted">Demo pickups use a fictional address shown only in the approved request.</p> :
          <label><span>Confirm private pickup address <small className="req">Required</small></span><input name="pickupAddress" maxLength="250" defaultValue={listing?.pickupAddress}
            placeholder="Building, street and collection instructions" required /><small className="muted">Shared with the approved receiver only.</small></label>}
        <label><span>Preferred pickup window <small className="muted">Optional</small></span><input name="pickupWindow" maxLength="120" placeholder="E.g. 5–7 pm today" defaultValue={listing?.pickupWindow} /></label>
      </div>
      {step === 3 && review && <article className="editor-review" aria-label="Listing preview">
        {(photoUrl || listing?.imageUrl) && <img src={photoUrl || listing.imageUrl} alt={review.name} />}
        <div><p className="listing-kind">{review.category}</p><h3>{review.name}</h3>
          <p className="product-price">{review.type === 'sale' ? money(review.price) : 'Free donation'}</p>
          <p>{review.description}</p>
          <dl><div><dt>Quantity</dt><dd>{foodQuantity(review.quantity, review.unit)}</dd></div>
            <div><dt>Expires</dt><dd>{formatDate(review.expiresAt)}</dd></div>
            <div><dt>Public pickup area</dt><dd>{review.area}</dd></div>
            {review.pickupWindow && <div><dt>Pickup window</dt><dd>{review.pickupWindow}</dd></div>}</dl>
        </div>
        <div className="review-map"><ListingMap listings={mapItem} single /></div>
      </article>}
      {error && <p className="notice error" role="alert">{error}{error.startsWith('Reject pending requests') && <> <Link to="/incoming?status=pending">Open Incoming Requests</Link></>}</p>}
      <div className="actions editor-actions">
        {step > 0 && <button type="button" className="secondary" disabled={busy || locating} onClick={() => move(step - 1)}>Back</button>}
        <button disabled={busy || locating}>{busy ? 'Saving…' : step < 3 ? 'Continue' : listing ? 'Save listing' : 'Publish listing'}</button>
      </div>
    </form>
  </section>;
}

export function CreateListing() {
  const [params] = useSearchParams();
  const eventId = params.get('event') || '';
  const type = !eventId && params.get('type') === 'sale' ? 'sale' : 'donation';
  return <ListingEditor key={eventId + type} eventId={eventId} initialType={type} />;
}

export function EditListing() {
  const { id } = useParams();
  const { data, error } = useResource('/listings/mine');
  const pickup = useResource(!demoMode && data?.some(item => item.id === id) ? '/requests/pickup/' + id : null);
  if (!data) return <p role={error ? 'alert' : 'status'}>{error || 'Loading listing…'}</p>;
  const listing = data.find(item => item.id === id && item.status === 'available' && Date.parse(item.expiresAt) > Date.now());
  if (!listing) return <p role="alert">This listing cannot be edited.</p>;
  if (!demoMode && !pickup.data) return <p role={pickup.error ? 'alert' : 'status'}>{pickup.error || 'Loading pickup details…'}</p>;
  return <ListingEditor key={id} listing={listing} initialPickup={pickup.data?.pickupPoint} />;
}

export function ManageListings() {
  const { data, error, reload } = useResource('/listings/mine');
  const incoming = useResource('/requests/incoming');
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(location.state?.message || '');
  const now = useClock();
  const selected = params.get('status') || '';
  const listings = data?.map(item => {
    if (['available', 'reserved'].includes(item.status) && Date.parse(item.expiresAt) <= now) {
      return { ...item, status: 'expired' };
    }
    return item;
  }).filter(item => !selected || item.status === selected);

  async function withdraw(id) {
    if (busy) return;
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      await api('/listings/' + id, { method: 'DELETE' });
      setMessage('Listing withdrawn.');
      reload();
    } catch (error) {
      setFailure(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="heading"><h1>My listings</h1><Link className="button" to="/listings/new">Create listing</Link></div>
    <label className="status-filter">Status<select value={selected} onChange={event => setParams(event.target.value ? { status: event.target.value } : {})}>
      <option value="">All listings</option><option value="available">Available</option><option value="reserved">Reserved</option>
      <option value="collected">Collected</option><option value="expired">Expired</option><option value="withdrawn">Withdrawn</option>
    </select></label>
    {(error || failure) && <p className="notice error" role="alert">{error || failure}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!data && !error && <p role="status">Loading listings…</p>}
    {listings?.length === 0 && <div className="panel">{selected ? <p>No listings match this status. <Link to="/listings/manage">View all listings</Link></p> : <>
      <p>You haven’t posted any food yet.</p><div className="actions">
        <Link className="button" to="/listings/new?type=sale">Sell food</Link>
        <Link className="button secondary" to="/listings/new?type=donation">Donate food</Link>
      </div></>}</div>}
    {listings?.map(item => <article className="panel record managed-listing" key={item.id}>
      <div className="managed-identity"><ListingPhoto key={item.imageUrl} listing={item} lazy />
        <div><h2>{item.name}</h2><small className="record-reference">Listing {item.id}</small>
          <p className="muted">{item.type === 'sale' ? money(item.price) : 'Free donation'} · {foodQuantity(item.quantity, item.unit)}
            {item.area && ' · ' + item.area}</p><small className="muted">Expires {formatDate(item.expiresAt)}</small>
          {incoming.data && <p className="muted">{incoming.data.filter(request => request.listingId === item.id && request.status === 'pending').length} pending</p>}
        </div>
      </div>
      <div className="actions">
        <span className="badge listing-status">{item.status}</span>
        {item.status !== 'withdrawn' && <Link className="button secondary" to={'/listings/' + item.id}>View listing</Link>}
        {item.status === 'available' && <Link className="button secondary" to={'/listings/' + item.id + '/edit'}>Edit</Link>}
        {item.status === 'available' && <ConfirmButton destructive disabled={busy} prompt="Withdraw this listing?" onConfirm={() => withdraw(item.id)}>Withdraw</ConfirmButton>}
      </div>
    </article>)}
  </>;
}
