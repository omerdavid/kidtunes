// Everything lives on this device. Kids' screens read only `tracks` from here.
import { artistKey } from './util.js';
const KEY = 'kidtunes.v1';
const empty = () => ({ tracks: [], albums: [], artists: {}, whole: [], liked: [], recent: [], accessCode: '', pin: null });

export const state = load();

function load() {
  try {
    // Older versions kept a YouTube API key here. The server holds it now, so it is dropped.
    const { apiKey, ...saved } = JSON.parse(localStorage.getItem(KEY)) || {};
    return { ...empty(), ...saved };
  }
  catch { return empty(); }
}
export function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
save();

export const isApproved = id => state.tracks.some(t => t.id === id);

export function approve(tracks) {
  const fresh = tracks.filter(t => !isApproved(t.id));
  state.tracks.push(...fresh.map(cleanTrack));
  save();
  return fresh.length;
}
export function unapprove(ids) {
  const gone = new Set(ids);
  state.tracks = state.tracks.filter(t => !gone.has(t.id));
  state.liked = state.liked.filter(id => !gone.has(id));
  state.albums = state.albums
    .map(a => ({ ...a, trackIds: a.trackIds.filter(id => !gone.has(id)) }))
    .filter(a => a.trackIds.length);
  state.recent = state.recent.filter(id => !gone.has(id));
  save();
}
// Approves an album's songs and remembers which songs belong to it. Returns how many were new.
export function approveAlbum(album, tracks) {
  const added = approve(tracks);
  const names = new Set(tracks.map(t => t.artist));
  state.albums = state.albums.filter(a => a.id !== album.id);
  state.albums.push({
    id: String(album.id), title: String(album.title), thumb: String(album.thumb || tracks[0].thumb), artistId: String(album.artistId || ''),
    artist: names.size === 1 ? tracks[0].artist : 'Various artists', trackIds: tracks.map(t => t.id)
  });
  save();
  return added;
}
export const albums = () => state.albums.map(a => ({ ...a, tracks: byIds(a.trackIds) }))
  .sort((a, b) => a.title.localeCompare(b.title));
// Artists added as a whole, as opposed to a few chosen songs.
export const hasArtist = id => state.whole.includes(id) && state.tracks.some(t => t.artistId === id);
export function markArtist(id) {
  if (!state.whole.includes(id)) state.whole.push(id);
  save();
}

// The albums shown on an artist's page.
export function albumsOf(artist) {
  const ids = new Set(artist.tracks.map(t => t.id)), channels = new Set(artist.tracks.map(t => t.artistId));
  return albums().filter(a => channels.has(a.artistId) || a.trackIds.some(id => ids.has(id)));
}
export const hasAlbum = id => state.albums.some(a => a.id === id);
export function toggleLike(id) {
  state.liked = state.liked.includes(id) ? state.liked.filter(x => x !== id) : [id, ...state.liked];
  save();
}
export function addRecent(id) {
  state.recent = [id, ...state.recent.filter(x => x !== id)].slice(0, 20);
  save();
}
export const byIds = ids => ids.map(id => state.tracks.find(t => t.id === id)).filter(Boolean);

// Grouped by name, because YouTube often has several channels for one artist.
export function artists() {
  const map = new Map();
  for (const t of state.tracks) {
    const name = artistKey(t.artist);
    if (!map.has(name)) map.set(name, { id: t.artistId, name: t.artist, thumb: '', tracks: [] });
    const a = map.get(name);
    a.thumb ||= state.artists[t.artistId] || '';
    a.tracks.push(t);
  }
  return [...map.values()].map(a => ({ ...a, thumb: a.thumb || a.tracks[0].thumb }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const cleanTrack = t => ({
  id: String(t.id), title: String(t.title), artist: String(t.artist),
  artistId: String(t.artistId), thumb: String(t.thumb), dur: Number(t.dur) || 0
});

export function exportList() {
  return JSON.stringify({ app: 'kidtunes', tracks: state.tracks, albums: state.albums, artists: state.artists }, null, 2);
}
export function importList(text) {
  const data = JSON.parse(text);
  if (data?.app !== 'kidtunes' || !Array.isArray(data.tracks)) throw new Error('This is not a KidTunes list.');
  const ok = data.tracks.filter(t => t && /^[\w-]{11}$/.test(t.id) && t.title && t.artist && t.artistId);
  Object.assign(state.artists, data.artists);
  const added = approve(ok);
  for (const a of Array.isArray(data.albums) ? data.albums : []) {
    const tracks = byIds(Array.isArray(a?.trackIds) ? a.trackIds : []);
    if (a?.id && a.title && tracks.length) approveAlbum(a, tracks);
  }
  return added;
}

async function hash(pin, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 200000 }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function setPin(pin) {
  const salt = crypto.randomUUID();
  state.pin = { salt, hash: await hash(pin, salt), fails: 0, until: 0 };
  save();
}
export async function checkPin(pin) {
  const p = state.pin;
  if (Date.now() < p.until) {
    throw new Error(`Too many tries. Wait ${Math.ceil((p.until - Date.now()) / 1000)} seconds.`);
  }
  const ok = (await hash(pin, p.salt)) === p.hash;
  p.fails = ok ? 0 : p.fails + 1;
  if (p.fails >= 5) { p.until = Date.now() + 60000; p.fails = 0; }
  save();
  return ok;
}
