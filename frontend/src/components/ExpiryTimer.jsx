import { Icon } from '../Icons';

// Text for the live countdown. `now` comes from the existing useClock() hook.
export function expiryLabel(expiresAt, now) {
  const ms = Date.parse(expiresAt) - now;
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return 'Expired';
  const minutes = Math.ceil(ms / 60000);
  if (minutes >= 1440) return 'Expires in ' + Math.floor(minutes / 1440) + 'd ' + Math.floor(minutes % 1440 / 60) + 'h';
  if (minutes >= 60) return 'Expires in ' + Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm';
  return 'Expires in ' + minutes + 'm';
}

export function Expiry({ date, now, badge = false }) {
  const label = expiryLabel(date, now);
  const urgent = Date.parse(date) - now <= 3600000;
  return label && <p className={(badge ? 'expiry-badge' : 'product-expiry') + (urgent ? ' expiry-soon' : '')}>
    <Icon name="clock" size={14} />{label}
  </p>;
}
