// Read-only gateway to YouTube search. It keeps the API key private and checks each family's access code.
import http from 'node:http';
import { createHash } from 'node:crypto';

const LIST = ['part', 'id', 'channelId', 'playlistId', 'maxResults', 'pageToken'];
// Only these calls and parameters are passed on to YouTube.
const ALLOWED = {
  search: ['part', 'type', 'q', 'channelId', 'order', 'videoCategoryId', 'videoEmbeddable', 'maxResults', 'pageToken'],
  videos: LIST, channels: LIST, playlists: LIST, playlistItems: LIST
};
const DAY = 24 * 60 * 60 * 1000;

export const hashCode = code => createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');

class Refusal extends Error { constructor(status, message) { super(message); this.status = status; } }

/**
 * families: async () => [{ name, hash, searchesPerDay? }], read again on use so a removed code stops working.
 * Counters and cache are in memory, so run a single instance. They reset when it restarts.
 */
export function createServer({ key, families, origins, fetchImpl = fetch, now = Date.now }) {
  const cache = new Map(), used = new Map();

  async function familyOf(req) {
    const code = /^Bearer (.{1,100})$/.exec(req.headers.authorization || '')?.[1];
    const hash = code && hashCode(code);
    const family = hash && (await families()).find(f => f.hash === hash);
    if (!family) throw new Refusal(401, 'This access code is not valid. Check it in Settings.');
    return family;
  }

  function countSearch(family) {
    // YouTube's day starts at midnight Pacific time.
    const day = new Date(now()).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    const entry = used.get(family.hash);
    const count = entry?.day === day ? entry.count : 0;
    if (count >= (family.searchesPerDay ?? 30)) throw new Refusal(429, 'Your family used all its searches for today. Try again tomorrow.');
    used.set(family.hash, { day, count: count + 1 });
  }

  async function youtube(path, params, family) {
    const query = new URLSearchParams();
    for (const name of ALLOWED[path]) if (params.get(name)) query.set(name, params.get(name));
    if (path === 'search') query.set('safeSearch', 'strict');
    const id = `${path}?${query}`, hit = cache.get(id);
    if (hit && hit.until > now()) return hit.body;
    if (path === 'search') countSearch(family);

    const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/${id}`, {
      headers: { 'X-Goog-Api-Key': key }, signal: AbortSignal.timeout(10000)
    });
    const body = await res.text();
    if (!res.ok) {
      const reason = /"reason":\s*"(\w+)"/.exec(body)?.[1] || 'unknown';
      console.error(`YouTube ${path} failed: ${res.status} ${reason}`);
      if (/quota|rateLimit/i.test(reason)) throw new Refusal(429, 'Today\'s shared YouTube search limit is used up. Try again tomorrow.');
      throw new Refusal(res.status === 404 ? 404 : 502, res.status === 404 ? 'YouTube could not find that.' : 'YouTube search is not working right now.');
    }
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    cache.set(id, { body, until: now() + DAY });
    return body;
  }

  return http.createServer(async (req, res) => {
    const { origin } = req.headers;
    const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
    if (origins.includes(origin)) {
      Object.assign(headers, { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization', 'access-control-max-age': '3600' });
    }
    const send = (status, body = '') => { res.writeHead(status, headers); res.end(body); };
    try {
      if (req.method === 'OPTIONS') return send(204);
      if (req.method !== 'GET') throw new Refusal(405, 'Not allowed.');
      const url = new URL(req.url, 'http://server');
      if (url.pathname === '/') return send(200, '{"ok":true}');
      const family = await familyOf(req);
      if (url.pathname === '/me') return send(200, JSON.stringify({ name: family.name }));
      const path = url.pathname.replace('/youtube/', '');
      if (!url.pathname.startsWith('/youtube/') || !Object.hasOwn(ALLOWED, path)) throw new Refusal(404, 'Not found.');
      send(200, await youtube(path, url.searchParams, family));
    } catch (e) {
      if (!(e instanceof Refusal)) console.error(e.name, e.message);
      send(e.status || 502, JSON.stringify({ error: { message: e.status ? e.message : 'The KidTunes server had a problem. Try again.' } }));
    }
  });
}
