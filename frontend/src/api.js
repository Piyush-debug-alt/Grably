import { useCallback, useEffect, useState } from 'react';
import { demoApi } from './demo';
import { CATEGORIES, UNITS } from './constants/listingOptions';

// Demo data is available only when explicitly enabled on the Vite dev server.
export const demoMode = import.meta.env.DEV && import.meta.env.VITE_GRABLY_MODE === 'demo';

export const categories = CATEGORIES.map(item => item.value);
export const units = UNITS.map(item => item.value);
export const roleNames = { donor: 'Donor / Seller', receiver: 'Receiver / Buyer', ngo: 'NGO', organiser: 'Event organiser', admin: 'Administrator' };
export const owners = ['donor', 'receiver', 'organiser'];
export const receivers = ['donor', 'receiver', 'ngo', 'organiser'];

let apiSession = 0;

export function startApiSession() {
  apiSession += 1;
  return apiSession;
}

export async function api(path, options = {}) {
  return demoMode ? demoApi(path, options) : connectedApi(path, options);
}

async function connectedApi(path, options) {
  const session = apiSession;
  const init = { method: options.method || 'GET', signal: options.signal, credentials: 'same-origin' };
  if (options.body instanceof FormData) init.body = options.body;
  else if (options.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch('/api' + path, init).catch(error => {
    if (error.name === 'AbortError') throw error;
    throw new Error('The Grably server could not be reached.');
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401 && !path.startsWith('/auth/') && session === apiSession && !options.signal?.aborted) {
      window.dispatchEvent(new Event('grably-session-expired'));
    }
    const error = new Error(data?.message || 'Cannot connect to the Grably backend. Check that the Express server is running.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function localDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function formatDate(value) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function money(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2, maximumFractionDigits: 2 }).format(value);
}

export function foodQuantity(value, unit) {
  const singular = { items: 'item', servings: 'serving', pieces: 'piece', packets: 'packet' };
  return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' ' + (Number(value) === 1 ? singular[unit] || unit : unit);
}

export function position() {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) return reject(new Error('Open Grably on localhost or HTTPS to use your location.'));
    if (!navigator.geolocation) return reject(new Error('Location is unavailable in this browser.'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      error => {
        if (error.code === 1) return reject(new Error('Allow location access and try again.'));
        if (error.code === 3) return reject(new Error('Finding your location took too long. Try again.'));
        reject(new Error('Your location is unavailable. Try again when your device can find it.'));
      },
      { timeout: 12000, maximumAge: 30000 }
    );
  });
}
export function useResource(path, accountId) {
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(value => value + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) setResult({ path, accountId, data, error: '' });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ path, accountId, data: null, error: error.message });
      });
    return () => controller.abort();
  }, [path, accountId, version]);
  useEffect(() => {
    if (!demoMode || !path) return;
    window.addEventListener('grably-demo-update', reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener('grably-demo-update', reload);
      window.removeEventListener('storage', reload);
    };
  }, [path, reload]);
  const current = result && result.path === path && result.accountId === accountId;
  return {
    data: current ? result.data : null,
    error: current ? result.error : '',
    reload,
  };
}

export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

