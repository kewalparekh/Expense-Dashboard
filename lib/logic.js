// Pure helpers for importing: duplicates, rules, column matching. No network calls here.
const norm = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const letters = h => norm(h).replace(/[^a-z]/g, '');
const pad = n => String(n).padStart(2, '0');

function iso(v) {
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v == null ? '' : v).trim(); let m;
  if ((m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/))) {
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    return y + '-' + pad(a > 12 ? b : a) + '-' + pad(a > 12 ? a : b);
  }
  return '';
}

// Finds the sheet's columns by header text, in any order (same rules as the dashboard).
function cols(headers) {
  const N = headers.map(letters), f = fn => N.findIndex(fn);
  return {
    date: f(n => n.startsWith('date')),
    amt: f(n => n.startsWith('amount') || n === 'debit' || n === 'cost'),
    cat: f(n => n === 'category' || n === 'cat'),
    sub: f(n => n.startsWith('sub')),
    desc: f(n => /^(description|merchant|payee|details|memo|name|note)/.test(n)),
    type: f(n => n === 'type'),
    rec: f(n => n.startsWith('recurr')),
    freq: f(n => n.startsWith('freq'))
  };
}

const typeOf = s => { s = norm(s); return /income|deposit|salary/.test(s) ? 'income' : /transfer/.test(s) ? 'transfer' : /expense|spend/.test(s) ? 'expense' : ''; };
const recOf = s => { s = norm(s); return /^sub/.test(s) ? 'Subscription' : /^(rec|yes|y$)/.test(s) ? 'Recurring' : ''; };
const freqOf = s => { s = norm(s); return /year|annual/.test(s) ? 'Yearly' : /quarter/.test(s) ? 'Quarterly' : /month/.test(s) ? 'Monthly' : ''; };
const key = (d, amt, desc) => d + '|' + Math.round(Math.abs(Number(amt)) * 100) + '|' + norm(desc);

// What the sheet already holds: counts per transaction key (for duplicates) and category usage (for Claude).
function existing(values) {
  const H = (values[0] || []).map(x => String(x == null ? '' : x)), ix = cols(H), counts = {}, cats = {};
  for (const r of values.slice(1)) {
    const d = iso(r[ix.date]), a = Number(r[ix.amt]);
    if (!d || isNaN(a)) continue;
    const k = key(d, a, ix.desc >= 0 ? r[ix.desc] : ''); counts[k] = (counts[k] || 0) + 1;
    if (ix.cat >= 0 && r[ix.cat]) {
      const t = ix.type >= 0 ? (typeOf(r[ix.type]) || 'expense') : 'expense';
      const ck = t + ' | ' + r[ix.cat] + ' | ' + (ix.sub >= 0 && r[ix.sub] ? r[ix.sub] : '');
      cats[ck] = (cats[ck] || 0) + 1;
    }
  }
  return { ix, headers: H, counts, cats };
}

// The "Rules" tab: Keyword, Category, Subcategory, Type, Recurring, Frequency. Longest keyword wins.
function rules(values) {
  if (!values || values.length < 2) return [];
  const N = values[0].map(letters), f = fn => N.findIndex(fn);
  const ix = { kw: f(n => n.startsWith('keyword') || n === 'match' || n === 'contains'), cat: f(n => n === 'category'), sub: f(n => n.startsWith('sub')), type: f(n => n === 'type'), rec: f(n => n.startsWith('recurr')), freq: f(n => n.startsWith('freq')) };
  if (ix.kw < 0) return [];
  const get = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  return values.slice(1).map(r => ({ kw: norm(get(r, ix.kw)), cat: get(r, ix.cat), sub: get(r, ix.sub), type: typeOf(get(r, ix.type)), rec: recOf(get(r, ix.rec)), freq: freqOf(get(r, ix.freq)) }))
    .filter(x => x.kw && (x.cat || x.type)).sort((a, b) => b.kw.length - a.kw.length);
}
const matchRule = (rs, desc) => { const d = norm(desc); return rs.find(r => d.includes(r.kw)); };

// Stops text from being run as a spreadsheet formula.
const safe = s => { s = String(s == null ? '' : s); return /^[=+\-@]/.test(s) ? "'" + s : s; };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

// One new row, laid out to match the sheet's own column order.
function aligned(headers, ix, r) {
  const out = headers.map(() => ''), set = (i, v) => { if (i >= 0) out[i] = v; };
  set(ix.date, r.date); set(ix.type, cap(r.type)); set(ix.desc, safe(r.desc)); set(ix.amt, Number(r.amount));
  set(ix.cat, safe(r.cat)); set(ix.sub, safe(r.sub)); set(ix.rec, r.rec || ''); set(ix.freq, r.rec ? (r.freq || 'Monthly') : '');
  return out;
}

const jsonArray = text => { const s = text.indexOf('['), e = text.lastIndexOf(']'); if (s < 0 || e < s) return []; try { const a = JSON.parse(text.slice(s, e + 1)); return Array.isArray(a) ? a : []; } catch (x) { return []; } };

module.exports = { norm, iso, cols, typeOf, recOf, key, existing, rules, matchRule, aligned, jsonArray, safe };
