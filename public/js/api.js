// Talks to /api/transactions and /api/import. The access key is kept in this browser only.
const K = 'dashKey';
export const getKey = () => { try { return localStorage.getItem(K) || ''; } catch (e) { return ''; } };
export const setKey = v => { try { localStorage.setItem(K, v); } catch (e) {} };
export const clearKey = () => { try { localStorage.removeItem(K); } catch (e) {} };

async function call(url, opts) {
  const res = await fetch(url, opts);
  let body = {};
  try { body = await res.json(); } catch (e) {}
  if (!res.ok) { const err = new Error(body.error || 'Request failed (' + res.status + ')'); err.code = res.status; throw err; }
  return body;
}

export async function fetchValues() {
  return (await call('/api/transactions', { headers: { 'x-access-key': getKey() } })).values;
}

export const postImport = body => call('/api/import', { method: 'POST', headers: { 'content-type': 'application/json', 'x-access-key': getKey() }, body: JSON.stringify(body) });

export const fetchBudget = async () => (await call('/api/budget', { headers: { 'x-access-key': getKey() } })).rows;
export const postBudget = body => call('/api/budget', { method: 'POST', headers: { 'content-type': 'application/json', 'x-access-key': getKey() }, body: JSON.stringify(body) });
export const postReview = body => call('/api/review', { method: 'POST', headers: { 'content-type': 'application/json', 'x-access-key': getKey() }, body: JSON.stringify(body) });
