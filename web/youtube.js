// YouTube search through the KidTunes server. Only the manager's screen can use it.
import { call, managerCode } from './server.js';
import { artistKey, isTopicOf, parseDuration, parseLink } from './util.js';

const api = (path, params) => call(`/youtube/${path}?${new URLSearchParams(params)}`, { code: managerCode() });

const artistName = s => s.replace(/ - Topic$/, '');
const thumbOf = t => (t?.medium || t?.high || t?.default)?.url || '';

// Loads full details, dropping what cannot play here or is age restricted.
async function details(ids) {
  if (!ids.length) return [];
  const data = await api('videos', { part: 'snippet,contentDetails,status,statistics', id: ids.join(','), maxResults: 50 });
  return data.items
    .filter(v => v.status.embeddable && v.contentDetails.contentRating?.ytRating !== 'ytAgeRestricted')
    .map(v => ({
      id: v.id, title: v.snippet.title, artist: artistName(v.snippet.channelTitle),
      artistId: v.snippet.channelId, thumb: thumbOf(v.snippet.thumbnails), dur: parseDuration(v.contentDetails.duration),
      views: Number(v.statistics?.viewCount || 0), music: v.snippet.categoryId === '10',
      topic: / - Topic$/.test(v.snippet.channelTitle)
    }))
    .filter(t => t.dur > 0);
}

async function videoSearch(params) {
  const data = await api('search', {
    part: 'id', type: 'video', videoCategoryId: 10, videoEmbeddable: 'true',
    safeSearch: 'strict', maxResults: 50, ...params
  });
  return { tracks: await details(data.items.map(i => i.id.videoId)), next: data.nextPageToken };
}

async function playlist(playlistId, pageToken = '') {
  const data = await api('playlistItems', { part: 'contentDetails', playlistId, maxResults: 50, pageToken });
  return { tracks: await details(data.items.map(i => i.contentDetails.videoId)), next: data.nextPageToken };
}

export async function findSongs(text, pageToken = '') {
  const link = parseLink(text);
  if (link?.video) return { tracks: await details([link.video]) };
  if (link?.list) return playlist(link.list, pageToken);
  return videoSearch({ q: text, pageToken });
}

export async function findArtists(text) {
  const data = await api('search', { part: 'id', type: 'channel', q: text, safeSearch: 'strict', maxResults: 15 });
  const ids = data.items.map(i => i.id.channelId);
  if (!ids.length) return [];
  const full = await api('channels', { part: 'snippet', id: ids.join(',') });
  return full.items
    .map(c => ({ id: c.id, name: artistName(c.snippet.title), thumb: thumbOf(c.snippet.thumbnails) }))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

const toAlbum = p => ({
  id: p.id, title: p.snippet.title.replace(/^Album - /, ''), by: artistName(p.snippet.channelTitle || ''),
  thumb: thumbOf(p.snippet.thumbnails), count: p.contentDetails.itemCount
});
async function albumsBy(params) {
  const data = await api('playlists', { part: 'snippet,contentDetails', maxResults: 50, ...params });
  return data.items.map(toAlbum).filter(a => a.count > 0);
}

// On YouTube an album is a playlist.
export async function findAlbums(text) {
  const list = parseLink(text)?.list;
  if (list) return albumsBy({ id: list });
  const data = await api('search', { part: 'id', type: 'playlist', q: text, safeSearch: 'strict', maxResults: 25 });
  const ids = data.items.map(i => i.id.playlistId);
  if (!ids.length) return [];
  return (await albumsBy({ id: ids.join(',') })).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
export async function artistAlbums(artist) {
  const own = await albumsBy({ channelId: artist.id });
  return own.length ? own : findAlbums(`${artist.name} album`);
}

// Albums for one-click adding. Search also returns playlists made by other people, so only songs by
// this artist are kept, and other people's playlists count only when nearly all of it is this artist.
export async function wholeArtistAlbums(artist) {
  const own = await albumsBy({ channelId: artist.id });
  const official = a => a.id.startsWith('OLAK5uy_');
  const ownIds = new Set(own.map(a => a.id)), key = artistKey(artist.name);
  const byArtist = t => t.artistId === artist.id || artistKey(t.artist) === key || (t.topic && isTopicOf(t.artist, artist.name));
  const load = async list => (await Promise.all(list.map(async album => {
    const all = await wholeAlbum(album.id).catch(() => []), tracks = all.filter(byArtist);
    const trusted = official(album) || ownIds.has(album.id);
    const ok = trusted ? tracks.length > 1 : tracks.length > 2 && tracks.length >= all.length * 0.8;
    return ok && { album: { ...album, artistId: artist.id }, tracks };
  }))).filter(Boolean);
  let loaded = await load(own.slice(0, 20));
  // Searching costs one of the 100 daily searches, so do it only when the artist's channel has few albums.
  if (loaded.length < 3) {
    const found = (await findAlbums(`${artist.name} album`)).filter(a => !ownIds.has(a.id));
    loaded = [...loaded, ...await load([...found.filter(official), ...found.filter(a => !official(a))])];
  }
  const titles = new Set();
  return loaded.filter(a => !titles.has(a.album.title.toLowerCase()) && titles.add(a.album.title.toLowerCase())).slice(0, 20);
}

async function allPages(load, maxPages) {
  const found = new Map();
  let next = '';
  for (let i = 0; i < maxPages; i++) {
    const page = await load(next);
    page.tracks.forEach(t => found.set(t.id, t));
    next = page.next;
    if (!next) break;
  }
  return [...found.values()];
}
export const albumSongs = (id, pageToken = '') => playlist(id, pageToken);
export const wholeAlbum = id => allPages(p => playlist(id, p), 4);
export const wholeArtist = async id => (await artistSongs(id)).tracks.slice(0, 100);

// The newest 300 uploads, most popular first. Reading a channel's uploads costs no searches; search is
// the fallback for channels that hide them. Shorts and videos outside YouTube's Music category are left out.
export async function artistSongs(channelId, pageToken = '') {
  if (!pageToken) {
    const uploads = await allPages(p => playlist(channelId.replace(/^UC/, 'UU'), p), 6).catch(() => []);
    const tracks = uploads.filter(t => t.music && t.dur > 60).sort((a, b) => b.views - a.views);
    if (tracks.length >= 5) return { tracks };
  }
  return videoSearch({ channelId, order: 'viewCount', pageToken });
}
