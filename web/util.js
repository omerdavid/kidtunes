export function parseLink(text) {
  let url;
  try { url = new URL(text.trim()); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  if (host !== 'youtube.com' && host !== 'youtu.be') return null;
  const video = host === 'youtu.be' ? url.pathname.slice(1)
    : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
  if (/^[\w-]{11}$/.test(video || '')) return { video };
  const list = url.searchParams.get('list');
  return list ? { list } : null;
}

export function parseDuration(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map(n => Number(n || 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

export function clock(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// "Adele", "AdeleVEVO" and "adele " are one artist.
export const artistKey = name => name.toLowerCase().replace(/\s+/g, '').replace(/(.)vevo$/, '$1');

// YouTube's own "Name - Topic" channels are often named in one language while the artist's
// channel uses two ("ישי ריבו Ishay Ribo"), so every word of the topic name must be in the artist name.
export function isTopicOf(topicName, artistName) {
  const words = s => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const have = new Set(words(artistName)), need = words(topicName);
  return need.length > 0 && need.every(w => have.has(w));
}

const fold = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

// Searches only the list it is given. Every typed word must appear in the title or artist.
export function searchTracks(tracks, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return tracks.filter(t => {
    const text = fold(`${t.title} ${t.artist}`);
    return words.every(w => text.includes(w));
  });
}
