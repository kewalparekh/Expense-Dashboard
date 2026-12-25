// Import endpoint. action "prepare": suggests categories and flags duplicates. action "commit": adds rows to the sheet.
// Needs the service account to be an Editor of the sheet. ANTHROPIC_API_KEY is optional (rules still work without it).
const S = require('../lib/sheet');
const L = require('../lib/logic');
const { categorise } = require('../lib/ai');

const get = async (s, range, raw) => (await s.spreadsheets.values.get({ spreadsheetId: S.id(), range, ...(raw ? { valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' } : {}) })).data.values || [];
const optional = async (s, name) => { try { return await get(s, S.q(name)); } catch (e) { return null; } };

async function prepare(body) {
  const s = S.sheets(), notes = [];
  const ex = L.existing(await get(s, S.q(S.tab()), true));
  const rv = await optional(s, 'Rules'), iv = await optional(s, 'Instructions');
  if (rv === null) notes.push('No "Rules" tab found, so only Claude suggested categories.');
  const rules = L.rules(rv || []), left = { ...ex.counts }, rows = [];
  for (const r of (body.rows || []).slice(0, 1500)) {
    const date = L.iso(r.date), amount = Math.abs(Number(r.amount));
    if (!date || !amount) continue;
    const desc = String(r.desc || '').trim().slice(0, 200), k = L.key(date, amount, desc), dup = (left[k] || 0) > 0;
    if (dup) left[k]--;
    const row = { date, desc, amount, type: r.type === 'income' ? 'income' : 'expense', cat: '', sub: '', rec: '', freq: 'Monthly', source: '', review: false, duplicate: dup };
    const m = L.matchRule(rules, desc);
    if (m) { if (m.type) row.type = m.type; row.cat = m.cat; row.sub = m.sub; row.rec = m.rec; row.freq = m.freq || 'Monthly'; row.source = 'rule'; }
    rows.push(row);
  }
  const need = rows.map((r, i) => ({ i, date: r.date, amount: r.amount, type: r.type, desc: r.desc })).filter(t => !rows[t.i].duplicate && !rows[t.i].cat && rows[t.i].type !== 'transfer');
  const ai = Boolean(process.env.ANTHROPIC_API_KEY);
  if (need.length && ai) {
    try {
      const res = await categorise(need, ex.cats, (iv || []).map(r => (r || []).join(' ')).filter(Boolean).join('\n'));
      for (const t of need) {
        const x = res[t.i], row = rows[t.i];
        if (!x) { row.review = true; continue; }
        row.type = ['expense', 'income', 'transfer'].includes(x.type) ? x.type : row.type;
        row.cat = String(x.category || '').trim(); row.sub = String(x.subcategory || '').trim();
        row.rec = L.recOf(x.recurring); row.source = 'ai'; row.review = x.confident === false || !row.cat;
      }
    } catch (e) { notes.push('Claude could not categorise: ' + e.message); need.forEach(t => rows[t.i].review = true); }
  } else if (need.length) {
    notes.push('ANTHROPIC_API_KEY is not set in Vercel, so rows not matched by your Rules need a category from you.');
    need.forEach(t => rows[t.i].review = true);
  }
  return { rows, notes, ai };
}

async function commit(body) {
  const s = S.sheets(), tab = S.tab();
  const H = ((await get(s, S.q(tab) + '!1:1'))[0] || []).map(x => String(x));
  const ix = L.cols(H);
  if (ix.date < 0 || ix.amt < 0 || ix.cat < 0) throw new Error('Row 1 of the sheet needs Date, Amount and Category headers.');
  const rows = (body.rows || []).filter(r => L.iso(r.date) && Number(r.amount) > 0).slice(0, 1500);
  if (!rows.length) throw new Error('Nothing to add.');
  if (ix.type < 0 && rows.some(r => r.type !== 'expense')) throw new Error('Add a "Type" column to the sheet before importing income or transfers.');
  const values = rows.map(r => L.aligned(H, ix, { ...r, date: L.iso(r.date), type: ['expense', 'income', 'transfer'].includes(r.type) ? r.type : 'expense' }));
  await s.spreadsheets.values.append({ spreadsheetId: S.id(), range: S.q(tab) + '!A1', valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS', requestBody: { values } });
  return { added: values.length };
}

module.exports = async (req, res) => {
  if (!S.guard(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (body.action === 'prepare') return res.status(200).json(await prepare(body));
    if (body.action === 'commit') return res.status(200).json(await commit(body));
    res.status(400).json({ error: 'Unknown action.' });
  } catch (e) {
    res.status(500).json({ error: 'Import failed: ' + ((e.errors && e.errors[0] && e.errors[0].message) || e.message) });
  }
};
