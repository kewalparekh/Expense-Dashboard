// Asks Claude to categorise transactions the Rules tab did not recognise.
const L = require('./logic');

const SYSTEM = 'You sort bank transactions into the categories of a personal expense spreadsheet. Reply with a JSON array only, no other text.';

function prompt(items, cats, instructions) {
  const catLines = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 150).map(e => e[0]).join('\n') || '(none yet)';
  return `Existing categories in the sheet (type | category | subcategory), most used first:
${catLines}

The user's own instructions:
${instructions || '(none)'}

Return one object per transaction: {"i":number,"type":"expense|income|transfer","category":string,"subcategory":string,"recurring":"Subscription|Recurring|","confident":boolean}
- Prefer the existing categories and subcategories above, spelled exactly the same.
- Use type "transfer" for credit card payments and moves between the user's own accounts.
- Use recurring "Subscription" for streaming, app and gym memberships, and "Recurring" for rent, insurance, utilities and loans. Otherwise use "".
- If you are unsure, leave category empty and set confident to false. Never change amounts or dates.

Transactions (i | date | amount | current type | description):
${items.map(t => [t.i, t.date, t.amount, t.type, t.desc].join(' | ')).join('\n')}`;
}

async function ask(items, cats, instructions) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5', max_tokens: 4096, system: SYSTEM, messages: [{ role: 'user', content: prompt(items, cats, instructions) }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Anthropic API error ' + r.status);
  return L.jsonArray((j.content || []).map(b => b.text || '').join(''));
}

// items: [{i, date, amount, type, desc}] -> { [i]: {type, category, subcategory, recurring, confident} }
async function categorise(items, cats, instructions) {
  const batches = []; for (let k = 0; k < items.length; k += 50) batches.push(items.slice(k, k + 50));
  const parts = await Promise.all(batches.slice(0, 20).map(b => ask(b, cats, instructions)));
  const out = {}; parts.flat().forEach(x => { if (x && Number.isInteger(x.i)) out[x.i] = x; });
  return out;
}
module.exports = { categorise };
