// Wires everything together: login, loading, filters, drill-down.
import { CONFIG } from './config.js';
import { getKey, setKey, clearKey, fetchValues } from './api.js';
import { parse, sampleValues } from './parse.js';
import { view } from './render.js';

const $ = s => document.querySelector(s);
const app = $('#app');
let data = { rows: [], extras: [] }, S = {};
const say = (m, err) => { const s = $('#status'); s.textContent = m; s.className = 'st' + (err ? ' err' : ''); };
const draw = () => view(app, data, S);

function reset() {
  S = { from: '', to: '', group: 'category', l1: null, l2: null, filters: {} };
  const yms = [...new Set(data.rows.map(r => r.ym))].sort();
  if (yms.length) { S.from = yms[Math.max(0, yms.length - CONFIG.defaultMonths)]; S.to = yms[yms.length - 1]; }
}
function gate(msg) { $('#gate').hidden = false; $('#gateMsg').textContent = msg || ''; $('#key').focus(); }

async function load() {
  if (new URLSearchParams(location.search).has('sample')) { data = parse(sampleValues()); reset(); say('Sample data. Remove ?sample from the address to see your own.'); return draw(); }
  if (!getKey()) return gate();
  say('Loading…');
  try {
    data = parse(await fetchValues()); reset(); draw();
    say(`${data.rows.length} transactions · updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  } catch (e) {
    if (e.code === 401) { clearKey(); gate('Wrong access key.'); say(''); } else say(e.message, 1);
  }
}

$('#gateForm').addEventListener('submit', e => { e.preventDefault(); setKey($('#key').value.trim()); $('#key').value = ''; $('#gate').hidden = true; load(); });
$('#refresh').onclick = load;
$('#lock').onclick = () => { clearKey(); data = { rows: [], extras: [] }; app.innerHTML = ''; say(''); gate(); };

document.addEventListener('click', e => {
  const up = e.target.closest('[data-up]');
  if (up) { if (up.dataset.up === '0') S.l1 = S.l2 = null; else S.l2 = null; return draw(); }
  const tr = e.target.closest('tr.go');
  if (tr) { if (S.l1 == null) S.l1 = tr.dataset.k; else S.l2 = tr.dataset.k; draw(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr.go')) e.target.click(); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'from') S.from = t.value; else if (t.id === 'to') S.to = t.value;
  else if (t.id === 'grp') { S.group = t.value; S.l1 = S.l2 = null; }
  else if (t.dataset.f) { S.filters[t.dataset.f] = t.value; S.l1 = S.l2 = null; } else return;
  draw();
});
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => data.rows.length && draw(), 200); });

load();
