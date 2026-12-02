// Draws the dashboard. Change the layout here.
import { CONFIG } from './config.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n, d = 0) => n.toLocaleString(CONFIG.locale, { style: 'currency', currency: CONFIG.currency, minimumFractionDigits: d, maximumFractionDigits: d });
const lbl = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(CONFIG.locale, { month: 'short', year: '2-digit' });
const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;

export function view(app, { rows, extras }, S) {
  if (!rows.length) { app.innerHTML = '<div class="panel empty">No transactions found.</div>'; return; }
  const yms = [...new Set(rows.map(r => r.ym))].sort();
  const f = rows.filter(r => (!S.from || r.ym >= S.from) && (!S.to || r.ym <= S.to) && Object.entries(S.filters).every(([k, v]) => !v || r.x[k] === v));
  const k0 = r => S.group === 'category' ? r.cat : (r.x[S.group] || '(blank)');
  const k1 = r => S.group === 'category' ? r.sub : r.cat;
  let scope = f;
  if (S.l1 != null) scope = scope.filter(r => k0(r) === S.l1);
  if (S.l2 != null) scope = scope.filter(r => k1(r) === S.l2);

  const months = [];
  if (f.length) { const a = f.map(r => r.ym).sort(); let [y, m] = a[0].split('-').map(Number); const end = a[a.length - 1];
    for (;;) { const k = y + '-' + String(m).padStart(2, '0'); months.push(k); if (k >= end) break; if (++m > 12) { m = 1; y++; } } }
  const total = scope.reduce((s, r) => s + r.amt, 0), nm = Math.max(1, months.length);
  const byM = {}; scope.forEach(r => byM[r.ym] = (byM[r.ym] || 0) + r.amt);
  const top = Object.entries(byM).sort((a, b) => b[1] - a[1])[0];

  const gk = S.l2 != null ? () => 'Spending' : (S.l1 == null ? k0 : k1);
  const G = {}; scope.forEach(r => { const k = gk(r); (G[k] = G[k] || { t: 0, m: {} }); G[k].t += r.amt; G[k].m[r.ym] = (G[k].m[r.ym] || 0) + r.amt; });
  const ord = Object.keys(G).sort((a, b) => G[b].t - G[a].t);
  const col = {}; ord.forEach((k, i) => col[k] = CONFIG.colors[Math.min(i, CONFIG.colors.length - 1)]);

  // chart (labels thin out on narrow screens)
  const W = 720, H = 230, pb = 24, n = months.length, bw = (W - 10) / Math.max(n, 1);
  const max = Math.max(1, ...months.map(m => scope.filter(r => r.ym === m).reduce((s, r) => s + r.amt, 0)));
  const step = Math.ceil(n / (innerWidth < 560 ? 5 : 12));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly spending">`;
  months.forEach((m, i) => { let y = H - pb; const x = 5 + i * bw;
    ord.forEach(k => { const v = Math.max(0, G[k].m[m] || 0), h = v / max * (H - pb - 10); if (h <= 0) return; y -= h;
      svg += `<rect x="${x + bw * .15}" y="${y}" width="${bw * .7}" height="${h}" fill="${col[k]}"><title>${esc(k)} · ${lbl(m)} · ${money(v)}</title></rect>`; });
    if (i % step === 0) svg += `<text x="${x + bw / 2}" y="${H - 7}" text-anchor="middle" font-size="${innerWidth < 560 ? 15 : 11}" fill="var(--mute)">${lbl(m)}</text>`; });
  svg += '</svg>';
  const legend = ord.slice(0, CONFIG.maxLegend).map(k => `<span><i class="sw" style="background:${col[k]}"></i>${esc(k)}</span>`).join('');

  const crumb = `<p class="crumb"><a data-up="0">All spending</a>` + (S.l1 != null ? ` › ${S.l2 != null ? `<a data-up="1">${esc(S.l1)}</a>` : esc(S.l1)}` : '') + (S.l2 != null ? ` › ${esc(S.l2)}` : '') + '</p>';
  const gl = S.l1 == null ? (S.group === 'category' ? 'Category' : S.group) : (S.group === 'category' ? 'Sub-category' : 'Category');
  const table = S.l2 != null ? '' : `<div class="panel"><table><thead><tr><th>${esc(gl)}</th><th class="n">Total</th><th class="n hide-s">Avg / month</th><th class="hide-s">Share</th></tr></thead><tbody>` +
    ord.map(k => `<tr class="go" data-k="${esc(k)}" tabindex="0"><td><i class="sw" style="background:${col[k]}"></i>${esc(k)}</td><td class="n">${money(G[k].t)}</td><td class="n hide-s">${money(G[k].t / nm)}</td><td class="hide-s"><div class="sh"><i style="width:${Math.max(0, G[k].t / total * 100)}%"></i></div></td></tr>`).join('') + '</tbody></table></div>';
  const tx = S.l1 == null ? '' : `<div class="panel"><h2>Transactions</h2><table><tbody>` +
    scope.slice().sort((a, b) => b.d - a.d).slice(0, 100).map(r => `<tr><td>${r.d.toLocaleDateString(CONFIG.locale)}</td><td>${esc(r.desc)}<br>${[r.cat, r.sub, ...Object.values(r.x)].filter(v => v && v !== '(no sub-category)').map(v => `<span class="tag">${esc(v)}</span>`).join('')}</td><td class="n">${money(r.amt, 2)}</td></tr>`).join('') +
    `</tbody></table>${scope.length > 100 ? `<p class="st">Showing the latest 100 of ${scope.length}.</p>` : ''}</div>`;

  const fl = extras.map(h => { const vals = [...new Set(rows.map(r => r.x[h]).filter(Boolean))].sort();
    return vals.length && vals.length <= 40 ? `<label>${esc(h)}<select data-f="${esc(h)}">${opt('', 'All', !S.filters[h])}${vals.map(v => opt(v, v, S.filters[h] === v)).join('')}</select></label>` : ''; }).join('');
  const ctl = `<div class="ctl"><label>From<select id="from">${yms.map(m => opt(m, lbl(m), m === S.from)).join('')}</select></label>
    <label>To<select id="to">${yms.map(m => opt(m, lbl(m), m === S.to)).join('')}</select></label>
    <label>Group by<select id="grp">${opt('category', 'Category', S.group === 'category')}${extras.map(h => opt(h, h, S.group === h)).join('')}</select></label>${fl}</div>`;

  app.innerHTML = ctl + `<div class="stats"><div class="stat"><b>${money(total)}</b><span>Total spent</span></div><div class="stat"><b>${money(total / nm)}</b><span>Average per month (${nm} mo)</span></div><div class="stat"><b>${scope.length}</b><span>Transactions</span></div><div class="stat"><b>${top ? money(top[1]) : '—'}</b><span>Highest month${top ? ' · ' + lbl(top[0]) : ''}</span></div></div>` +
    (f.length ? `<div class="panel">${crumb}${svg}<div class="leg">${legend}${ord.length > CONFIG.maxLegend ? '<span>+ more in the table</span>' : ''}</div></div>${table}${tx}` : '<div class="panel empty">No transactions in this range.</div>');
}
