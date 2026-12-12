import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { position } from '../api';
import { Icon } from '../Icons';

// Hero search: sends food name to the real server-side search (/browse?q=).
// "Near me" reuses the existing position() helper and the existing nearby=1 filter.
export function SearchBar({ setNearby }) {
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const navigate = useNavigate();
  const go = (extra = {}) => navigate('/browse?' + new URLSearchParams({ ...(value.trim() && { q: value.trim() }), ...extra }));
  async function nearMe() {
    setMessage('');
    try { const here = await position(); setNearby?.(here); go({ nearby: '1' }); }
    catch (error) { setMessage(error.message); }
  }
  return <form className="hero-search" role="search" onSubmit={event => { event.preventDefault(); go(); }}>
    <label className="hero-search-field"><Icon name="search" size={20} /><span className="sr-only">Search food</span>
      <input type="text" maxLength="80" placeholder="Search bread, rice, vegetables…" value={value} onChange={event => setValue(event.target.value)} /></label>
    <button type="button" className="secondary hero-near" onClick={nearMe}><Icon name="location" size={18} /> Near me</button>
    <button type="submit">Find food</button>
    {message && <p className="hero-search-note" role="alert">{message}</p>}
  </form>;
}
