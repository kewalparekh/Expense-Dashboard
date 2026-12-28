// Review page: uncategorized transactions grouped by merchant, fixed a group at a time.
import { postReview } from './api.js';
import { CONFIG as C } from './config.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = n => n.toLocaleString(C.locale, { style: 'currency', currency: C.currency });
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

export const isUnsorted = r => /^uncategori[sz]ed$/i.test(r.cat) || /^uncategori[sz]ed$/i.test(r.sub);

// "AMAZON* XQ9YW7FB3 VANCOUVER, BC" and "AMAZON* LW0G640V3 ..." belong together
const merchant = desc => String(desc).toUpperCase().replace(/\*\s*\S*\d\S*/g, ' ').replace(/\S*\d\S*/g, ' ').replace(/[^A-Z&' ]+/g, ' ').replace(/\s+/g, ' ').trim() || String(desc).toUpperCase().trim() || '(NO DESCRIPTION)';

const V = { shown: 20, msg: '', err: '', busy: false, pick: {} };
let host = null, data = null, ctx = null, groups = [], wired = false;

function build() {
  const g = new Map();
  data.rows.filter(isUnsorted).forEach(r => {
    const k = r.type + '|' + merchant(r.desc);
    if (!g.has(k)) g.set(k, { key: k, name: merchant(r.desc), type: r.type, rows: [], total: 0 });
    const x = g.get(k); x.rows.push(r); x.total += r.amt;
  });
  return [...g.values()].sort((a, b) => b.rows.length - a.rows.length || b.total - a.total);
}

function card(g, i, cats) {
  const p = V.pick[g.key] || {}, subs = [...new Set(data.rows.filter(r => !p.cat || r.cat === p.cat).map(r => r.sub))].filter(s => s !== '(no sub-category)' && !/^uncategori/i.test(s)).sort();
  return `<div class="rev"><div class="rev-h"><b>${esc(g.name)}</b><span>${money(g.total)}</span></div>
    <small>${g.rows.length} ${g.type} transaction${g.rows.length === 1 ? '' : 's'}</small>
    <details><summary>Show</summary><table>${g.rows.slice().sort((a, b) => b.d - a.d).map(r => `<tr><td class="nw">${iso(r.d)}</td><td>${esc(r.desc)}</td><td class="n">${money(r.amt)}</td></tr>`).join('')}</table></details>
    <div class="rev-f"><input data-rev="cat" data-i="${i}" list="revCats" placeholder="Category" value="${esc(p.cat || '')}" aria-label="Category for ${esc(g.name)}">
      <input data-rev="sub" data-i="${i}" list="revSubs${i}" placeholder="Sub-category" value="${esc(p.sub || '')}" aria-label="Sub-category for ${esc(g.name)}">
      <datalist id="revSubs${i}">${subs.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <button class="p" data-rev="save" data-i="${i}"${V.busy ? ' disabled' : ''}>Save</button>
      <button data-rev="transfer" data-i="${i}" title="Money moved between your own accounts"${V.busy ? ' disabled' : ''}>Mark as Transfer</button></div></div>`;
}

function draw() {
  groups = build();
  const n = groups.reduce((s, g) => s + g.rows.length, 0), cats = [...new Set(data.rows.map(r => r.cat))].filter(c => !/^uncategori/i.test(c)).sort();
  host.innerHTML = `<section class="panel"><h2>Review queue</h2>
    <p class="hint">${n ? `${n} uncategorized transaction${n === 1 ? '' : 's'} in ${groups.length} group${groups.length === 1 ? '' : 's'}, largest groups first. Saving updates your Google Sheet.` : 'Everything is categorized.'}</p>
    <p role="status" class="${V.err ? 'err' : 'hint'}">${esc(V.err || V.msg)}</p>
    <datalist id="revCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    ${groups.slice(0, V.shown).map((g, i) => card(g, i, cats)).join('')}
    ${groups.length > V.shown ? `<div class="row"><button data-rev="more">Show more (${groups.length - V.shown} left)</button></div>` : ''}</section>`;
}

async function save(g, change, label) {
  if (new URLSearchParams(location.search).has('sample')) { V.msg = 'This is sample data, so nothing is saved.'; return draw(); }
  V.busy = true; V.err = ''; V.msg = 'Saving…'; draw();
  try {
    const r = await postReview({ ...change, items: g.rows.map(x => ({ row: x.row, date: iso(x.d), desc: x.desc, amount: x.amt })) });
    delete V.pick[g.key];
    V.msg = `${g.name}: ${r.updated} row${r.updated === 1 ? '' : 's'} ${label}.` + (r.skipped ? ` ${r.skipped} skipped because the sheet had changed. Try those again.` : '');
    await ctx.reload();
  } catch (e) { V.err = e.message; V.msg = ''; }
  V.busy = false;
  if (document.querySelector('#nav button.on')?.dataset.page === 'review') draw();
}

function wire() {
  if (wired) return; wired = true;
  host.addEventListener('input', e => {
    const t = e.target, f = t.dataset.rev; if (f !== 'cat' && f !== 'sub') return;
    const k = groups[+t.dataset.i].key; (V.pick[k] = V.pick[k] || {})[f] = t.value;
  });
  // a chosen category narrows the sub-category suggestions
  host.addEventListener('change', e => {
    const t = e.target; if (t.dataset.rev !== 'cat') return;
    const list = host.querySelector('#revSubs' + t.dataset.i), subs = [...new Set(data.rows.filter(r => !t.value || r.cat === t.value).map(r => r.sub))].filter(s => s !== '(no sub-category)' && !/^uncategori/i.test(s)).sort();
    list.innerHTML = subs.map(s => `<option value="${esc(s)}">`).join('');
  });
  host.addEventListener('click', e => {
    const b = e.target.closest('button[data-rev]'); if (!b) return;
    if (b.dataset.rev === 'more') { V.shown += 20; return draw(); }
    const g = groups[+b.dataset.i];
    if (b.dataset.rev === 'transfer') return save(g, { type: 'Transfer' }, 'marked as Transfer');
    const p = V.pick[g.key] || {}, cat = (p.cat || '').trim(), sub = (p.sub || '').trim();
    if (!cat || !sub || /^uncategori/i.test(cat) || /^uncategori/i.test(sub)) { V.err = `Choose a category and sub-category for ${g.name} first.`; V.msg = ''; return draw(); }
    save(g, { cat, sub }, `moved to ${cat} / ${sub}`);
  });
}

export function mountReview(app, D, c) { host = app; data = D; ctx = c; wire(); draw(); }
