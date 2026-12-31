// This device's data: what the parent approved, the PIN, likes and history.
import { artistKey } from './util.js';
const KEY = 'kidtunes.v1';
const emptyList = () => ({ tracks: [], albums: [], artists: {}, whole: [] });

// Used twice: `mine` is what this family approved, `main` is the manager's list that parents choose from.
class MusicList {
  constructor(data, save) { this.data = data; this.save = save; }
  get tracks() { return this.data.tracks; }
  has(id) { return this.tracks.some(t => t.id === id); }
  byIds(ids) { const map = new Map(this.tracks.map(t => [t.id, t])); return ids.map(id => map.get(id)).filter(Boolean); }

  add(tracks) {
    const known = new Set(this.tracks.map(t => t.id));
    const fresh = tracks.filter(t => !known.has(t.id) && known.add(t.id)).map(cleanTrack);
    this.tracks.push(...fresh);
    this.save();
    return fresh.length;
  }
  remove(ids) {
    const gone = new Set(ids);
    this.data.tracks = this.tracks.filter(t => !gone.has(t.id));
    this.data.albums = this.data.albums.map(a => ({ ...a, trackIds: a.trackIds.filter(id => !gone.has(id)) })).filter(a => a.trackIds.length);
    this.save();
  }

  // Adds an album's songs and remembers which songs belong to it. Returns how many were new.
  addAlbum(album, tracks) {
    const names = new Set(tracks.map(t => t.artist));
    this.data.albums = this.data.albums.filter(a => a.id !== album.id);
    this.data.albums.push({
      id: String(album.id), title: String(album.title), thumb: String(album.thumb || tracks[0].thumb), artistId: String(album.artistId || ''),
      artist: names.size === 1 ? tracks[0].artist : 'Various artists', trackIds: tracks.map(t => t.id)
    });
    return this.add(tracks);
  }
  albums() {
    return this.data.albums.map(a => ({ ...a, tracks: this.byIds(a.trackIds) })).filter(a => a.tracks.length)
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  hasAlbum(id) { return this.data.albums.some(a => a.id === id); }

  // Grouped by name, because YouTube often has several channels for one artist.
  artists() {
    const map = new Map();
    for (const t of this.tracks) {
      const name = artistKey(t.artist);
      if (!map.has(name)) map.set(name, { id: t.artistId, name: t.artist, thumb: '', tracks: [] });
      const a = map.get(name);
      a.thumb ||= this.data.artists[t.artistId] || '';
      a.tracks.push(t);
    }
    return [...map.values()].map(a => ({ ...a, thumb: a.thumb || a.tracks[0].thumb })).sort((a, b) => a.name.localeCompare(b.name));
  }
  setPicture(artist) { if (artist.thumb) this.data.artists[artist.id] = artist.thumb; }
  // An artist added as a whole, as opposed to a few chosen songs.
  hasArtist(id) { return this.data.whole.includes(id) && this.tracks.some(t => t.artistId === id); }
  markArtist(id) { if (!this.data.whole.includes(id)) this.data.whole.push(id); this.save(); }
  albumsOf(artist) {
    const ids = new Set(artist.tracks.map(t => t.id)), channels = new Set(artist.tracks.map(t => t.artistId));
    return this.albums().filter(a => channels.has(a.artistId) || a.trackIds.some(id => ids.has(id)));
  }
}
const cleanTrack = t => ({
  id: String(t.id), title: String(t.title), artist: String(t.artist),
  artistId: String(t.artistId), thumb: String(t.thumb), dur: Number(t.dur) || 0
});

export const state = load();
function load() {
  const empty = { ...emptyList(), parked: [], liked: [], recent: [], pin: null };
  try {
    // Older versions kept a YouTube API key or access code here. Neither is needed now.
    const { apiKey, accessCode, ...saved } = JSON.parse(localStorage.getItem(KEY)) || {};
    return { ...empty, ...saved };
  } catch { return empty; }
}
export function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
save();

export const mine = new MusicList(state, save);
export const main = new MusicList(emptyList(), () => {});
// Only the manager adds to the main list. The same music is approved on the manager's own device,
// so there is no need to approve it twice.
for (const name of ['add', 'addAlbum', 'setPicture', 'markArtist']) {
  main[name] = (...args) => { mine[name](...args); return MusicList.prototype[name].apply(main, args); };
}
// For a manager's device that has no music yet: approve the whole main list.
export function approveAllOfMain() {
  const { tracks, albums, artists, whole } = structuredClone(main.data);
  Object.assign(state, { tracks, albums, artists, whole });
  save();
}

// Songs the manager took off the main list are set aside, and come back if the manager adds them again.
// Returns the ids that were set aside now.
export function followMain() {
  const allowed = new Set(main.tracks.map(t => t.id)), gone = state.tracks.filter(t => !allowed.has(t.id));
  const have = new Set(state.tracks.map(t => t.id)), back = state.parked.filter(t => allowed.has(t.id) && !have.has(t.id));
  if (gone.length || state.parked.some(t => allowed.has(t.id))) {
    state.tracks = [...state.tracks.filter(t => allowed.has(t.id)), ...back];
    state.parked = [...state.parked.filter(t => !allowed.has(t.id)), ...gone];
    save();
  }
  return gone.map(t => t.id);
}

export function toggleLike(id) {
  state.liked = state.liked.includes(id) ? state.liked.filter(x => x !== id) : [id, ...state.liked];
  save();
}
export function addRecent(id) {
  state.recent = [id, ...state.recent.filter(x => x !== id)].slice(0, 20);
  save();
}

export function exportList() {
  const { tracks, albums, artists, whole } = state;
  return JSON.stringify({ app: 'kidtunes', tracks, albums, artists, whole }, null, 2);
}
// Accepts only songs that are on the main list.
export function importList(text) {
  const data = JSON.parse(text);
  if (data?.app !== 'kidtunes' || !Array.isArray(data.tracks)) throw new Error('This is not a KidTunes list.');
  const added = mine.add(main.byIds(data.tracks.map(t => t?.id)));
  for (const a of Array.isArray(data.albums) ? data.albums : []) {
    const tracks = main.byIds(Array.isArray(a?.trackIds) ? a.trackIds : []);
    if (a?.id && a.title && tracks.length) mine.addAlbum(a, tracks);
  }
  return added;
}

/* The parent's code and email. The code is stored only as a slow one-way hash, and the email is encrypted
   with a key made from the code, so neither can be read from the saved data without the code.
   Nothing here is sent to the server. */
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = text => Uint8Array.from(text.match(/../g) || [], b => parseInt(b, 16));
let emailKey = null;
export let parentEmail = ''; // readable only while unlocked

async function derive(pin, salt) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 200000 }, base, 512);
  // First half: the hash used to check the code. Second half: the key for the email.
  return { hash: hex(bits.slice(0, 32)), key: await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
export async function setEmail(email) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, emailKey, new TextEncoder().encode(email));
  state.pin.email = { iv: hex(iv), data: hex(data) };
  parentEmail = email;
  save();
}
export async function setPin(pin, email) {
  const salt = crypto.randomUUID(), { hash, key } = await derive(pin, salt);
  state.pin = { salt, hash, fails: 0, until: 0 };
  emailKey = key;
  if (email) await setEmail(email); else save();
}
export async function checkPin(pin) {
  const p = state.pin;
  if (Date.now() < p.until) {
    throw new Error(`Too many tries. Wait ${Math.ceil((p.until - Date.now()) / 1000)} seconds.`);
  }
  const { hash, key } = await derive(pin, p.salt), ok = hash === p.hash;
  p.fails = ok ? 0 : p.fails + 1;
  if (p.fails >= 5) { p.until = Date.now() + 60000; p.fails = 0; }
  if (ok) {
    emailKey = key;
    parentEmail = p.email ? new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(p.email.iv) }, key, unhex(p.email.data))) : '';
  }
  save();
  return ok;
}
export function forgetEmail() { emailKey = null; parentEmail = ''; }
