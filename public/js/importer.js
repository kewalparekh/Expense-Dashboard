// Import page: upload a bank CSV, check the suggested rows, add them to the Google Sheet.
import { postImport } from './api.js';
import { CONFIG } from './config.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = n => n.toLocaleString(CONFIG.locale, { style: 'currency', currency: CONFIG.currency });
const I = { step: 'pick', raw: [], header: true, map: {}, dayFirst: 'auto', negSpend: true, rows: [], notes: [], ai: false, file: '', msg: '', err: '', added: 0 };
let host = null, ctx = null, wired = false;

// ---------- CSV reading ----------
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const out = []; let r = [], c = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { r.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; r.push(c); c = ''; out.push(r); r = []; }
    else c += ch;
  }
  if (c || r.length) { r.push(c); out.push(r); }
  return out.filter(x => x.some(v => v.trim()));
}
export function num(s) {
  s = String(s == null ? '' : s).trim(); if (!s || !/\d/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
  const n = parseFloat(s.replace(/[^0-9.]/g, '')); return isNaN(n) ? null : (neg ? -n : n);
}
const fmt = (y, m, d) => (m < 1 || m > 12 || d < 1 || d > 31) ? '' : y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
export function toISO(s, dayFirst) {
  s = String(s == null ? '' : s).trim(); let m;
  if ((m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) return fmt(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return fmt(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/))) { let y = +m[3]; if (y < 100) y += 2000; return dayFirst ? fmt(y, +m[2], +m[1]) : fmt(y, +m[1], +m[2]); }
  if (/[a-z]/i.test(s)) { const d = new Date(s); if (!isNaN(d)) return fmt(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  return '';
}
export function dayFirstGuess(cells) {
  let a = false, b = false;
  for (const s of cells) { const m = String(s == null ? '' : s).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-]\d{2,4}$/); if (m) { if (+m[1] > 12) a = true; if (+m[2] > 12) b = true; } }
  return a && !b;
}

// ---------- guess which column is which ----------
export function detect(raw, header) {
  const body = header ? raw.slice(1) : raw, H = header ? raw[0].map(x => x.trim()) : [];
  const n = Math.max(...raw.slice(0, 50).map(r => r.length));
  const m = { date: -1, desc: -1, amt: -1, debit: -1, credit: -1 };
  const hi = (re, skip = []) => H.findIndex((h, j) => !skip.includes(j) && re.test(h));
  if (header) {
    m.date = hi(/date/i); m.debit = hi(/debit|withdraw|paid out|money out/i); m.credit = hi(/credit|deposit|paid in|money in/i);
    m.amt = hi(/^(amount|cad|value|total)/i, [m.debit, m.credit]);
    m.desc = hi(/desc|merchant|payee|detail|memo|narrat|name|transaction/i, [m.date, m.debit, m.credit, m.amt]);
  }
  const sample = body.slice(0, 80);
  const st = Array.from({ length: n }, (_, j) => {
    const f = sample.map(r => (r[j] || '').trim()).filter(Boolean), k = Math.max(1, f.length);
    return { j, filled: f.length / Math.max(1, sample.length), dateOk: f.filter(x => toISO(x, false)).length / k, numOk: f.filter(x => !/[a-z]/i.test(x) && num(x) !== null).length / k, len: f.reduce((s, x) => s + x.length, 0) / k };
  });
  if (m.date < 0) { const c = st.find(s => s.dateOk > .8 && s.filled > .8); if (c) m.date = c.j; }
  if (m.amt < 0 && m.debit < 0 && m.credit < 0) {
    const cand = st.filter(s => s.j !== m.date && s.numOk > .9 && s.filled > .05), sparse = cand.filter(s => s.filled < .85);
    if (sparse.length >= 2) { m.debit = sparse[0].j; m.credit = sparse[1].j; } else if (cand.length) m.amt = cand[0].j;
  }
  if (m.desc < 0) { const t = st.filter(s => ![m.date, m.amt, m.debit, m.credit].includes(s.j) && s.numOk < .5 && s.filled > .3).sort((a, b) => b.len - a.len)[0]; if (t) m.desc = t.j; }
  return m;
}
const looksLikeHeader = raw => !!raw.length && !toISO(raw[0][0], false) && !raw[0].some(x => toISO(x, false) && /[\/.-]/.test(x));

function convert() {
  const body = I.header ? I.raw.slice(1) : I.raw, m = I.map;
  const df = I.dayFirst === 'auto' ? dayFirstGuess(body.map(r => r[m.date])) : I.dayFirst === 'day';
  const out = []; let skipped = 0;
  for (const r of body) {
    const date = toISO(r[m.date], df); let type, amount;
    if (m.debit >= 0 || m.credit >= 0) { const d = num(r[m.debit]), c = num(r[m.credit]); if (d) { type = 'expense'; amount = Math.abs(d); } else if (c) { type = 'income'; amount = Math.abs(c); } }
    else { const a = num(r[m.amt]); if (a) { amount = Math.abs(a); type = (a < 0) === I.negSpend ? 'expense' : 'income'; } }
    if (!date || !amount) { skipped++; continue; }
    out.push({ date, desc: (r[m.desc] || '').trim(), amount, type });
  }
  return { out, skipped };
}

// ---------- screens ----------
const status = r => r.duplicate ? ['Duplicate', 'dup'] : r.source === 'rule' && (r.cat || r.type === 'transfer') ? ['Rule', 'ok'] : r.source === 'ai' && !r.review && r.cat ? ['Claude', 'ok'] : ['Review', 'rev'];
const colOpt = (sel, H, first) => `<option value="-1">(none)</option>` + first.map((v, j) => `<option value="${j}"${j === sel ? ' selected' : ''}>${j + 1}. ${esc(H[j] || v || 'column')}</option>`).join('');

function pickHTML() {
  return `<section class="panel"><h2>Import bank transactions</h2>
  <p class="hint">Upload a CSV from your bank. You'll review everything before anything is added to your sheet.</p>
  <label class="file"><input type="file" accept=".csv,text/csv,.txt" data-imp="file"><span>Choose a CSV file</span></label>
  ${I.err ? `<p class="err">${esc(I.err)}</p>` : ''}</section>`;
}
function mapHTML() {
  const H = I.header ? I.raw[0].map(x => x.trim()) : [], first = (I.header ? I.raw[1] : I.raw[0]) || [], m = I.map;
  const sel = (k, label) => `<label>${label}<select data-imp="map" data-k="${k}">${colOpt(m[k], H, first)}</select></label>`;
  const body = I.header ? I.raw.slice(1, 4) : I.raw.slice(0, 3);
  return `<section class="panel"><h2>Check the columns · ${esc(I.file)}</h2>
  <div class="imp-form">
    <label class="chk"><input type="checkbox" data-imp="hdr"${I.header ? ' checked' : ''}> First row is a header</label>
    ${sel('date', 'Date')}${sel('desc', 'Description')}${sel('amt', 'Amount (one column)')}${sel('debit', 'Debit (money out)')}${sel('credit', 'Credit (money in)')}
    <label>Date order<select data-imp="df"><option value="auto"${I.dayFirst === 'auto' ? ' selected' : ''}>Detect automatically</option><option value="month"${I.dayFirst === 'month' ? ' selected' : ''}>Month first (12/31/2026)</option><option value="day"${I.dayFirst === 'day' ? ' selected' : ''}>Day first (31/12/2026)</option></select></label>
    <label>In the Amount column, spending is<select data-imp="neg"><option value="1"${I.negSpend ? ' selected' : ''}>negative</option><option value="0"${!I.negSpend ? ' selected' : ''}>positive</option></select></label>
  </div>
  <div class="tbl"><table class="mini">${body.map(r => '<tr>' + r.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>').join('')}</table></div>
  ${I.err ? `<p class="err">${esc(I.err)}</p>` : ''}
  <div class="row"><button data-imp="back">Back</button><button class="p" data-imp="go"${I.msg ? ' disabled' : ''}>${I.msg || 'Continue'}</button></div></section>`;
}
function previewHTML() {
  const cats = [...new Set(ctx.D.rows.map(r => r.cat))].sort(), subs = [...new Set(ctx.D.rows.map(r => r.sub).filter(s => s && s !== '(no sub-category)'))].sort();
  const rows = I.rows.map((r, i) => { const [label, cls] = status(r); return `<tr class="${r.keep ? '' : 'off'}">
    <td><input type="checkbox" data-i="${i}" data-f="keep"${r.keep ? ' checked' : ''} aria-label="Include"></td>
    <td class="nw">${esc(r.date)}</td>
    <td><input data-i="${i}" data-f="desc" value="${esc(r.desc)}" class="w-desc"></td>
    <td class="n nw">${money(r.amount)}</td>
    <td><select data-i="${i}" data-f="type">${['expense', 'income', 'transfer'].map(t => `<option${r.type === t ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
    <td><input data-i="${i}" data-f="cat" value="${esc(r.cat)}" list="impCats" placeholder="Category"></td>
    <td><input data-i="${i}" data-f="sub" value="${esc(r.sub)}" list="impSubs" placeholder="Sub-category"></td>
    <td><select data-i="${i}" data-f="rec"><option value=""${!r.rec ? ' selected' : ''}>-</option><option${r.rec === 'Subscription' ? ' selected' : ''}>Subscription</option><option${r.rec === 'Recurring' ? ' selected' : ''}>Recurring</option></select></td>
    <td><span class="chip ${cls}">${label}</span></td></tr>`; }).join('');
  const dup = I.rows.filter(r => r.duplicate).length, rev = I.rows.filter(r => !r.duplicate && status(r)[1] === 'rev').length;
  return `<section class="panel"><h2>Review · ${esc(I.file)}</h2>
  <p class="hint" id="impSum">${I.rows.length} rows: ${I.rows.length - dup} new, ${dup} possible duplicates (unticked), ${rev} to review.</p>
  ${I.notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
  <div class="tbl"><table class="imp"><thead><tr><th></th><th>Date</th><th>Description</th><th class="n">Amount</th><th>Type</th><th>Category</th><th>Sub-category</th><th>Recurring</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  <datalist id="impCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist><datalist id="impSubs">${subs.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
  ${I.err ? `<p class="err">${esc(I.err)}</p>` : ''}
  <div class="row"><button data-imp="back2">Back</button><button class="p" data-imp="commit" id="impGo"${I.msg ? ' disabled' : ''}>${I.msg || addLabel()}</button></div></section>`;
}
const addLabel = () => { const n = I.rows.filter(r => r.keep).length; return n ? `Add ${n} row${n === 1 ? '' : 's'} to Google Sheet` : 'Nothing selected'; };
function doneHTML() {
  return `<section class="panel"><h2>Done</h2><p>Added ${I.added} row${I.added === 1 ? '' : 's'} to your Google Sheet.</p>
  <div class="row"><button class="p" data-imp="refresh">Refresh dashboard</button><button data-imp="again">Import another file</button></div></section>`;
}
function draw() { host.innerHTML = { pick: pickHTML, map: mapHTML, preview: previewHTML, done: doneHTML }[I.step](); }

// ---------- actions ----------
async function onFile(f) {
  I.err = '';
  try {
    const raw = parseCSV(await f.text());
    if (raw.length < 2) throw new Error('That file looks empty.');
    I.raw = raw; I.file = f.name; I.header = looksLikeHeader(raw); I.map = detect(raw, I.header);
    const body = I.header ? raw.slice(1) : raw, col = I.map.amt >= 0 ? body.map(r => num(r[I.map.amt])).filter(x => x) : [];
    I.negSpend = col.filter(x => x < 0).length > col.filter(x => x > 0).length; I.dayFirst = 'auto'; I.step = 'map';
  } catch (e) { I.err = e.message || 'Could not read that file.'; }
  draw();
}
async function go() {
  I.err = '';
  const { out, skipped } = convert();
  if (!out.length) { I.err = 'No usable rows found. Check the Date and Amount columns above.'; return draw(); }
  I.msg = 'Categorising… this can take a few seconds'; draw();
  try {
    const r = await postImport({ action: 'prepare', rows: out });
    I.rows = r.rows.map(x => ({ ...x, keep: !x.duplicate })); I.notes = r.notes || []; I.ai = r.ai;
    if (skipped) I.notes.push(`${skipped} row${skipped === 1 ? ' was' : 's were'} skipped (no date or amount).`);
    I.step = 'preview';
  } catch (e) { I.err = e.code === 401 ? 'Wrong access key. Tap Lock, then enter it again.' : e.message; }
  I.msg = ''; draw();
}
async function commit() {
  const rows = I.rows.filter(r => r.keep && r.date && r.amount > 0);
  if (!rows.length) return;
  I.err = ''; I.msg = 'Adding to your sheet…'; draw();
  try { I.added = (await postImport({ action: 'commit', rows })).added; I.step = 'done'; }
  catch (e) { I.err = e.code === 401 ? 'Wrong access key. Tap Lock, then enter it again.' : e.message; }
  I.msg = ''; draw();
}

function wire() {
  if (wired) return; wired = true;
  host.addEventListener('change', e => {
    const t = e.target, k = t.dataset.imp;
    if (k === 'file' && t.files[0]) return onFile(t.files[0]);
    if (k === 'hdr') { I.header = t.checked; I.map = detect(I.raw, I.header); return draw(); }
    if (k === 'map') { I.map[t.dataset.k] = +t.value; return draw(); }
    if (k === 'df') { I.dayFirst = t.value; return draw(); }
    if (k === 'neg') { I.negSpend = t.value === '1'; return draw(); }
    if (t.dataset.f === 'keep' || t.dataset.f === 'type' || t.dataset.f === 'rec') {
      const r = I.rows[+t.dataset.i]; r[t.dataset.f] = t.dataset.f === 'keep' ? t.checked : t.value;
      if (t.dataset.f === 'keep') { t.closest('tr').classList.toggle('off', !t.checked); const b = host.querySelector('#impGo'); if (b && !I.msg) b.textContent = addLabel(); }
    }
  });
  host.addEventListener('input', e => { const t = e.target; if (t.dataset.f === 'desc' || t.dataset.f === 'cat' || t.dataset.f === 'sub') I.rows[+t.dataset.i][t.dataset.f] = t.value; });
  host.addEventListener('click', e => {
    const k = e.target.closest('[data-imp]'); if (!k) return; const a = k.dataset.imp;
    if (a === 'go') go(); else if (a === 'commit') commit();
    else if (a === 'back') { I.step = 'pick'; I.err = ''; draw(); }
    else if (a === 'back2') { I.step = 'map'; I.err = ''; draw(); }
    else if (a === 'again') { I.step = 'pick'; I.rows = []; I.err = ''; draw(); }
    else if (a === 'refresh') { I.step = 'pick'; I.rows = []; ctx.reload(); }
  });
}

export function mount(app, D, c) { host = app; ctx = { ...c, D }; wire(); draw(); }
