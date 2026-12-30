// Everyone can read the main list. Only the manager can change it or search YouTube.
import http from 'node:http';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const LIST = ['part', 'id', 'channelId', 'playlistId', 'maxResults', 'pageToken'];
// Only these calls and parameters are passed on to YouTube.
const ALLOWED = {
  search: ['part', 'type', 'q', 'channelId', 'order', 'videoCategoryId', 'videoEmbeddable', 'maxResults', 'pageToken'],
  videos: LIST, channels: LIST, playlists: LIST, playlistItems: LIST
};
const DAY = 24 * 60 * 60 * 1000, MAX_BODY = 8 * 1024 * 1024;
const EMPTY = { tracks: [], albums: [], artists: {}, whole: [] };

export const hashCode = code => createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
export function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('');
  return Array.from({ length: 5 }, group).join('-');
}

class Refusal extends Error { constructor(status, message) { super(message); this.status = status; } }

// Rebuilds the list from known fields only, so nothing unexpected reaches the kids' devices.
export function cleanList(data) {
  const str = (v, max = 300) => typeof v === 'string' ? v.slice(0, max) : '';
  const pic = v => /^https:\/\//.test(v) ? str(v, 500) : '';
  if (!Array.isArray(data?.tracks) || !Array.isArray(data.albums)) throw new Refusal(400, 'This list is not valid.');
  const tracks = data.tracks.filter(t => /^[\w-]{11}$/.test(t?.id) && t.title && t.artist && t.artistId).map(t => ({
    id: t.id, title: str(t.title), artist: str(t.artist), artistId: str(t.artistId, 100), thumb: pic(t.thumb), dur: Number(t.dur) || 0
  }));
  const ids = new Set(tracks.map(t => t.id));
  const albums = data.albums.filter(a => a?.id && a.title && Array.isArray(a.trackIds)).map(a => ({
    id: str(a.id, 100), title: str(a.title), artist: str(a.artist), artistId: str(a.artistId, 100), thumb: pic(a.thumb), trackIds: a.trackIds.filter(id => ids.has(id))
  })).filter(a => a.trackIds.length);
  const artists = Object.fromEntries(Object.entries(data.artists || {}).map(([id, v]) => [str(id, 100), pic(v)]).filter(([, v]) => v));
  return { tracks, albums, artists, whole: (Array.isArray(data.whole) ? data.whole : []).map(v => str(v, 100)).filter(Boolean) };
}

async function readBody(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw new Refusal(413, 'The list is too big.');
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString()); } catch { throw new Refusal(400, 'This list is not valid.'); }
}

export function createServer({ key, managerHash, origins, storage, fetchImpl = fetch, now = Date.now }) {
  const cache = new Map();
  let main = null, mainUntil = 0;

  async function loadMain() {
    if (!main || now() > mainUntil) {
      const saved = await storage.read();
      const text = saved?.text ?? JSON.stringify(EMPTY);
      main = { version: saved?.version ?? '0', text, zipped: await promisify(gzip)(text) };
      mainUntil = now() + 30000;
    }
    return main;
  }

  function onlyManager(req) {
    const code = /^Bearer (.{1,100})$/.exec(req.headers.authorization || '')?.[1] || '';
    if (!timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(managerHash))) throw new Refusal(401, 'This manager code is not right.');
  }

  async function youtube(path, params) {
    const query = new URLSearchParams();
    for (const name of ALLOWED[path]) if (params.get(name)) query.set(name, params.get(name));
    if (path === 'search') query.set('safeSearch', 'strict');
    const id = `${path}?${query}`, hit = cache.get(id);
    if (hit && hit.until > now()) return hit.body;

    const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/${id}`, {
      headers: { 'X-Goog-Api-Key': key }, signal: AbortSignal.timeout(10000)
    });
    const body = await res.text();
    if (!res.ok) {
      const reason = /"reason":\s*"(\w+)"/.exec(body)?.[1] || 'unknown';
      console.error(`YouTube ${path} failed: ${res.status} ${reason}`);
      if (/quota|rateLimit/i.test(reason)) throw new Refusal(429, 'Today\'s YouTube search limit is used up. Try again tomorrow.');
      throw new Refusal(res.status === 404 ? 404 : 502, res.status === 404 ? 'YouTube could not find that.' : 'YouTube search is not working right now.');
    }
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    cache.set(id, { body, until: now() + DAY });
    return body;
  }

  return http.createServer(async (req, res) => {
    const { origin } = req.headers;
    const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin, Accept-Encoding' };
    if (origins.includes(origin)) {
      Object.assign(headers, {
        'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, PUT',
        'access-control-allow-headers': 'authorization, content-type, x-version', 'access-control-max-age': '3600'
      });
    }
    const send = (status, body = '', extra = {}) => { res.writeHead(status, { ...headers, ...extra }); res.end(body); };
    try {
      if (req.method === 'OPTIONS') return send(204);
      const url = new URL(req.url, 'http://server'), call = `${req.method} ${url.pathname}`;
      if (call === 'GET /') return send(200, '{"ok":true}');
      if (call === 'GET /list') {
        const { text, zipped } = await loadMain();
        return /\bgzip\b/.test(req.headers['accept-encoding']) ? send(200, zipped, { 'content-encoding': 'gzip' }) : send(200, text);
      }
      onlyManager(req);
      if (call === 'GET /manage') {
        mainUntil = 0; // the manager always starts from the newest list
        const { text, version } = await loadMain();
        return send(200, `{"version":${JSON.stringify(version)},"list":${text}}`);
      }
      if (call === 'PUT /list') {
        const text = JSON.stringify(cleanList(await readBody(req)));
        const version = await storage.write(text, String(req.headers['x-version'] || '0'));
        if (!version) throw new Refusal(409, 'The list was changed in another window. Reload this page.');
        main = null;
        return send(200, JSON.stringify({ version }));
      }
      const path = url.pathname.replace('/youtube/', '');
      if (req.method !== 'GET' || !url.pathname.startsWith('/youtube/') || !Object.hasOwn(ALLOWED, path)) throw new Refusal(404, 'Not found.');
      send(200, await youtube(path, url.searchParams));
    } catch (e) {
      if (!(e instanceof Refusal)) console.error(e.name, e.message);
      send(e.status || 502, JSON.stringify({ error: { message: e.status ? e.message : 'The KidTunes server had a problem. Try again.' } }));
    }
  });
}
