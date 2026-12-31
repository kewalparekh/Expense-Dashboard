// Review endpoint: sets Category and Sub-category (or Type = Transfer) on rows you picked in the Review queue.
// A row is changed only if its date, description and amount still match what you saw.
const S = require('../lib/sheet');
const L = require('../lib/logic');

const column = i => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

async function update(s, body) {
  const items = (body.items || []).slice(0, 1000), tab = S.tab();
  const values = (await s.spreadsheets.values.get({ spreadsheetId: S.id(), range: S.q(tab), valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' })).data.values || [];
  const ix = L.cols((values[0] || []).map(x => String(x ?? '')));
  const transfer = body.type === 'Transfer', cat = String(body.cat || '').trim().slice(0, 100), sub = String(body.sub || '').trim().slice(0, 100);
  if (transfer && ix.type < 0) throw new Error('Your sheet needs a Type column for this.');
  if (!transfer && (!cat || !sub || ix.cat < 0 || ix.sub < 0)) throw new Error('A category, a sub-category and both columns in the sheet are needed.');
  const data = [], done = new Set();
  let skipped = 0;
  for (const it of items) {
    const n = Number(it.row), r = Number.isInteger(n) && n > 1 ? values[n - 1] : null;
    const amount = r ? Math.abs(typeof r[ix.amt] === 'number' ? r[ix.amt] : parseFloat(String(r[ix.amt]).replace(/[^0-9.]/g, ''))) : NaN;
    const same = r && !done.has(n) && L.iso(r[ix.date]) === it.date && Math.abs(amount - Math.abs(Number(it.amount))) < .005 && (ix.desc < 0 || L.norm(r[ix.desc]) === L.norm(it.desc));
    if (!same) { skipped++; continue; }
    done.add(n);
    const cell = (i, v) => data.push({ range: S.q(tab) + '!' + column(i) + n, values: [[v]] });
    if (transfer) cell(ix.type, 'Transfer'); else { cell(ix.cat, cat); cell(ix.sub, sub); }
  }
  // RAW: text is stored as typed and can never run as a formula
  if (data.length) await s.spreadsheets.values.batchUpdate({ spreadsheetId: S.id(), requestBody: { valueInputOption: 'RAW', data } });
  return { updated: done.size, skipped };
}

module.exports = async (req, res) => {
  if (!S.guard(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    res.status(200).json(await update(S.sheets(), body));
  } catch (e) {
    res.status(500).json({ error: 'Update failed: ' + ((e.errors && e.errors[0] && e.errors[0].message) || e.message) });
  }
};
