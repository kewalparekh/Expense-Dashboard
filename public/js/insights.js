// Extra panels: needs-attention alerts and savings rate (Overview), 12-month trend (Expenses), yearly bill planner (Upcoming).
import { CONFIG as C } from './config.js';
import { addM, range, lastFull, ymOf, series, recurring } from './calc.js';
import { line } from './charts.js';
import { budgetFor } from './budget.js';
import { isUnsorted } from './review.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = n => (Math.round(n) || 0).toLocaleString(C.locale, { style: 'currency', currency: C.currency, maximumFractionDigits: 0 });
const mShort = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(C.locale, { month: 'short', year: '2-digit' });
const mLong = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(C.locale, { month: 'long', year: 'numeric' });
const date = d => d.toLocaleDateString(C.locale, { month: 'short', day: 'numeric', year: 'numeric' });
const panel = (t, b) => `<section class="panel"><h2>${t}</h2>${b}</section>`;
const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
const sum = a => a.reduce((s, v) => s + v, 0);
const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---------- needs attention ----------
export function alerts(D, redraw) {
  const spend = D.rows.filter(r => r.type === 'expense'), now = new Date(), cur = ymOf(now);
  const month = spend.some(r => r.ym === cur) ? cur : lastFull();
  const saved = budgetFor(month, redraw);
  if (saved === null) return panel('Needs attention', '<p class="hint">Checking your budget…</p>');

  const rows = spend.filter(r => r.ym === month), limit = {}, actual = {};
  rows.forEach(r => { actual[r.cat] = (actual[r.cat] || 0) + r.amt; });
  const budgeted = saved.filter(r => r.type === 'expense');
  if (budgeted.length) budgeted.forEach(r => { limit[r.cat] = (limit[r.cat] || 0) + r.amount; });
  else {
    const first = spend.reduce((m, r) => (r.ym < m ? r.ym : m), month), six = range(addM(month, -6), addM(month, -1)).filter(m => m >= first);
    if (six.length) spend.filter(r => six.includes(r.ym)).forEach(r => { limit[r.cat] = (limit[r.cat] || 0) + r.amt / six.length; });
  }
  // how much of the month has passed
  const passed = month === cur ? now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() : 1;
  const word = budgeted.length ? 'budget' : '6-month average';
  const out = [];
  Object.keys(actual).forEach(cat => {
    if (C.savings.test(cat)) return; // putting more into savings is not a problem
    const a = actual[cat], b = limit[cat] || 0, over = a - b;
    if (budgeted.length ? over >= 1 : over > 50 && a > b * 1.2)
      out.push({ rank: 0, size: over, tag: 'Over', cls: 'bad', title: cat, text: b ? `${money(a)} spent, ${money(over)} above the ${word} of ${money(b)}` : `${money(a)} spent, ${budgeted.length ? 'with nothing budgeted' : 'with none in the previous 6 months'}` });
    else if (passed < .9 && b >= 50 && a / b > passed + .2)
      out.push({ rank: 1, size: a, tag: 'Fast', cls: 'warn', title: cat, text: `${Math.round(a / b * 100)}% of the ${word} used, ${Math.round(passed * 100)}% of the month gone` });
  });
  // charges far above what is usual for that sub-category
  const from = addM(month, -12);
  rows.forEach(r => {
    const past = spend.filter(p => p.cat === r.cat && p.sub === r.sub && p.ym >= from && p.ym < month).map(p => p.amt);
    if (past.length >= 3 && r.amt >= 100 && r.amt > 2.5 * median(past))
      out.push({ rank: 2, size: r.amt, tag: 'Large', cls: 'warn', title: r.desc || r.sub, text: `${money(r.amt)} on ${date(r.d)}. Usual for ${r.sub} is about ${money(median(past))}` });
  });
  const unsorted = D.rows.filter(isUnsorted).length;
  out.sort((a, b) => a.rank - b.rank || b.size - a.size);
  const list = out.slice(0, 10).map(x => `<li><div><b><i class="flag ${x.cls}">${x.tag}</i>${esc(x.title)}</b><small>${esc(x.text)}</small></div></li>`).join('') +
    (unsorted ? `<li><div><b><i class="flag">Review</i>${unsorted} uncategorized transaction${unsorted === 1 ? '' : 's'}</b><small>Sort them so the figures are accurate.</small></div><button data-goto="review">Open</button></li>` : '');
  const note = `<p class="hint">${mLong(month)}, compared with your ${budgeted.length ? 'saved budget' : '6-month average (no budget saved for this month)'}.</p>`;
  return panel('Needs attention', note + (list ? `<ul class="rows">${list}</ul>` : '<p class="hint">Nothing to flag.</p>') + (out.length > 10 ? `<p class="hint">${out.length - 10} more not shown.</p>` : ''));
}

// ---------- savings rate ----------
// Money moved into savings (Investment, RESP) counts as saved, not spent.
export function savings(D) {
  const end = lastFull(), first = D.rows.reduce((m, r) => (r.ym < m ? r.ym : m), end), months = range(addM(end, -11), end).filter(m => m >= first);
  const data = months.map(m => {
    const r = D.rows.filter(x => x.ym === m), income = sum(r.filter(x => x.type === 'income').map(x => x.amt));
    const exp = r.filter(x => x.type === 'expense'), invested = sum(exp.filter(x => C.savings.test(x.cat)).map(x => x.amt)), spent = sum(exp.map(x => x.amt)) - invested;
    return { m, income, spent, invested, saved: income - spent, rate: income ? (income - spent) / income * 100 : null };
  });
  const tot = k => sum(data.map(d => d[k])), income = tot('income');
  if (!income) return panel('Savings rate', '<p class="hint">Add income rows to see how much you keep.</p>');
  const rate = tot('saved') / income * 100, last = data[data.length - 1], rated = data.filter(d => d.rate !== null);
  const best = rated.reduce((a, b) => (b.rate > a.rate ? b : a)), short = data.filter(d => d.saved < 0).length;
  const pct = v => (v === null ? '—' : Math.round(v) + '%');
  const k = (l, v, s, bad) => `<div><span>${l}</span><b class="${bad ? 'over' : ''}">${v}</b><small>${s}</small></div>`;
  const words = rate >= 0 ? `Over ${data.length} months you kept <b>${Math.round(rate)}¢ of every dollar</b> earned (${money(tot('saved'))}).` : `Over ${data.length} months you spent <b>${money(-tot('saved'))} more than you earned</b>.`;
  // bars above the line are saved, below the line are overspent
  const phone = innerWidth < 560, shown = phone ? data.slice(-6) : data, W = phone ? 360 : 720, H = 190, top = Math.max(10, ...rated.map(d => d.rate)), low = Math.max(-100, Math.min(0, ...rated.map(d => d.rate))), span = top - low, y = v => 14 + (H - 44) * (top - v) / span, slot = W / shown.length;
  const bars = shown.map((d, i) => {
    const v = d.rate === null ? 0 : Math.max(low, d.rate), x = i * slot + slot * .2, w = slot * .6;
    return `<rect x="${x}" y="${Math.min(y(v), y(0))}" width="${w}" height="${Math.abs(y(v) - y(0))}" rx="2" fill="${v < 0 ? C.expense : C.income}"><title>${mShort(d.m)} · ${pct(d.rate)} · saved ${money(d.saved)}</title></rect><text x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${esc(mShort(d.m).slice(0, 3))}</text><text x="${x + w / 2}" y="${v < 0 ? y(v) + 11 : y(v) - 4}" text-anchor="middle">${pct(d.rate)}</text>`;
  }).join('');
  return panel('Savings rate', `<div class="stats">${k(mShort(last.m), pct(last.rate), money(last.saved) + ' saved', last.saved < 0)}${k('Average', pct(rate), money(tot('saved') / data.length) + ' a month', rate < 0)}${k('Best month', pct(best.rate), mShort(best.m))}${k('Months overspent', short, 'of ' + data.length, short > 0)}</div>
    <p>${words}${tot('invested') ? ` ${money(tot('invested'))} of it went into investments.` : ''}</p>
    <svg class="rate" viewBox="0 0 ${W} ${H}" role="img" aria-label="Savings rate by month"><g font-size="11" fill="#94a3b8">${bars}</g><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#64748b"/></svg>${phone && data.length > 6 ? '<p class="hint">Chart shows the last 6 months.</p>' : ''}`);
}

// ---------- 12-month trend ----------
export function trend(D, S) {
  const spend = D.rows.filter(r => r.type === 'expense'), cats = [...new Set(spend.map(r => r.cat))].sort();
  if (!cats.length) return '';
  const cat = cats.includes(S.tcat) ? S.tcat : '', inCat = cat ? spend.filter(r => r.cat === cat) : spend;
  const subs = cat ? [...new Set(inCat.map(r => r.sub))].sort() : [], sub = subs.includes(S.tsub) ? S.tsub : '';
  const list = sub ? inCat.filter(r => r.sub === sub) : inCat;
  const months = range(addM(lastFull(), -11), lastFull()), by = {};
  list.forEach(r => { by[r.ym] = (by[r.ym] || 0) + r.amt; });
  const v = series(by, months), top = v.indexOf(Math.max(...v)), name = sub || cat || 'All expenses';
  const ctl = `<div class="ctl"><label>Category<select id="tcat">${opt('', 'All categories', !cat)}${cats.map(c => opt(c, c, c === cat)).join('')}</select></label><label>Sub-category<select id="tsub"${cat ? '' : ' disabled'}>${opt('', cat ? 'All sub-categories' : 'Pick a category first', !sub)}${subs.map(s => opt(s, s, s === sub)).join('')}</select></label></div>`;
  return panel('12-month trend', ctl + line({ labels: months.map(mShort), series: [{ name, color: C.expense, values: v }], fmt: money }) +
    `<p class="hint">Total ${money(sum(v))} · average ${money(sum(v) / 12)} a month · highest ${v[top] ? money(v[top]) + ' in ' + mShort(months[top]) : '—'}</p>`);
}

// ---------- yearly bill planner ----------
export function planner(D) {
  const long = D.rows.filter(r => r.freq !== 'monthly').map(r => (r.rec ? r : { ...r, rec: 'rec' }));
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const items = recurring(long).map(x => {
    let next = x.next; const step = x.freq === 'yearly' ? 12 : 3;
    while (next < today) next = new Date(next.getFullYear(), next.getMonth() + step, next.getDate());
    const monthsLeft = Math.max(1, (next.getFullYear() - now.getFullYear()) * 12 + next.getMonth() - now.getMonth());
    // share of the bill that should already be put away if you save evenly over its cycle
    const ready = x.amt * Math.max(0, step - monthsLeft) / step;
    return { ...x, next, monthsLeft, ready };
  }).sort((a, b) => a.next - b.next);
  if (!items.length) return panel('Yearly bill planner', '<p class="hint">In your sheet, set Frequency to Yearly or Quarterly on bills such as insurance, property tax and memberships. They will be planned here.</p>');
  const k = (l, v, s) => `<div><span>${l}</span><b>${v}</b><small>${s}</small></div>`;
  return panel('Yearly bill planner', `<div class="stats">${k('Set aside', money(sum(items.map(x => x.perMonth))), 'every month')}${k('Should be saved by now', money(sum(items.map(x => x.ready))), 'towards the next due dates')}${k('A year of these bills', money(sum(items.map(x => x.perMonth)) * 12), items.length + ' bill' + (items.length === 1 ? '' : 's'))}</div>
    <ul class="rows">${items.map(x => `<li><div><b>${esc(x.name)}</b><small>${esc(x.cat)} · ${x.freq} · due ${date(x.next)} (${x.monthsLeft} month${x.monthsLeft === 1 ? '' : 's'}) · set aside ${money(x.perMonth)} a month</small></div><span>${money(x.amt)}</span></li>`).join('')}</ul>`);
}
