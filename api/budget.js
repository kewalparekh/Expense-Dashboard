// Budget endpoint. GET: saved budgets. POST {month, rows}: replaces that month in the "Budget" tab (made on first save).
// Needs the service account to be an Editor of the sheet. The Transactions tab is never touched.
const S = require('../lib/sheet');
const L = require('../lib/logic');

const TAB = 'Budget', HEAD = ['Month', 'Type', 'Category', 'Subcategory', 'Amount'];

async function find(s) {
  const r = await s.spreadsheets.get({ spreadsheetId: S.id(), fields: 'sheets.properties' });
  return (r.data.sheets || []).map(x => x.properties).find(p => p.title === TAB);
}
async function read(s) {
  const v = (await s.spreadsheets.values.get({ spreadsheetId: S.id(), range: S.q(TAB), valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' })).data.values || [];
  if (v.length && HEAD.some((h, i) => L.norm(v[0][i]) !== h.toLowerCase())) throw new Error('The "Budget" tab has different headers. Rename that tab, then save again.');
  return v;
}
const monthOf = v => (typeof v === 'number' ? L.iso(v).slice(0, 7) : String(v || '').trim());
const toRow = r => ({ month: monthOf(r[0]), type: r[1] === 'income' ? 'income' : 'expense', cat: String(r[2] ?? ''), sub: String(r[3] ?? ''), amount: Number(r[4]) || 0 });

async function save(s, body) {
  const month = String(body.month || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Bad month.');
  const rows = (body.rows || []).slice(0, 1000).map(r => [month, r.type === 'income' ? 'income' : 'expense', String(r.cat || '').slice(0, 100), String(r.sub || '').slice(0, 100), Math.max(0, Number(r.amount) || 0)]);
  if (!rows.length) throw new Error('Nothing to save.');
  let tab = await find(s);
  if (!tab) {
    const r = await s.spreadsheets.batchUpdate({ spreadsheetId: S.id(), requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] } });
    tab = r.data.replies[0].addSheet.properties;
  }
  const old = await read(s), keep = old.slice(1).filter(r => r.length && monthOf(r[0]) !== month);
  const values = [HEAD, ...keep, ...rows];
  while (values.length < old.length) values.push(['', '', '', '', '']); // blank out left-over lines in the same write
  const have = tab.gridProperties.rowCount;
  if (values.length > have) await s.spreadsheets.batchUpdate({ spreadsheetId: S.id(), requestBody: { requests: [{ appendDimension: { sheetId: tab.sheetId, dimension: 'ROWS', length: values.length - have + 200 } }] } });
  // RAW: text is stored as typed and can never run as a formula
  await s.spreadsheets.values.update({ spreadsheetId: S.id(), range: S.q(TAB) + '!A1', valueInputOption: 'RAW', requestBody: { values } });
  return { saved: rows.length };
}

module.exports = async (req, res) => {
  if (!S.guard(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST.' });
  try {
    const s = S.sheets();
    if (req.method === 'GET') {
      const rows = (await find(s)) ? (await read(s)).slice(1).filter(r => r.length && r[0] !== '').map(toRow) : [];
      return res.status(200).json({ rows });
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    res.status(200).json(await save(s, body));
  } catch (e) {
    res.status(500).json({ error: 'Budget failed: ' + ((e.errors && e.errors[0] && e.errors[0].message) || e.message) });
  }
};
