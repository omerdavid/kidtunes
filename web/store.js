// Everything lives on this device. Kids' screens read only `tracks` from here.
const KEY = 'kidtunes.v1';
const empty = () => ({ tracks: [], artists: {}, liked: [], recent: [], apiKey: '', pin: null });

export const state = load();

function load() {
  try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY)) }; }
  catch { return empty(); }
}
export function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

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
  state.recent = state.recent.filter(id => !gone.has(id));
  save();
}
export function toggleLike(id) {
  state.liked = state.liked.includes(id) ? state.liked.filter(x => x !== id) : [id, ...state.liked];
  save();
}
export function addRecent(id) {
  state.recent = [id, ...state.recent.filter(x => x !== id)].slice(0, 20);
  save();
}
export const byIds = ids => ids.map(id => state.tracks.find(t => t.id === id)).filter(Boolean);

export function artists() {
  const map = new Map();
  for (const t of state.tracks) {
    if (!map.has(t.artistId)) {
      map.set(t.artistId, { id: t.artistId, name: t.artist, thumb: state.artists[t.artistId] || t.thumb, tracks: [] });
    }
    map.get(t.artistId).tracks.push(t);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const cleanTrack = t => ({
  id: String(t.id), title: String(t.title), artist: String(t.artist),
  artistId: String(t.artistId), thumb: String(t.thumb), dur: Number(t.dur) || 0
});

export function exportList() {
  return JSON.stringify({ app: 'kidtunes', tracks: state.tracks, artists: state.artists }, null, 2);
}
export function importList(text) {
  const data = JSON.parse(text);
  if (data?.app !== 'kidtunes' || !Array.isArray(data.tracks)) throw new Error('This is not a KidTunes list.');
  const ok = data.tracks.filter(t => t && /^[\w-]{11}$/.test(t.id) && t.title && t.artist && t.artistId);
  Object.assign(state.artists, data.artists);
  return approve(ok);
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
