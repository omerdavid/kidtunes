// Checks a "Sign in with Google" token: signed by Google, made for this app, not expired, and the right person.
import { createPublicKey, verify } from 'node:crypto';

export function managerCheck({ clientId, email, fetchImpl = fetch, now = Date.now }) {
  let keys = new Map(), keysAt = -Infinity;
  async function keyFor(kid) {
    const age = now() - keysAt;
    // Google changes its keys now and then. Unknown ids are looked up at most once a minute.
    if (age > 3600000 || (!keys.has(kid) && age > 60000)) {
      const res = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`google keys ${res.status}`);
      keys = new Map((await res.json()).keys.map(k => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
      keysAt = now();
    }
    return keys.get(kid);
  }
  // 'ok', 'signin' (missing, forged or expired token) or 'stranger' (a real Google account, but not the manager).
  return async function check(token) {
    const parts = (token || '').split('.');
    if (parts.length !== 3) return 'signin';
    let head, body;
    try { [head, body] = parts.slice(0, 2).map(p => JSON.parse(Buffer.from(p, 'base64url'))); } catch { return 'signin'; }
    if (head?.alg !== 'RS256' || typeof head.kid !== 'string') return 'signin';
    const key = await keyFor(head.kid);
    if (!key || !verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))) return 'signin';
    const issuers = ['https://accounts.google.com', 'accounts.google.com'];
    if (!issuers.includes(body.iss) || body.aud !== clientId || !(body.exp * 1000 > now())) return 'signin';
    return body.email_verified === true && String(body.email).toLowerCase() === email.toLowerCase() ? 'ok' : 'stranger';
  };
}
