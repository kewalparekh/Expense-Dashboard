// Wires everything together: login, loading, page switching, month and drill-down.
import { getKey, setKey, clearKey, fetchValues } from './api.js';
import { parse, sampleValues } from './parse.js';
import { lastFull } from './calc.js';
import { view } from './render.js';
import { mount } from './importer.js';
import { mountBudget, resetBudget } from './budget.js';
import { mountReview } from './review.js';

const $ = s => document.querySelector(s);
const app = $('#app');
let D = { rows: [], extras: [], months: [] }, S = { page: 'overview', month: '', from: '', to: '', group: 'category', l1: null };
const say = (m, err) => { const s = $('#status'); s.textContent = m; s.className = 'st' + (err ? ' err' : ''); };
function draw() {
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === S.page));
  if (S.page === 'import') mount(app, D, { reload: load });
  else if (S.page === 'budget') mountBudget(app, D);
  else if (S.page === 'review') mountReview(app, D, { reload: load });
  else view(app, D, S, () => { if (S.page === 'overview') view(app, D, S); });
}
function setData(d) {
  D = { ...d, months: [...new Set(d.rows.map(r => r.ym))].sort().reverse() };
  const lf = lastFull(); S.month = D.months.includes(lf) ? lf : (D.months[0] || ''); S.from = S.to = S.month; S.group = 'category'; S.l1 = null;
}
function gate(msg) { $('#gate').hidden = false; $('#gateMsg').textContent = msg || ''; $('#key').focus(); }

async function load() {
  if (new URLSearchParams(location.search).has('sample')) { setData(parse(sampleValues())); say('Sample data. Remove ?sample from the address to see your own.'); return draw(); }
  if (!getKey()) return gate();
  resetBudget();
  say('Loading…');
  try {
    setData(parse(await fetchValues())); draw();
    say(`${D.rows.length} transactions · updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  } catch (e) {
    if (e.code === 401) { clearKey(); gate('Wrong access key.'); say(''); } else say(e.message, 1);
  }
}

$('#gateForm').addEventListener('submit', e => { e.preventDefault(); setKey($('#key').value.trim()); $('#key').value = ''; $('#gate').hidden = true; load(); });
$('#refresh').onclick = load;
$('#lock').onclick = () => { clearKey(); resetBudget(); D = { rows: [], extras: [], months: [] }; app.innerHTML = ''; say(''); gate(); };

document.addEventListener('click', e => {
  const nav = e.target.closest('#nav button, [data-goto]');
  if (nav) { S.page = nav.dataset.page || nav.dataset.goto; S.l1 = null; scrollTo(0, 0); return draw(); }
  if (e.target.closest('[data-up]')) { S.l1 = null; return draw(); }
  const k = e.target.closest('[data-k]');
  if (k && k.closest('[data-drill]')) { S.l1 = k.dataset.k; draw(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr.go')) e.target.click(); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'month') { S.month = t.value; S.l1 = null; } else if (t.id === 'from' || t.id === 'to') { S[t.id] = t.value; S.l1 = null; } else if (t.id === 'grp') { S.group = t.value; S.l1 = null; } else if (t.id === 'tcat') { S.tcat = t.value; S.tsub = ''; } else if (t.id === 'tsub') { S.tsub = t.value; } else if (t.id === 'calMonth') { S.cal = t.value; } else return;
  draw();
});
// redraw only when the width changes, so opening a phone keyboard does not reset what you are typing
let rt, wide = innerWidth;
addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (innerWidth !== wide && D.rows.length) { wide = innerWidth; draw(); } }, 200); });

load();
