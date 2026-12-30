// Searches the manager's main list. Same functions as youtube.js, so both screens can share one design.
import { main } from './store.js';
import { searchTracks } from './util.js';

const asAlbum = a => ({ id: a.id, title: a.title, by: a.artist, thumb: a.thumb, artistId: a.artistId, count: a.tracks.length });
const artist = id => main.artists().find(a => a.id === id);
const album = id => main.albums().find(a => a.id === id)?.tracks || [];

export const findSongs = async text => ({ tracks: text ? searchTracks(main.tracks, text) : main.tracks });
export const findAlbums = async text => (text ? searchTracks(main.albums(), text) : main.albums()).map(asAlbum);
export async function findArtists(text) {
  const all = main.artists();
  if (!text) return all;
  // An artist matches by name, or by one of their songs.
  const found = new Set(searchTracks(main.tracks, text).map(t => t.id));
  return all.filter(a => a.tracks.some(t => found.has(t.id)));
}
export const artistSongs = async id => ({ tracks: artist(id)?.tracks || [] });
export const artistAlbums = async a => { const full = artist(a.id); return full ? main.albumsOf(full).map(asAlbum) : []; };
export const albumSongs = async id => ({ tracks: album(id) });
export const wholeArtist = async id => artist(id)?.tracks || [];
export const wholeAlbum = async id => album(id);
export const wholeArtistAlbums = async a => (await artistAlbums(a)).map(x => ({ album: x, tracks: album(x.id) }));
