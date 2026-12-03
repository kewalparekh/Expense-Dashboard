// All the numbers: averages, forecasts, recurring items. No drawing here.
import { CONFIG } from './config.js';

export const ymOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
export const addM = (ym, n) => ymOf(new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1));
export const range = (a, b) => { const o = []; for (let m = a; m <= b; m = addM(m, 1)) o.push(m); return o; };
export const lastFull = () => addM(ymOf(new Date()), -1);          // last complete month
export const sumBy = (rows, fn) => { const m = {}; rows.forEach(r => { const k = fn(r); m[k] = (m[k] || 0) + r.amt; }); return m; };
export const monthly = (rows, type) => sumBy(rows.filter(r => r.type === type), r => r.ym);
export const series = (map, months) => months.map(m => map[m] || 0);
export const roll = (v, k = 3) => v.map((_, i) => { const s = v.slice(Math.max(0, i - k + 1), i + 1); return s.reduce((a, b) => a + b, 0) / s.length; });

// average over the last n complete months (fewer if the data starts later)
export function avg(map, n) {
  const end = lastFull(), first = Object.keys(map).sort()[0]; if (!first) return 0;
  const ms = range(addM(end, -(n - 1)), end).filter(m => m >= first);
  return ms.length ? ms.reduce((s, m) => s + (map[m] || 0), 0) / ms.length : 0;
}

const FM = { monthly: 1, quarterly: 3, yearly: 12 };
// latest charge of each recurring item that is still current
export function recurring(rows) {
  const g = {}, now = new Date(), out = [];
  rows.filter(r => r.type === 'expense' && r.rec).forEach(r => { const k = r.rec + '|' + (r.desc || r.cat + '/' + r.sub).toLowerCase(); if (!g[k] || r.d > g[k].d) g[k] = r; });
  Object.values(g).forEach(r => {
    if ((now - r.d) / 864e5 > CONFIG.activeDays[r.freq]) return;
    const fm = FM[r.freq];
    out.push({ name: r.desc || r.sub || r.cat, cat: r.cat, amt: r.amt, freq: r.freq, rec: r.rec, perMonth: r.amt / fm, last: r.d, next: new Date(r.d.getFullYear(), r.d.getMonth() + fm, r.d.getDate()) });
  });
  return out.sort((a, b) => a.next - b.next);
}

// same day of the month n months after d, clamped to the month's last day (Jan 31 + 1 month = Feb 28)
const addMonthsKeepDay = (d, n) => { const y = d.getFullYear(), m = d.getMonth() + n; return new Date(y, m, Math.min(d.getDate(), new Date(y, m + 1, 0).getDate())); };
// every charge of the recurring items that falls between from and to (inclusive), soonest first
export function upcoming(items, from, to) {
  const out = [];
  items.forEach(x => {
    for (let k = 1; ; k++) {
      const d = addMonthsKeepDay(x.last, FM[x.freq] * k);
      if (d > to) break;
      if (d >= from) out.push({ ...x, date: d });
    }
  });
  return out.sort((a, b) => a.date - b.date);
}

// next month: income = 3-month average; expenses = recurring items + 3-month average of everything else
export function forecast(rows, inc) {
  const end = lastFull(), ms = range(addM(end, -2), end);
  const income = ms.reduce((s, m) => s + (inc[m] || 0), 0) / ms.length;
  const other = rows.filter(r => r.type === 'expense' && !r.rec && ms.includes(r.ym)).reduce((s, r) => s + r.amt, 0) / ms.length;
  return { income, expense: recurring(rows).reduce((s, x) => s + x.perMonth, 0) + other };
}
