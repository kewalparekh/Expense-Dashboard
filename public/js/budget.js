// Budget page: recent months and the 6-month average for every category, a budget you type in, and what has happened so far.
import { fetchBudget, postBudget } from './api.js';
import { CONFIG as C } from './config.js';
import { addM, range, ymOf } from './calc.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = n => (Math.round(n) || 0).toLocaleString(C.locale, { style: 'currency', currency: C.currency, maximumFractionDigits: 0 });
const mShort = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(C.locale, { month: 'short', year: '2-digit' });
const mLong = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(C.locale, { month: 'long', year: 'numeric' });
const sum = a => a.reduce((s, v) => s + v, 0);

const B = { saved: null, failed: false, waiting: null, loading: false, month: '', edits: {}, closed: new Set(), msg: '', err: '', busy: false };
let host = null, data = null, model = null, wired = false;
const sample = () => new URLSearchParams(location.search).has('sample');

// saved budget rows for a month; null while loading (then `ready` is called). Used by the Overview alerts.
export function budgetFor(month, ready) {
  if (B.saved !== null) return B.saved.filter(r => r.month === month);
  if (B.failed || sample()) return [];
  B.waiting = ready; load();
  return null;
}

export function resetBudget() { B.failed = false; B.saved = null; B.edits = {}; B.msg = B.err = ''; }

const keyOf = (type, cat, sub) => type + '|' + cat + '|' + sub;
const savedFor = month => new Map((B.saved || []).filter(r => r.month === month).map(r => [keyOf(r.type, r.cat, r.sub), r.amount]));

// Opens on this month if it has a saved budget (until the last week), otherwise on next month.
function defaultMonth() {
  const now = new Date(), cur = ymOf(now);
  return now.getDate() <= 24 && savedFor(cur).size ? cur : addM(cur, 1);
}

function build() {
  const cur = ymOf(new Date()), month = B.month, end = addM(month < cur ? month : cur, -1); // last complete month before the budget
  const last3 = range(addM(end, -2), end), first = data.rows.reduce((m, r) => (r.ym < m ? r.ym : m), cur);
  const six = range(addM(end, -5), end).filter(m => m >= first), yearAgo = addM(end, -11), saved = savedFor(month);

  const items = new Map();
  const item = (type, cat, sub) => { const k = keyOf(type, cat, sub); if (!items.has(k)) items.set(k, { key: k, type, cat, sub, by: {}, active: false }); return items.get(k); };
  data.rows.forEach(r => { const it = item(r.type, r.cat, r.sub); it.by[r.ym] = (it.by[r.ym] || 0) + r.amt; if (r.ym >= yearAgo && r.ym <= month) it.active = true; });
  (B.saved || []).filter(r => r.month === month).forEach(r => { item(r.type, r.cat, r.sub).active = true; });

  const edits = B.edits[month] || {};
  const list = [...items.values()].filter(i => i.active).map(i => {
    const avg = six.length ? sum(six.map(m => i.by[m] || 0)) / six.length : 0;
    const budget = i.key in edits ? edits[i.key] : saved.size ? (saved.get(i.key) || 0) : Math.max(0, Math.round(avg));
    return { ...i, avg, budget, months: last3.map(m => i.by[m] || 0), actual: i.by[month] || 0 };
  });

  const total = l => ({ months: last3.map((_, j) => sum(l.map(i => i.months[j]))), avg: sum(l.map(i => i.avg)), budget: sum(l.map(i => i.budget)), actual: sum(l.map(i => i.actual)) });
  const types = ['income', 'expense'].map(type => {
    const l = list.filter(i => i.type === type), cats = [...new Set(l.map(i => i.cat))].map(cat => {
      const subs = l.filter(i => i.cat === cat).sort((a, b) => b.avg - a.avg);
      return { cat, subs, ...total(subs) };
    }).sort((a, b) => b.avg - a.avg);
    return { type, cats, ...total(l) };
  });
  return { month, last3, list, types, saved: saved.size > 0 };
}

// money left to spend, or income still to come
function left(type, budget, actual) {
  const v = Math.round(budget - actual);
  if (v >= 0) return { text: money(v), cls: '' };
  return type === 'expense' ? { text: money(v), cls: 'over' } : { text: '+' + money(-v), cls: 'extra' };
}
const leftCell = (type, o, id) => { const l = left(type, o.budget, o.actual); return `<td class="${l.cls}" data-left="${esc(id)}">${l.text}</td>`; };
const history = o => o.months.map(v => `<td>${money(v)}</td>`).join('') + `<td>${money(o.avg)}</td>`;

function table(t) {
  const title = t.type === 'income' ? 'Income' : 'Expenses';
  if (!t.cats.length) return `<section class="panel"><h2>${title}</h2><p class="hint">Nothing in the last 12 months.</p></section>`;
  const head = `<tr><th>Category</th>${model.last3.map(m => `<th>${mShort(m)}</th>`).join('')}<th>6-mo avg</th><th>Budget</th><th>Actual</th><th>${t.type === 'income' ? 'To come' : 'Remaining'}</th></tr>`;
  const body = t.cats.map(c => {
    const id = t.type + '|' + c.cat, closed = B.closed.has(id);
    return `<tr class="cat"><td><button class="tog" data-bud="tog" data-id="${esc(id)}" aria-expanded="${!closed}">${closed ? '▸' : '▾'} ${esc(c.cat)}</button></td>${history(c)}<td data-budget="${esc(id)}">${money(c.budget)}</td><td>${money(c.actual)}</td>${leftCell(t.type, c, id)}</tr>` +
      (closed ? '' : c.subs.map(s => `<tr class="sub"><td title="${esc(s.sub)}">${esc(s.sub)}</td>${history(s)}<td><input type="number" min="0" step="1" inputmode="decimal" value="${s.budget}" data-bud="amt" data-k="${esc(s.key)}" aria-label="Budget for ${esc(c.cat)}, ${esc(s.sub)}"></td><td>${money(s.actual)}</td>${leftCell(t.type, s, s.key)}</tr>`).join(''));
  }).join('');
  const tot = `<tr class="tot"><td>Total ${title.toLowerCase()}</td>${history(t)}<td data-budget="${t.type}">${money(t.budget)}</td><td>${money(t.actual)}</td>${leftCell(t.type, t, t.type)}</tr>`;
  return `<section class="panel"><h2>${title}</h2><table class="bud"><thead>${head}</thead><tbody>${body}${tot}</tbody></table></section>`;
}

function kpis() {
  const [inc, exp] = model.types, k = (l, v, s, col) => `<div class="kpi"><span>${l}</span><b${col ? ` style="color:${col}"` : ''}>${v}</b><small>${s}</small></div>`;
  return k('Budgeted income', money(inc.budget), mShort(model.month), C.income) + k('Budgeted expenses', money(exp.budget), mShort(model.month), C.expense) +
    k('Planned surplus', money(inc.budget - exp.budget), 'income minus expenses') + k('Spent so far', money(exp.actual), exp.budget ? Math.round(exp.actual / exp.budget * 100) + '% of budget' : 'no budget yet');
}

const state = () => Object.keys(B.edits[model.month] || {}).length ? 'You have unsaved changes.' : model.saved ? 'Saved budget.' : 'Not saved yet. Figures are prefilled from the 6-month average.';

function draw() {
  if (B.saved === null) {
    host.innerHTML = `<section class="panel"><p class="${B.err ? 'err' : 'hint'}">${B.err ? esc(B.err) : 'Loading your budget…'}</p>${B.err ? '<div class="row"><button data-bud="retry">Try again</button></div>' : ''}</section>`;
    return;
  }
  model = build();
  const cur = ymOf(new Date()), months = range(addM(cur, -12), addM(cur, 1)).reverse();
  host.innerHTML = `<div class="ctl"><label>Budget for<select data-bud="month">${months.map(m => `<option value="${m}"${m === B.month ? ' selected' : ''}>${mLong(m)}</option>`).join('')}</select></label>
    <button class="p" data-bud="save"${B.busy ? ' disabled' : ''}>${B.busy ? 'Saving…' : 'Save budget'}</button><button data-bud="fill">Use 6-month average</button></div>
    <p class="hint" id="budState" role="status">${B.err ? `<span class="err">${esc(B.err)}</span>` : esc(B.msg || state())}</p>
    <div class="kpis" id="budKpis">${kpis()}</div>${model.types.map(table).join('')}`;
}

// update totals while typing, without redrawing the inputs
function refresh() {
  model = build();
  const budget = (id, v) => { const el = host.querySelector(`[data-budget="${CSS.escape(id)}"]`); if (el) el.textContent = money(v); };
  const remain = (id, type, o) => { const el = host.querySelector(`[data-left="${CSS.escape(id)}"]`); if (!el) return; const l = left(type, o.budget, o.actual); el.textContent = l.text; el.className = l.cls; };
  model.types.forEach(t => {
    budget(t.type, t.budget); remain(t.type, t.type, t);
    t.cats.forEach(c => { const id = t.type + '|' + c.cat; budget(id, c.budget); remain(id, t.type, c); c.subs.forEach(s => remain(s.key, t.type, s)); });
  });
  host.querySelector('#budKpis').innerHTML = kpis();
  host.querySelector('#budState').textContent = state();
}

// draws only while the Budget page is still the one on screen
const redraw = () => { if (document.querySelector('#nav button.on')?.dataset.page === 'budget') draw(); };

async function load() {
  if (B.loading) return;
  B.loading = true; B.err = '';
  try { B.saved = sample() ? [] : await fetchBudget(); B.month = B.month || defaultMonth(); }
  catch (e) { B.failed = true; B.err = e.code === 401 ? 'Wrong access key. Tap Lock, then enter it again.' : e.message; }
  B.loading = false;
  const ready = B.waiting; B.waiting = null; if (ready) ready();
  redraw();
}

async function save() {
  if (sample()) { B.msg = 'This is sample data, so nothing is saved.'; return draw(); }
  const month = model.month, rows = model.list.map(i => ({ type: i.type, cat: i.cat, sub: i.sub, amount: i.budget }));
  B.busy = true; B.err = B.msg = ''; draw();
  try {
    await postBudget({ month, rows });
    B.saved = (B.saved || []).filter(r => r.month !== month).concat(rows.map(r => ({ ...r, month })));
    delete B.edits[month]; B.msg = 'Saved to the Budget tab of your Google Sheet.';
  } catch (e) { B.err = e.message; }
  B.busy = false; redraw();
}

function wire() {
  if (wired) return; wired = true;
  host.addEventListener('change', e => { if (e.target.dataset.bud === 'month') { B.month = e.target.value; B.msg = B.err = ''; draw(); } });
  host.addEventListener('input', e => {
    const t = e.target; if (t.dataset.bud !== 'amt') return;
    (B.edits[model.month] = B.edits[model.month] || {})[t.dataset.k] = Math.max(0, Number(t.value) || 0);
    B.msg = B.err = ''; refresh();
  });
  host.addEventListener('click', e => {
    const k = e.target.closest('[data-bud]'); if (!k) return; const a = k.dataset.bud;
    if (a === 'tog') { if (!B.closed.delete(k.dataset.id)) B.closed.add(k.dataset.id); draw(); }
    else if (a === 'save') save();
    else if (a === 'fill') { B.edits[model.month] = Object.fromEntries(model.list.map(i => [i.key, Math.max(0, Math.round(i.avg))])); B.msg = B.err = ''; draw(); }
    else if (a === 'retry') { B.failed = false; load(); draw(); }
  });
}

export function mountBudget(app, D) {
  host = app; data = D; wire();
  if (B.saved === null) load();
  draw();
}
