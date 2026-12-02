// Talks to /api/transactions. The access key is kept in this browser only.
const K = 'dashKey';
export const getKey = () => { try { return localStorage.getItem(K) || ''; } catch (e) { return ''; } };
export const setKey = v => { try { localStorage.setItem(K, v); } catch (e) {} };
export const clearKey = () => { try { localStorage.removeItem(K); } catch (e) {} };

export async function fetchValues() {
  const res = await fetch('/api/transactions', { headers: { 'x-access-key': getKey() } });
  let body = {};
  try { body = await res.json(); } catch (e) {}
  if (!res.ok) { const err = new Error(body.error || 'Request failed (' + res.status + ')'); err.code = res.status; throw err; }
  return body.values;
}
