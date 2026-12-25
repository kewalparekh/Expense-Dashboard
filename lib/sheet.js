// Shared Google Sheets helpers for the API functions (not an endpoint itself).
const { google } = require('googleapis');
const crypto = require('crypto');

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Returns true when the access key is right; otherwise answers the request and returns false.
function guard(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const pass = process.env.DASHBOARD_PASSWORD;
  if (!pass) { res.status(500).json({ error: 'DASHBOARD_PASSWORD is not set in Vercel.' }); return false; }
  if (!same(req.headers['x-access-key'] || '', pass)) { res.status(401).json({ error: 'Wrong or missing access key.' }); return false; }
  return true;
}

function sheets() {
  const creds = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '');
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  return google.sheets({ version: 'v4', auth });
}
const id = () => (process.env.SHEET_ID || '').trim();
const tab = () => (process.env.SHEET_TAB || 'Transactions').trim();
const q = t => "'" + String(t).replace(/'/g, "''") + "'";

module.exports = { guard, sheets, id, tab, q };
