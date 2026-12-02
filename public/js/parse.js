// Turns the sheet's rows into transaction objects. Column names are matched by header text.
import { CONFIG } from './config.js';

const str = v => (v == null ? '' : String(v)).trim();

function toDate(v) {
  if (typeof v === 'number') { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  const s = str(v); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return new Date(+m[1], m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/))) {
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    return a > 12 ? new Date(y, b - 1, a) : new Date(y, a - 1, b);
  }
  const d = new Date(s); return isNaN(d) ? null : d;
}

function toAmount(v) {
  if (typeof v === 'number') return v;
  const s = str(v); if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s);
  const n = parseFloat(s.replace(/[^0-9.]/g, '')); return isNaN(n) ? null : (neg ? -n : n);
}

export function parse(values) {
  if (!values || values.length < 2) throw new Error('The sheet tab has no data rows yet.');
  const H = values[0].map(str), N = H.map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
  const find = f => N.findIndex(f);
  const ix = {
    date: find(n => n.startsWith('date')),
    amt: find(n => n.startsWith('amount') || n === 'debit' || n === 'cost'),
    cat: find(n => n === 'category' || n === 'cat'),
    sub: find(n => n.startsWith('sub')),
    desc: find(n => /^(description|merchant|payee|details|memo|name|note)/.test(n)),
    type: find(n => n === 'type')
  };
  const names = { date: 'Date', amt: 'Amount', cat: 'Category' };
  const miss = ['date', 'amt', 'cat'].filter(k => ix[k] < 0).map(k => names[k]);
  if (miss.length) throw new Error('Missing header(s) in row 1: ' + miss.join(', '));
  const used = new Set(Object.values(ix).filter(i => i >= 0));
  const ex = H.map((h, i) => ({ h, i })).filter(o => o.h && !used.has(o.i));
  const rows = [];
  for (const r of values.slice(1)) {
    const d = toDate(r[ix.date]), a = toAmount(r[ix.amt]); if (!d || a === null) continue;
    if (ix.type >= 0 && CONFIG.excludeTypes.test(str(r[ix.type]))) continue;
    const x = {}; ex.forEach(o => x[o.h] = str(r[o.i]));
    rows.push({
      d, ym: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'),
      desc: ix.desc >= 0 ? str(r[ix.desc]) : '', amt: a,
      cat: str(r[ix.cat]) || 'Uncategorized',
      sub: (ix.sub >= 0 && str(r[ix.sub])) || '(no sub-category)', x
    });
  }
  if (rows.reduce((s, r) => s + r.amt, 0) < 0) rows.forEach(r => r.amt = -r.amt); // bank exports with negative spending
  return { rows, extras: ex.map(o => o.h) };
}

// Fake data for previewing the layout: open the site with /?sample
export function sampleValues() {
  const C = { Housing: { Rent: 1450, Utilities: 130 }, Food: { Groceries: 520, 'Eating out': 210 }, Transport: { Fuel: 160, Transit: 60 }, Health: { Pharmacy: 45 }, Family: { Activities: 140, School: 90 }, Fun: { Streaming: 35, Outings: 120 } };
  const out = [['Date', 'Description', 'Amount', 'Category', 'Subcategory', 'Account', 'Paid by']]; let k = 0; const now = new Date();
  for (let m = 7; m >= 0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    for (const [c, subs] of Object.entries(C)) for (const [s, v] of Object.entries(subs)) {
      const n = (s === 'Rent' || s === 'Streaming') ? 1 : 3;
      for (let i = 0; i < n; i++) { k++;
        out.push([d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(1 + (k * 7) % 27).padStart(2, '0'),
          s + ' purchase', +((v / n) * (0.8 + ((k * 37) % 40) / 100)).toFixed(2), c, s, k % 2 ? 'Visa' : 'Chequing', k % 3 ? 'Kewal' : 'Joint']);
      }
    }
  }
  return out;
}
