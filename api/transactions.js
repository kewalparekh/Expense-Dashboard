// Reads your Google Sheet and returns the raw rows as JSON.
// Runs on Vercel's servers, so the Google key never reaches the browser.
const { google } = require('googleapis');
const crypto = require('crypto');

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pass = process.env.DASHBOARD_PASSWORD;
  if (!pass) return res.status(500).json({ error: 'DASHBOARD_PASSWORD is not set in Vercel.' });
  if (!same(req.headers['x-access-key'] || '', pass)) return res.status(401).json({ error: 'Wrong or missing access key.' });
  try {
    const creds = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '');
    const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
    const sheets = google.sheets({ version: 'v4', auth });
    const tab = (process.env.SHEET_TAB || 'Transactions').trim();
    const r = await sheets.spreadsheets.values.get({
      spreadsheetId: (process.env.SHEET_ID || '').trim(),
      range: "'" + tab.replace(/'/g, "''") + "'",
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER'
    });
    res.status(200).json({ values: r.data.values || [] });
  } catch (e) {
    res.status(500).json({ error: 'Could not read the sheet: ' + ((e.errors && e.errors[0] && e.errors[0].message) || e.message) });
  }
};
