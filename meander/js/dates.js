// Calendar dates are plain "YYYY-MM-DD" strings, so a trip never shifts when the phone changes time zone.

export const pad = (n) => String(n).padStart(2, '0');
export const toISO = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** Today's date on this device. */
export function today() {
  const n = new Date();
  return toISO(n.getFullYear(), n.getMonth() + 1, n.getDate());
}

const utc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export function addDays(iso, n) {
  const t = new Date(utc(iso) + n * 864e5);
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = (iso) => new Date(utc(iso)).getUTCDay();
export const monthOf = (iso) => +iso.slice(5, 7);

/** Format a calendar date with Intl options, always in English to match the guides. */
export function fmtDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(utc(iso)));
}

export function fmtRange(start, days) {
  if (!start) return `${days} ${days === 1 ? 'day' : 'days'}`;
  const end = addDays(start, days - 1);
  if (days === 1) return fmtDate(start, { day: 'numeric', month: 'short', year: 'numeric' });
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const a = fmtDate(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' });
  return `${a} to ${fmtDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** 545 becomes "9:05". Times past midnight wrap round. */
export function clockText(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}

export function parseClock(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s || '');
  return m ? +m[1] * 60 + +m[2] : null;
}

/** 135 becomes "2 h 15 min". */
export function durText(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** A season stored as [month and day, month and day] in words: [1201, 415] becomes "1 Dec to 15 Apr". */
export const seasonText = (s) => s.map((n) => fmtDate(toISO(2026, Math.floor(n / 100), n % 100), { day: 'numeric', month: 'short' })).join(' to ');

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
