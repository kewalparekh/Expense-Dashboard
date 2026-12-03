// The four pages: Overview, Income, Expenses, Upcoming. Change the layout here.
import { CONFIG as C } from './config.js';
import { addM, range, lastFull, ymOf, monthly, series, avg, roll, recurring, upcoming, forecast, sumBy } from './calc.js';
import { line, bars, donut } from './charts.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n, d = 0) => n.toLocaleString(C.locale, { style: 'currency', currency: C.currency, minimumFractionDigits: d, maximumFractionDigits: d });
const mShort = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(C.locale, { month: 'short', year: '2-digit' });
const mLong = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(C.locale, { month: 'long', year: 'numeric' });
const day = d => d.toLocaleDateString(C.locale, { month: 'short', day: 'numeric' });
const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
const kpi = (l, v, s, col) => `<div class="kpi"><span>${l}</span><b${col ? ` style="color:${col}"` : ''}>${v}</b><small>${s || ''}</small></div>`;
const panel = (t, b) => `<section class="panel"><h2>${t}</h2>${b}</section>`;

const monthSelect = (D, S) => `<select id="month" aria-label="Month">${D.months.map(m => opt(m, mLong(m), m === S.month)).join('')}</select>`;

function breakdown(items, total, label, clickable) {
  items = items.map((it, i) => ({ ...it, color: C.colors[Math.min(i, C.colors.length - 1)] }));
  const tbl = `<table>` + items.map(it => `<tr${clickable ? ` class="go" data-k="${esc(it.k)}" tabindex="0"` : ''}><td><i class="sw" style="background:${it.color}"></i>${esc(it.k)}</td><td class="n">${money(it.v)}</td><td class="n" style="color:var(--mute)">${total ? Math.round(it.v / total * 100) : 0}%</td></tr>`).join('') + '</table>';
  return `<div class="split">${donut(items, total, money, label)}${tbl}</div>`;
}

function overview(D) {
  const { rows } = D, end = lastFull(), inc = monthly(rows, 'income'), exp = monthly(rows, 'expense');
  const m12 = range(addM(end, -11), end), ext = range(addM(end, -25), end), m24 = ext.slice(2);
  const big = rows.filter(r => r.type === 'expense' && r.ym === end).sort((a, b) => b.amt - a.amt)[0], fc = forecast(rows, inc);
  const k = '<div class="kpis">' + kpi('Avg income / month', money(avg(inc, 12)), 'last 12 months', C.income) + kpi('Avg expenses / month', money(avg(exp, 12)), 'last 12 months', C.expense) +
    kpi('Biggest bill · ' + mShort(end), big ? money(big.amt) : '—', big ? esc(big.desc || big.sub || big.cat) : 'no data') +
    kpi('Forecast income', money(fc.income), 'next month', C.income) + kpi('Forecast expenses', money(fc.expense), 'next month', C.expense) + '</div>';
  const two = (m, a, b) => [{ name: 'Income', color: C.income, values: a }, { name: 'Expenses', color: C.expense, values: b }];
  return k + panel('Monthly income and expenses', line({ labels: m12.map(mShort), series: two(m12, series(inc, m12), series(exp, m12)), fmt: money })) +
    panel('3-month average · last 24 months', line({ labels: m24.map(mShort), series: two(m24, roll(series(inc, ext)).slice(2), roll(series(exp, ext)).slice(2)), fmt: money }));
}

function income(D, S) {
  const { rows } = D, end = lastFull(), inc = monthly(rows, 'income'), ext = range(addM(end, -25), end), m24 = ext.slice(2);
  if (!Object.keys(inc).length) return panel('Income', '<p class="hint">No income yet. Add rows with Type = Income (Category = the source, such as Salary).</p>');
  const best = Object.entries(inc).sort((a, b) => b[1] - a[1])[0];
  const k = '<div class="kpis">' + kpi('Avg income / month', money(avg(inc, 12)), 'last 12 months', C.income) + kpi('Best month', money(best[1]), mLong(best[0])) + kpi(mShort(S.month), money(inc[S.month] || 0), 'selected month', C.income) + '</div>';
  const l = line({ labels: m24.map(mShort), series: [{ name: 'Income', color: C.income, values: series(inc, m24) }, { name: '3-month average', color: '#94a3b8', values: roll(series(inc, ext)).slice(2) }], fmt: money });
  const T = sumBy(rows.filter(r => r.type === 'income' && r.ym === S.month), r => r.cat), items = Object.keys(T).sort((a, b) => T[b] - T[a]).map(k => ({ k, v: T[k] }));
  const total = items.reduce((s, i) => s + i.v, 0);
  return `<div class="ctl">${monthSelect(D, S)}</div>` + k + panel('Monthly income', l) + panel('Income by source · ' + mLong(S.month), items.length ? breakdown(items, total, 'income', false) : '<p class="hint">No income in this month.</p>');
}

function listPanel(title, items, hint) {
  const tot = items.reduce((s, x) => s + x.perMonth, 0);
  return panel(title + (items.length ? `<em>${money(tot)} / month</em>` : ''), items.length ?
    '<ul class="rows">' + items.map(x => `<li><div><b>${esc(x.name)}</b><small>${esc(x.cat)} · ${x.freq} · next ${day(x.next)}</small></div><span>${money(x.amt, 2)}</span></li>`).join('') + '</ul>' : `<p class="hint">${hint}</p>`);
}

function utilities(rows) {
  const ex = rows.filter(r => r.type === 'expense' && C.utilities.category.test(r.cat));
  if (!ex.length) return panel('Gas and electricity', '<p class="hint">Use Category = Utilities with Subcategory = Gas or Electricity to see this chart.</p>');
  const years = [...new Set(ex.map(r => r.d.getFullYear()))].sort().slice(-3), cols = C.yearColors.slice(-years.length);
  const labels = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(C.locale, { month: 'short' }));
  return C.utilities.items.map(it => {
    const rs = ex.filter(r => it.re.test(r.sub) || it.re.test(r.desc));
    const s = years.map((y, j) => ({ name: String(y), color: cols[j], values: labels.map((_, m) => rs.filter(r => r.d.getFullYear() === y && r.d.getMonth() === m).reduce((a, r) => a + r.amt, 0)) }));
    return panel(it.name + ' by month', bars({ labels, series: s, fmt: money }));
  }).join('');
}

function expenses(D, S) {
  const { rows, extras } = D, k0 = r => S.group === 'category' ? r.cat : (r.x[S.group] || '(blank)'), k1 = r => S.group === 'category' ? r.sub : r.cat;
  let sc = rows.filter(r => r.type === 'expense' && r.ym === S.month);
  if (S.l1 != null) sc = sc.filter(r => k0(r) === S.l1);
  const T = sumBy(sc, S.l1 == null ? k0 : k1), items = Object.keys(T).sort((a, b) => T[b] - T[a]).map(k => ({ k, v: T[k] })), total = items.reduce((s, i) => s + i.v, 0);
  const ctl = `<div class="ctl">${monthSelect(D, S)}<select id="grp" aria-label="Group by">${opt('category', 'By category', S.group === 'category')}${extras.map(h => opt(h, 'By ' + h, S.group === h)).join('')}</select></div>`;
  const crumb = S.l1 != null ? `<p class="crumb"><a data-up="1">All</a> › ${esc(S.l1)}</p>` : '';
  const pie = panel('Expenses · ' + mLong(S.month), crumb + (items.length ? breakdown(items, total, 'spent', S.l1 == null) : '<p class="hint">No expenses in this month.</p>'));
  const tx = S.l1 == null ? '' : panel('Transactions', '<table>' + sc.slice().sort((a, b) => b.d - a.d).slice(0, 100).map(r => `<tr><td>${day(r.d)}</td><td>${esc(r.desc)}<br>${[r.cat, r.sub, ...Object.values(r.x)].filter(v => v && v !== '(no sub-category)').map(v => `<span class="tag">${esc(v)}</span>`).join('')}</td><td class="n">${money(r.amt, 2)}</td></tr>`).join('') + '</table>');
  const rec = recurring(rows);
  return ctl + pie + tx + listPanel('Subscriptions', rec.filter(x => x.rec === 'sub'), 'Mark rows as Subscription in the Recurring column.') +
    listPanel('Recurring expenses', rec.filter(x => x.rec === 'rec'), 'Mark rows as Recurring in the Recurring column.') + utilities(rows);
}

function upcomingPage(D, S) {
  const all = recurring(D.rows), now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const months = range(ymOf(now), addM(ymOf(now), 11)), ym = months.includes(S.cal) ? S.cal : months[0];
  const ctl = `<div class="ctl"><select id="calMonth" aria-label="Month">${months.map(m => opt(m, mLong(m), m === ym)).join('')}</select></div>`;
  if (!all.length) return ctl + panel('Upcoming recurring expenses', '<p class="hint">Mark rows as Recurring or Subscription in the Recurring column to see them here.</p>');

  const first = new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1), lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const items = upcoming(all, first < today ? today : first, lastDay), total = items.reduce((s, x) => s + x.amt, 0), next = items[0];
  const byDay = {};
  items.forEach(x => { const n = x.date.getDate(); byDay[n] = byDay[n] || []; byDay[n].push(x); });

  const k = '<div class="kpis">' + kpi('Due in ' + mShort(ym), money(total), `${items.length} charge${items.length === 1 ? '' : 's'}`, C.expense) +
    kpi('Next due', next ? day(next.date) : '—', next ? esc(next.name) : 'nothing due this month') +
    kpi('Monthly equivalent', money(all.reduce((s, x) => s + x.perMonth, 0)), 'all recurring items') + '</div>';

  const heads = Array.from({ length: 7 }, (_, i) => `<div class="cal-h">${new Date(2024, 0, 7 + i).toLocaleDateString(C.locale, { weekday: 'short' })}</div>`).join('');
  const blanks = '<div class="cal-d empty" aria-hidden="true"></div>'.repeat(first.getDay());
  const days = Array.from({ length: lastDay.getDate() }, (_, i) => {
    const n = i + 1, list = byDay[n] || [], sum = list.reduce((s, x) => s + x.amt, 0), isToday = +new Date(first.getFullYear(), first.getMonth(), n) === +today;
    const detail = list.length ? `<i class="cal-dot"></i><b class="cal-amt">${money(sum)}</b>` + list.slice(0, 2).map(x => `<span class="cal-chip">${esc(x.name)}</span>`).join('') + (list.length > 2 ? `<span class="cal-chip">+${list.length - 2} more</span>` : '') : '';
    return `<div class="cal-d${list.length ? ' has' : ''}${isToday ? ' today' : ''}"><span class="cal-n">${n}</span>${detail}</div>`;
  }).join('');

  const agenda = items.length ? '<ul class="rows">' + items.map(x => `<li><div><b>${esc(x.name)}</b><small>${day(x.date)} · ${esc(x.cat)} · ${x.freq}</small></div><span>${money(x.amt, 2)}</span></li>`).join('') + '</ul>' : `<p class="hint">Nothing recurring is due in ${mLong(ym)}.</p>`;

  return ctl + k + panel('Calendar · ' + mLong(ym), `<div class="cal">${heads}${blanks}${days}</div>`) + panel('Coming up', agenda);
}

export function view(app, D, S) {
  if (!D.rows.length) { app.innerHTML = '<section class="panel"><p class="hint">No transactions found.</p></section>'; return; }
  app.innerHTML = { overview, income, expenses, upcoming: upcomingPage }[S.page](D, S);
}
