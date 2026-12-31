// Turns the sheet's rows into transaction objects. Columns are matched by header text, in any order.
import { CONFIG } from './config.js';

const str = v => (v == null ? '' : String(v)).trim();
const FREQ = s => { s = str(s).toLowerCase(); return /year|annual/.test(s) ? 'yearly' : /quarter/.test(s) ? 'quarterly' : 'monthly'; };
const REC = s => { s = str(s).toLowerCase(); return /^sub/.test(s) ? 'sub' : /^(rec|yes|y$)/.test(s) ? 'rec' : ''; };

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
    type: find(n => n === 'type'),
    rec: find(n => n.startsWith('recurr')),
    freq: find(n => n.startsWith('freq'))
  };
  const names = { date: 'Date', amt: 'Amount', cat: 'Category' };
  const miss = ['date', 'amt', 'cat'].filter(k => ix[k] < 0).map(k => names[k]);
  if (miss.length) throw new Error('Missing header(s) in row 1: ' + miss.join(', '));
  const used = new Set(Object.values(ix).filter(i => i >= 0));
  const ex = H.map((h, i) => ({ h, i })).filter(o => o.h && !used.has(o.i));
  const hasType = ix.type >= 0, rows = [];
  for (const [i, r] of values.slice(1).entries()) {
    const d = toDate(r[ix.date]), a = toAmount(r[ix.amt]); if (!d || a === null) continue;
    const t = hasType ? str(r[ix.type]).toLowerCase() : 'expense';
    if (CONFIG.ignoreTypes.test(t)) continue;
    const x = {}; ex.forEach(o => x[o.h] = str(r[o.i]));
    rows.push({
      row: i + 2, // line number in the sheet, used by the Review queue
      d, ym: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'),
      type: /income|deposit|salary/.test(t) ? 'income' : 'expense',
      desc: ix.desc >= 0 ? str(r[ix.desc]) : '', amt: hasType ? Math.abs(a) : a,
      cat: str(r[ix.cat]) || 'Uncategorized',
      sub: (ix.sub >= 0 && str(r[ix.sub])) || '(no sub-category)',
      rec: ix.rec >= 0 ? REC(r[ix.rec]) : '', freq: ix.freq >= 0 ? FREQ(r[ix.freq]) : 'monthly', x
    });
  }
  if (!hasType && rows.reduce((s, r) => s + r.amt, 0) < 0) rows.forEach(r => r.amt = -r.amt);
  return { rows, extras: ex.map(o => o.h) };
}

// Fake data for previewing the layout: open the site with /?sample
export function sampleValues() {
  const out = [['Date', 'Type', 'Description', 'Amount', 'Category', 'Subcategory', 'Recurring', 'Frequency', 'Account']];
  const now = new Date(), p = n => String(n).padStart(2, '0');
  const fix = [['Rent', 'Housing', 'Rent', 1450, 'Recurring'], ['Power bill', 'Utilities', 'Electricity', 95, 'Recurring'], ['Gas bill', 'Utilities', 'Gas', 70, 'Recurring'],
    ['Internet', 'Utilities', 'Internet', 90, 'Recurring'], ['Netflix', 'Fun', 'Streaming', 19, 'Subscription'], ['Spotify', 'Fun', 'Streaming', 12, 'Subscription'],
    ['Gym', 'Health', 'Fitness', 55, 'Subscription'], ['Car insurance', 'Transport', 'Insurance', 140, 'Recurring']];
  const vr = [['Groceries', 'Food', 'Groceries', 520], ['Restaurant', 'Food', 'Eating out', 210], ['Fuel', 'Transport', 'Fuel', 160], ['Pharmacy', 'Health', 'Pharmacy', 45], ['Outing', 'Fun', 'Outings', 120]];
  for (let m = 30; m >= 1; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1), y = d.getFullYear(), mo = d.getMonth(), ds = day => y + '-' + p(mo + 1) + '-' + p(day);
    out.push([ds(1), 'Income', 'Salary', 5200 + (m % 5) * 60, 'Salary', '', '', '', 'Chequing']);
    out.push([ds(15), 'Income', 'Rental', 900, 'Rental', '', '', '', 'Chequing']);
    fix.forEach((f, i) => {
      const s = f[2] === 'Gas' ? 1 + Math.cos(mo * Math.PI / 6) * 0.6 : f[2] === 'Electricity' ? 1 + Math.cos((mo - 6) * Math.PI / 6) * 0.2 : 1;
      out.push([ds(2 + i * 3), 'Expense', f[0], +(f[3] * s * (1 + m * 0.002)).toFixed(2), f[1], f[2], f[4], 'Monthly', 'Visa']);
    });
    vr.forEach((v, i) => { for (let k = 0; k < 3; k++) out.push([ds(4 + k * 8 + i), 'Expense', v[0], +(v[3] / 3 * (0.7 + ((m * 7 + i * 3 + k * 5) % 6) / 10)).toFixed(2), v[1], v[2], '', '', 'Visa']); });
  }
  return out;
}
