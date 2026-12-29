// YouTube Data API. Only the parent area calls this file.
import { state } from './store.js';
import { parseDuration, parseLink } from './util.js';

async function api(path, params) {
  if (!state.apiKey) throw new Error('Add your YouTube API key in Settings first.');
  const query = new URLSearchParams({ ...params, key: state.apiKey });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${query}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data.error?.errors?.[0]?.reason || '';
    if (/quota|rateLimit/i.test(reason)) throw new Error('Today\'s free YouTube search limit is used up. Try again tomorrow.');
    throw new Error(`YouTube said: ${data.error?.message?.replace(/<[^>]+>/g, '') || res.status}`);
  }
  return data;
}

const artistName = s => s.replace(/ - Topic$/, '');
const thumbOf = t => (t?.medium || t?.high || t?.default)?.url || '';

// Loads full details, dropping what cannot play here or is age restricted.
async function details(ids) {
  if (!ids.length) return [];
  const data = await api('videos', { part: 'snippet,contentDetails,status', id: ids.join(','), maxResults: 50 });
  return data.items
    .filter(v => v.status.embeddable && v.contentDetails.contentRating?.ytRating !== 'ytAgeRestricted')
    .map(v => ({
      id: v.id, title: v.snippet.title, artist: artistName(v.snippet.channelTitle),
      artistId: v.snippet.channelId, thumb: thumbOf(v.snippet.thumbnails), dur: parseDuration(v.contentDetails.duration)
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

export const artistSongs = (channelId, pageToken = '') =>
  videoSearch({ channelId, order: 'viewCount', pageToken });
