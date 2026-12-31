import * as store from './store.js';
import * as server from './server.js';
import { googleButton } from './google.js';
import * as youtube from './youtube.js';
import * as catalog from './catalog.js';
import * as pl from './player.js';
import { clock, searchTracks } from './util.js';
const { state, mine, main } = store, { player } = pl;

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
// Text is always set as text, never as HTML, so titles from YouTube are safe.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else if (v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const PATHS = {
  home: 'M12 3 3 10.5V21h6v-6h6v6h6V10.5z',
  search: 'M10 3a7 7 0 1 0 4.3 12.5l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  lock: 'M12 2a5 5 0 0 0-5 5v3H5v11h14V10h-2V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z',
  play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  next: 'M5 4v16l11-8zM17 4h2v16h-2z', prev: 'M19 4v16L8 12zM5 4h2v16H5z',
  shuffle: 'M17 3l4 4-4 4V8h-2.2L7 18H3v-2h3l7.8-10H17zM3 6h4l2.2 2.8L8 10.4 6 8H3zm14 7 4 4-4 4v-3h-3.2l-2.2-2.8 1.3-1.6L14.8 16H17z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v7h2zM17 17H7v-3l-4 4 4 4v-3h12v-7h-2z',
  heart: 'M12 21 3.6 12.6a5.4 5.4 0 0 1 7.6-7.6l.8.8.8-.8a5.4 5.4 0 0 1 7.6 7.6z',
  forward: 'M9 4l8 8-8 8-1.5-1.5L14 12 7.5 5.5z',
  back: 'M15 4 7 12l8 8 1.5-1.5L10 12l6.5-6.5z'
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATHS[name]); svg.append(p);
  return svg;
}
const iconBtn = (name, label, onclick, cls = '', pressed) =>
  h('button', { className: `icon ${cls}`, 'aria-label': label, title: label, onclick, 'aria-pressed': pressed }, icon(name));
const img = (src, cls = '') => h('img', { src, alt: '', loading: 'lazy', className: cls });
const text = (tag, value, cls = '') => h(tag, { className: cls, dir: 'auto' }, value);

let toastTimer;
function toast(message) {
  const t = $('#toast');
  t.textContent = message; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), Math.max(3500, message.length * 70));
}
window.addEventListener('player-error', e => toast(e.detail));

/* ---------- shared pieces ---------- */
function row(track, list, i) {
  const liked = state.liked.includes(track.id);
  return h('li', { className: 'row', 'data-id': track.id },
    h('button', { className: 'row-main', onclick: () => pl.play(list, i) },
      img(track.thumb), h('span', { className: 'names' }, text('b', track.title), text('small', track.artist))),
    iconBtn('heart', liked ? 'Remove from liked songs' : 'Add to liked songs', () => { store.toggleLike(track.id); render(); }, liked ? 'on' : '', liked),
    h('span', { className: 'time' }, clock(track.dur)));
}
const rows = list => h('ul', { className: 'rows' }, list.map((t, i) => row(t, list, i)));
const songCard = (t, i, list) => h('button', { className: 'card', onclick: () => pl.play(list, i) },
  img(t.thumb), text('b', t.title), text('small', t.artist));
const artistCard = a => h('a', { className: 'card round', href: `#/artist/${a.id}` },
  img(a.thumb), text('b', a.name), h('small', {}, songs(a.tracks.length)));
const albumCard = a => h('a', { className: 'card', href: `#/album/${encodeURIComponent(a.id)}` },
  img(a.thumb), text('b', a.title), text('small', a.artist));
const grid = items => h('div', { className: 'grid' }, items);
const songs = n => `${n} ${n === 1 ? 'song' : 'songs'}`;
const shelf = (title, items) => items.length ? h('section', {}, h('h2', {}, title), h('div', { className: 'shelf' }, items)) : null;
const emptyNote = (title, body, link) => h('div', { className: 'empty' }, h('h2', {}, title), h('p', {}, body), link);

/* ---------- kids' screens: these read only the approved list ---------- */
let homeTab = 'all';
function home() {
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  if (!mine.tracks.length) {
    return [h('h1', {}, hello), emptyNote('No music yet', 'Ask a parent to add songs you can listen to.',
      h('a', { className: 'btn', href: '#/parent' }, 'I am a parent'))];
  }
  const recent = mine.byIds(state.recent), newest = [...mine.tracks].reverse().slice(0, 20);
  const quick = (recent.length ? recent : mine.tracks).slice(0, 6);
  const names = { all: 'All', artists: 'Artists', songs: 'Songs', albums: 'Albums' };
  const top = [h('h1', {}, hello), h('div', { className: 'tabs' }, Object.entries(names).map(([k, label]) =>
    h('button', { 'aria-pressed': k === homeTab, onclick: () => { homeTab = k; render(); } }, label)))];
  if (homeTab === 'artists') return [...top, grid(mine.artists().map(artistCard))];
  if (homeTab === 'songs') return [...top, rows(mine.tracks)];
  if (homeTab === 'albums') {
    const list = mine.albums();
    return [...top, list.length ? grid(list.map(albumCard)) : emptyNote('No albums yet', 'Ask a parent to add an album.')];
  }
  return [
    ...top,
    h('div', { className: 'quick' }, quick.map((t, i) =>
      h('button', { onclick: () => pl.play(quick, i) }, img(t.thumb), text('b', t.title)))),
    shelf('Artists', mine.artists().map(artistCard)),
    shelf('Albums', mine.albums().map(albumCard)),
    shelf('Newly added', newest.map(songCard)),
    h('section', {}, h('h2', {}, 'All songs'), rows(mine.tracks))
  ];
}

let kidQuery = '';
function search() {
  const out = h('div');
  const update = () => {
    const found = searchTracks(mine.tracks, kidQuery);
    const names = new Set(searchTracks(mine.artists().map(a => ({ ...a, title: '', artist: a.name })), kidQuery).map(a => a.id));
    const records = kidQuery.trim() ? searchTracks(mine.albums(), kidQuery) : mine.albums();
    const people = mine.artists().filter(a => !kidQuery.trim() || names.has(a.id));
    out.replaceChildren(...[
      shelf('Artists', people.map(artistCard)),
      shelf('Albums', records.map(albumCard)),
      found.length ? h('section', {}, h('h2', {}, 'Songs'), rows(found)) : null,
      kidQuery.trim() && !found.length && !people.length && !records.length
        ? emptyNote('Not in your music', 'Ask a parent if they can add it.') : null
    ].filter(Boolean));
  };
  const box = h('input', { type: 'search', placeholder: 'Artists, songs or albums', 'aria-label': 'Search your music', value: kidQuery, dir: 'auto',
    oninput: e => { kidQuery = e.target.value; update(); } });
  update();
  return [h('h1', {}, 'Search'), box, out];
}

function library() {
  const liked = mine.byIds(state.liked);
  return [h('h1', {}, 'Liked songs'),
    liked.length ? rows(liked) : emptyNote('No liked songs yet', 'Tap the heart on a song to keep it here.')];
}

function album(id) {
  const a = mine.albums().find(x => x.id === decodeURIComponent(id || ''));
  if (!a) return [emptyNote('Album not found', 'This album is not in your music.', h('a', { className: 'btn', href: '#/home' }, 'Go home'))];
  return [h('header', { className: 'hero' }, img(a.thumb, 'square'), h('div', {}, text('h1', a.title), text('p', `${a.artist} · ${songs(a.tracks.length)}`, 'muted'),
    h('button', { className: 'btn', onclick: () => pl.play(a.tracks) }, icon('play'), 'Play'))), rows(a.tracks)];
}

// Slider of albums. Choosing one shows its songs in the list below.
const tile = (thumb, title, note, selected, onclick) => h('button', { className: 'card', 'aria-pressed': selected, onclick },
  img(thumb), text('b', title), text('small', note));
function slider(tiles) {
  const strip = h('div', { className: 'shelf slider', 'data-keep': 'slider' }, tiles);
  const slide = way => strip.scrollBy({ left: way * strip.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  return h('section', {}, h('header', { className: 'bar' }, h('h2', {}, 'Albums'), h('div', { className: 'arrows' },
    iconBtn('back', 'Slide albums left', () => slide(-1)), iconBtn('forward', 'Slide albums right', () => slide(1)))), strip);
}
const listHead = (title, onAll, extra) => h('header', { className: 'bar' }, text('h2', title || 'All songs'), h('div', { className: 'actions' },
  title && onAll && h('button', { className: 'btn ghost', onclick: onAll }, 'All songs'), extra));
const filterBox = (value, oninput) => h('input', { type: 'search', dir: 'auto', value, placeholder: 'Search these songs', 'aria-label': 'Search these songs', oninput });
const noMatch = () => h('p', { className: 'muted' }, 'No songs match.');

let artistView = {};
function artist(id) {
  const a = mine.artists().find(x => x.id === id);
  if (!a) return [emptyNote('Artist not found', 'This artist is not in your music.', h('a', { className: 'btn', href: '#/home' }, 'Go home'))];
  if (artistView.id !== id) artistView = { id, album: null, query: '' };
  const records = mine.albumsOf(a);
  const record = records.find(x => x.id === artistView.album);
  const list = record ? record.tracks : a.tracks;
  const visible = () => artistView.query.trim() ? searchTracks(list, artistView.query) : list;
  const box = h('div', { className: 'song-scroll', 'data-keep': 'songs' });
  const update = () => box.replaceChildren(visible().length ? rows(visible()) : noMatch());
  update();
  const choose = album => { artistView.album = album; artistView.query = ''; render(); $('.song-scroll').scrollTop = 0; };
  return [
    h('header', { className: 'hero' }, img(a.thumb), h('div', {}, text('h1', a.name),
      h('p', { className: 'muted' }, songs(a.tracks.length)),
      h('button', { className: 'btn', onclick: () => visible().length && pl.play(visible()) }, icon('play'), 'Play'))),
    records.length
      ? slider(records.map(x => tile(x.thumb, x.title, songs(x.tracks.length), x === record, () => choose(x.id))))
      : h('section', {}, h('h2', {}, 'Albums'), h('p', { className: 'muted' }, 'No albums yet. A parent can add them in Parents > Add music.')),
    listHead(record?.title, () => choose(null)),
    filterBox(artistView.query, e => { artistView.query = e.target.value; update(); }), box];
}

/* ---------- parent and manager screens ----------
   Both use the same design. A desk says where music is searched and which list it is added to. */
const parentDesk = { src: catalog, list: mine, hint: 'Search the music list', none: 'Kids can only find and play what you approve here.' };
const managerDesk = { src: youtube, list: main, hint: 'Search YouTube or paste a link', none: 'Parents can only choose from the music you add here.' };
let desk = null;
function sitAt(next) {
  if (desk !== next) { results = null; parentQuery = ''; tab = 'add'; if (player.preview) pl.stop(); }
  desk = next;
}
const refresh = list => { if (desk?.list === list) render(); };

let picking = false; // the file chooser also hides the page
let unlocked = false, tab = 'add', results = null, mode = 'artists', parentQuery = '';
function lock() {
  unlocked = false; sitAt(null); store.forgetEmail();
}

function pinScreen() {
  const isNew = !state.pin;
  const email = isNew && h('input', { type: 'email', autocomplete: 'email', placeholder: 'Your email (optional)', 'aria-label': 'Your email' });
  const input = h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'PIN', 'aria-label': 'PIN', maxLength: 12 });
  const again = isNew && h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'PIN again', 'aria-label': 'PIN again', maxLength: 12 });
  const error = h('p', { className: 'error', role: 'alert' });
  const submit = async e => {
    e.preventDefault(); error.textContent = '';
    try {
      if (isNew) {
        if (!/^\d{6,12}$/.test(input.value)) throw new Error('Use 6 to 12 digits.');
        if (input.value !== again.value) throw new Error('The two PINs are different.');
        await store.setPin(input.value, email.value.trim());
        tab = 'add';
      } else if (!(await store.checkPin(input.value))) { input.value = ''; throw new Error('Wrong PIN.'); }
      unlocked = true; render();
    } catch (err) { error.textContent = err.message; }
  };
  return [h('form', { className: 'pin', onsubmit: submit }, icon('lock'),
    h('h1', {}, isNew ? 'Choose a parent PIN' : 'Parents only'),
    h('p', { className: 'muted' }, isNew ? 'One PIN for this device. You need it to add or remove music, so keep it secret from the kids. It is stored protected, only on this device.' : 'Enter your PIN to manage the music.'),
    email, input, again, error, h('button', { className: 'btn' }, isNew ? 'Save PIN' : 'Unlock'))];
}

function parent() {
  if (!unlocked) return pinScreen();
  sitAt(parentDesk);
  const tabs = { add: 'Add music', approved: `Approved (${mine.tracks.length})`, settings: 'Settings' };
  return [
    h('header', { className: 'bar' }, h('h1', {}, 'Parents'),
      h('button', { className: 'btn ghost', onclick: () => { lock(); location.hash = '#/home'; } }, 'Lock')),
    h('div', { className: 'tabs' }, Object.entries(tabs).map(([k, label]) =>
      h('button', { 'aria-pressed': k === tab, onclick: () => { tab = k; render(); } }, label))),
    ...{ add: addTab, approved: approvedTab, settings: settingsTab }[tab]()
  ];
}

// Reached only by its address (#/manage). The server refuses everyone except the manager's Google account.
let opened = false;
function manage() {
  if (!opened) return managerSignIn();
  sitAt(managerDesk);
  const tabs = { add: 'Add music', approved: `Main list (${main.tracks.length})` };
  const own = [...state.tracks, ...state.parked].filter(t => !main.has(t.id));
  return [
    h('header', { className: 'bar' }, h('h1', {}, 'Main list'), h('button', { className: 'btn ghost', onclick: () => {
      if (server.unsaved() && !confirm('Some changes are not saved yet. Leave anyway?')) return;
      server.signOut(); opened = false; sitAt(null); location.hash = '#/home';
    } }, 'Sign out')),
    h('p', { className: 'muted', id: 'saving', role: 'status' }, savingNote),
    own.length ? h('button', { className: 'btn ghost', onclick: () => {
      const albums = state.albums.map(a => ({ ...a }));
      main.add(own); own.forEach(t => main.setPicture({ id: t.artistId, thumb: state.artists[t.artistId] }));
      for (const a of albums) { const tracks = main.byIds(a.trackIds); if (tracks.length && !main.hasAlbum(a.id)) main.addAlbum(a, tracks); }
      store.followMain(); toast(`${songs(own.length)} added to the main list`); render();
    } }, `Add this device's ${songs(own.length)}`) : null,
    h('div', { className: 'tabs' }, Object.entries(tabs).map(([k, label]) =>
      h('button', { 'aria-pressed': k === tab, onclick: () => { tab = k; render(); } }, label))),
    ...(tab === 'add' ? addTab() : approvedTab())
  ];
}
let savingNote = '';
server.onSaving((note, failed) => {
  savingNote = note;
  const el = $('#saving'); if (el) el.textContent = note;
  if (failed) toast(note);
});
window.addEventListener('beforeunload', e => { if (server.unsaved()) e.preventDefault(); });

// The sign-in lasts an hour. When it ends, unsaved changes stay in this window until the next sign-in.
server.onExpired(() => { opened = false; if (location.hash === '#/manage') setTimeout(render); });

function managerSignIn() {
  const place = h('div', { className: 'google' }), error = h('p', { className: 'error', role: 'alert' });
  const enter = token => server.signIn(token)
    .then(() => {
      opened = true; store.followMain();
      if (!mine.tracks.length && main.tracks.length) { store.approveAllOfMain(); toast('Your music is now on this device'); }
      render();
    })
    .catch(e => { server.signOut(); error.textContent = e.message; });
  if (server.managerCode()) enter(server.managerCode());
  googleButton(place, enter).catch(e => { error.textContent = e.message; });
  return [h('div', { className: 'pin' }, icon('lock'), h('h1', {}, 'Manager'),
    h('p', { className: 'muted' }, server.unsaved() ? 'Your sign-in ended. Sign in again to save your last changes.' : 'Sign in to edit the main list.'), place, error)];
}

async function busy(button, job) {
  button.disabled = true;
  try { await job(); } catch (e) { toast(e.message); } finally { button.disabled = false; }
}

function addTab() {
  const go = h('button', { className: 'btn' }, 'Search');
  const { src, list, hint, none } = desk;
  const find = q => busy(go, async () => {
    const found = mode === 'albums' ? { albums: await src.findAlbums(q) }
      : mode === 'artists' && !/^https?:/.test(q) ? { artists: await src.findArtists(q) }
      : songResults(await src.findSongs(q), page => src.findSongs(q, page));
    if (desk?.list === list) { results = found; render(); }
  });
  const run = e => { e.preventDefault(); const q = parentQuery.trim(); if (q || src === catalog) find(q); };
  // Parents see the whole main list right away, because reading it is free.
  if (!results && src === catalog && main.tracks.length) find(parentQuery.trim());
  return [
    h('form', { className: 'find', onsubmit: run },
      h('input', { type: 'search', dir: 'auto', value: parentQuery, 'aria-label': hint, placeholder: hint,
        oninput: e => { parentQuery = e.target.value; } }), go),
    h('div', { className: 'tabs small' }, [['artists', 'Artists'], ['albums', 'Albums'], ['songs', 'Songs']].map(([m, label]) =>
      h('button', { 'aria-pressed': m === mode, onclick: () => { mode = m; results = null; render(); } }, label))),
    results?.back && h('button', { className: 'btn ghost', onclick: () => { results = results.back; render(); } }, icon('back'), 'Back to results'),
    results?.artists ? artistResults() : results?.albums && !results.tracks ? albumResults(results.albums) : results ? pickList() : h('p', { className: 'muted' }, src === catalog && !main.tracks.length ? (server.mainLoaded ? 'The music list is still empty.' : 'The music list could not be loaded. Check the internet connection.') : none)
  ];
}

const songResults = (page, more, extra = {}) => ({ ...page, more, ...extra, picked: new Set(), query: '' });

const albumCount = n => `${n} ${n === 1 ? 'album' : 'albums'}`;
const saveAlbums = (list, found) => found.reduce((n, x) => n + list.addAlbum(x.album, x.tracks), 0);
// For artists approved earlier.
const findAlbumsFor = (a, button) => busy(button, async () => {
  const { src, list } = desk;
  button.textContent = 'Finding…';
  try {
    const found = await src.wholeArtistAlbums(a);
    if (!found.length) throw new Error(`No albums found for ${a.name}. Search under Add music > Albums, or paste an album link.`);
    const added = saveAlbums(list, found);
    toast(`${a.name}: ${albumCount(found.length)}, ${songs(added)} added`);
  } finally { refresh(list); }
});

// One click: approve everything by an artist, or a whole album.
const addArtist = (a, button) => busy(button, async () => {
  const { src, list } = desk;
  button.textContent = 'Adding…';
  try {
    let problem = '';
    const [tracks, albums] = await Promise.all([src.wholeArtist(a.id),
      src.wholeArtistAlbums(a).catch(e => { problem = ` Albums failed: ${e.message}`; return []; })]);
    if (!tracks.length && !albums.length) throw new Error(problem || 'No playable songs found for this artist. Try adding an album.');
    list.setPicture(a);
    const added = list.add(tracks) + saveAlbums(list, albums);
    list.markArtist(a.id);
    toast(`${a.name}: ${songs(added)} added, ${albumCount(albums.length)}.${problem}`);
  } finally { refresh(list); }
});
const addAlbum = (a, button) => busy(button, async () => {
  const { src, list } = desk;
  button.textContent = 'Adding…';
  try {
    const tracks = await src.wholeAlbum(a.id);
    if (!tracks.length) throw new Error('No playable songs found in this album.');
    list.addAlbum(a, tracks);
    toast(`${a.title}: ${songs(tracks.length)} approved`);
  } finally { refresh(list); }
});
const openArtist = (a, button) => busy(button, async () => {
  const { src, list } = desk;
  const back = results;
  const [page, albums] = await Promise.all([src.artistSongs(a.id), src.artistAlbums(a).catch(() => [])]);
  if (desk?.list !== list) return;
  results = songResults(page, p => src.artistSongs(a.id, p), { from: a, albums, back, pages: {} });
  render(); scrollTo(0, 0);
});
const openAlbum = (a, button) => busy(button, async () => {
  const { src, list } = desk;
  const back = results;
  const page = await src.albumSongs(a.id);
  if (desk?.list !== list) return;
  results = songResults(page, p => src.albumSongs(a.id, p), { album: a, back });
  render(); scrollTo(0, 0);
});
// Inside an artist: show one album's songs under the slider, or all songs again.
async function chooseAlbum(a) {
  const current = results, { src } = desk;
  try {
    if (a) current.pages[a.id] ||= songResults(await src.albumSongs(a.id), p => src.albumSongs(a.id, p), { album: a });
    current.selected = a?.id;
    if (results === current) { render(); const list = $('.song-scroll'); if (list) list.scrollTop = 0; }
  } catch (e) { toast(e.message); }
}
const albumAddButton = a => desk.list.hasAlbum(a.id)
  ? h('button', { className: 'btn ghost', disabled: true }, 'Added')
  : h('button', { className: 'btn', 'aria-label': `Add album ${a.title}`, onclick: e => addAlbum(a, e.currentTarget) }, 'Add album');
const artistAddButton = a => {
  const has = desk.list.hasArtist(a.id);
  return h('button', { className: has ? 'btn ghost' : 'btn', 'aria-label': `${has ? 'Update' : 'Add artist'} ${a.name}`,
    title: has ? 'Look for new songs and albums' : 'Add this artist with their songs and albums', onclick: e => addArtist(a, e.currentTarget) }, has ? 'Update' : 'Add artist');
};

function albumResults(list) {
  if (!list.length) return h('p', { className: 'muted' }, 'No albums found. You can also paste an album link from YouTube Music.');
  return h('ul', { className: 'rows' }, list.map(a => h('li', { className: 'row' },
    h('button', { className: 'row-main', onclick: e => openAlbum(a, e.currentTarget) }, img(a.thumb),
      h('span', { className: 'names' }, text('b', a.title), text('small', `${a.by ? `${a.by} · ` : ''}${songs(a.count)}`))),
    albumAddButton(a))));
}

function artistResults() {
  if (!results.artists.length) return h('p', { className: 'muted' }, 'No artists found.');
  return h('ul', { className: 'rows' }, results.artists.map(a => {
    const n = desk.list.tracks.filter(t => t.artistId === a.id).length;
    return h('li', { className: 'row' },
      h('button', { className: 'row-main', onclick: e => openArtist(a, e.currentTarget) }, img(a.thumb, 'round'),
        h('span', { className: 'names' }, text('b', a.name), h('small', {}, desk.list.hasArtist(a.id) ? `Added · ${songs(n)}` : n ? `${songs(n)} approved` : 'Tap to see songs and albums'))),
      artistAddButton(a));
  }));
}

function pickList() {
  const { from } = results, { list: target } = desk;
  const view = results.pages?.[results.selected] || results;
  const { picked, album: record } = view;
  const head = [];
  if (from) {
    head.push(h('header', { className: 'bar' }, text('h2', from.name), artistAddButton(from)));
    if (results.albums.length) head.push(slider(results.albums.map(a => tile(a.thumb, a.title, desk.list.hasAlbum(a.id) ? 'Added' : `${a.by ? `${a.by} · ` : ''}${songs(a.count)}`, a === record, () => chooseAlbum(a)))));
  }
  if (record || from) head.push(listHead(record?.title, from && (() => chooseAlbum(null)), record && albumAddButton(from ? { ...record, artistId: from.id } : record)));
  if (!view.tracks.length) return h('div', {}, head, h('p', { className: 'muted' }, 'No playable songs found. Try a different search or paste a link.'));

  const visible = () => view.query.trim() ? searchTracks(view.tracks, view.query) : view.tracks;
  const open = () => visible().filter(t => !target.has(t.id));
  const allPicked = () => open().length > 0 && open().every(t => picked.has(t.id));
  const approveBtn = h('button', { className: 'btn', onclick: () => {
    if (from) target.setPicture(from);
    const n = target.add(view.tracks.filter(t => picked.has(t.id)));
    picked.clear(); toast(`${songs(n)} approved`); render();
  } });
  // Works on the songs shown, so searching first and then selecting picks only the matches.
  const allBtn = h('button', { className: 'btn ghost', onclick: () => {
    const clear = allPicked();
    open().forEach(t => clear ? picked.delete(t.id) : picked.add(t.id)); update();
  } });
  const box = h('div', { className: 'song-scroll', 'data-keep': 'songs' });
  const sync = () => {
    approveBtn.textContent = `Approve ${songs(picked.size)}`; approveBtn.disabled = !picked.size;
    allBtn.textContent = allPicked() ? 'Clear all' : 'Select all'; allBtn.disabled = !open().length;
  };
  const pickRow = t => {
    const done = target.has(t.id);
    return h('li', { className: 'row' },
      h('label', { className: 'row-main' },
        h('input', { type: 'checkbox', checked: done || picked.has(t.id), disabled: done,
          onchange: e => { e.target.checked ? picked.add(t.id) : picked.delete(t.id); sync(); } }),
        img(t.thumb), h('span', { className: 'names' }, text('b', t.title), text('small', done ? `${t.artist} · Approved` : t.artist))),
      iconBtn('play', `Listen to ${t.title}`, () => pl.play([t], 0, { preview: true })),
      h('span', { className: 'time' }, clock(t.dur)));
  };
  const more = view.next && h('button', { className: 'btn ghost', onclick: e => busy(e.currentTarget, async () => {
    const page = await view.more(view.next);
    const seen = new Set(view.tracks.map(t => t.id));
    view.tracks.push(...page.tracks.filter(t => !seen.has(t.id))); view.next = page.next;
    refresh(target);
  }) }, 'Load more');
  const update = () => {
    const list = visible();
    box.replaceChildren(...[list.length ? h('ul', { className: 'rows' }, list.map(pickRow)) : noMatch(), more].filter(Boolean));
    sync();
  };
  update();
  return h('div', {}, head, filterBox(view.query, e => { view.query = e.target.value; update(); }),
    h('div', { className: 'actions' }, allBtn, approveBtn), box);
}

function approvedTab() {
  const { list: target, src } = desk;
  const remove = ids => { target.remove(ids); pl.dropFromQueue(target === main ? store.followMain() : ids); render(); };
  const list = target.artists();
  if (!list.length) return [h('p', { className: 'muted' }, 'Nothing here yet. Add songs from the first tab.')];
  const records = target.albums();
  return [records.length && h('h2', {}, 'Albums'), ...records.map(a => h('div', { className: 'row' }, img(a.thumb),
    h('span', { className: 'names' }, text('b', a.title), text('small', `${a.artist} · ${songs(a.tracks.length)}`)),
    h('button', { className: 'btn ghost danger', onclick: () => {
      if (confirm(`Remove ${a.title} and its ${songs(a.tracks.length)}?`)) remove(a.trackIds);
    } }, 'Remove'))), h('h2', {}, 'Artists'), ...list.map(a => h('details', {}, h('summary', {}, text('b', a.name), ` · ${songs(a.tracks.length)}`),
    src === youtube ? h('button', { className: 'btn ghost', onclick: e => findAlbumsFor(a, e.currentTarget) }, 'Find albums') : null, ' ',
    h('button', { className: 'btn ghost danger', onclick: () => {
      if (confirm(`Remove all songs by ${a.name}?`)) remove(a.tracks.map(t => t.id));
    } }, 'Remove artist'),
    h('ul', { className: 'rows' }, a.tracks.map(t => h('li', { className: 'row' },
      img(t.thumb), h('span', { className: 'names' }, text('b', t.title)),
      h('button', { className: 'btn ghost danger', onclick: () => remove([t.id]) }, 'Remove'))))))];
}

function settingsTab() {
  const email = h('input', { type: 'email', autocomplete: 'email', placeholder: 'Your email', 'aria-label': 'Parent email', required: true, value: store.parentEmail });
  const pin = h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'New PIN', 'aria-label': 'New PIN', maxLength: 12 });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try { toast(`${songs(store.importList(await file.files[0].text()))} added`); render(); }
    catch (e) { toast(e instanceof SyntaxError ? 'This file cannot be read.' : e.message); }
  } });
  const paste = h('textarea', { rows: 3, placeholder: 'Or paste a copied list here', 'aria-label': 'Paste a list' });
  return [
    h('div', { className: 'setting' }, h('h2', {}, 'Move the list to another device'),
      h('p', { className: 'muted' }, 'Each device keeps its own list. Copy it here and paste it there. The PIN is not included. Only songs from the KidTunes music list can be added.'),
      h('div', { className: 'actions' },
        h('button', { className: 'btn ghost', onclick: () => navigator.clipboard.writeText(store.exportList()).then(() => toast('List copied'), () => toast('Copying was blocked')) }, 'Copy list'),
        h('button', { className: 'btn ghost', onclick: () => { picking = true; file.click(); } }, 'Import file'), file),
      paste, h('button', { className: 'btn ghost', onclick: () => {
        try { toast(`${songs(store.importList(paste.value))} added`); render(); }
        catch (e) { toast(e instanceof SyntaxError ? 'That is not a copied list.' : e.message); }
      } }, 'Add pasted list')),
    h('form', { className: 'setting', onsubmit: async e => { e.preventDefault(); await store.setEmail(email.value.trim()); toast('Email saved'); } },
      h('h2', {}, 'Parent email'), h('p', { className: 'muted' }, 'Stored encrypted, only on this device.'), email, h('button', { className: 'btn' }, 'Save email')),
    h('form', { className: 'setting', onsubmit: async e => {
      e.preventDefault();
      if (!/^\d{6,12}$/.test(pin.value)) return toast('Use 6 to 12 digits.');
      await store.setPin(pin.value, store.parentEmail); pin.value = ''; toast('PIN changed');
    } }, h('h2', {}, 'Change PIN'), pin, h('button', { className: 'btn' }, 'Change PIN'))
  ];
}

/* ---------- navigation ---------- */
const routes = { home, search, library, artist, album, parent, manage };
let shown = '';
function render() {
  const [name = 'home', arg] = location.hash.replace(/^#\//, '').split('/');
  const page = routes[name] ? name : 'home';
  if (page !== 'parent' && unlocked) lock();
  if (page !== 'parent' && page !== 'manage') sitAt(null);
  const focusId = location.hash;
  const top = shown === focusId ? scrollY : 0;
  const kept = shown === focusId ? [...document.querySelectorAll('[data-keep]')].map(el => [el.dataset.keep, el.scrollLeft, el.scrollTop]) : [];
  $('#view').replaceChildren(...routes[page](arg).filter(Boolean));
  for (const [name, left, down] of kept) {
    const el = document.querySelector(`[data-keep="${name}"]`);
    if (el) { el.scrollLeft = left; el.scrollTop = down; }
  }
  $('#nav').replaceChildren(h('strong', {}, 'KidTunes'), ...[['home', 'Home'], ['search', 'Search'], ['library', 'Liked'], ['parent', 'Parents']].map(([k, label]) =>
    h('a', { href: `#/${k}`, 'aria-current': k === page ? 'page' : null }, icon({ parent: 'lock', library: 'heart' }[k] || k), h('span', {}, label))));
  scrollTo(0, top); shown = focusId;
  markPlaying();
}
const markPlaying = () => document.querySelectorAll('[data-id]').forEach(el => el.classList.toggle('current', el.dataset.id === player.track?.id));
window.addEventListener('hashchange', render);
// Leaving the app locks the parent area.
document.addEventListener('visibilitychange', () => { if (!document.hidden) picking = false;
  else if (unlocked && !picking) { lock(); render(); } });

/* ---------- player dock ---------- */
const title = text('b', ''), by = text('small', ''), at = h('span'), total = h('span');
const bar = h('input', { type: 'range', min: 0, max: 100, value: 0, 'aria-label': 'Song position', onchange: () => { pl.seek(Number(bar.value)); dragging = false; }, oninput: () => { dragging = true; } });
let dragging = false, lastTrack = null;
const playBtn = h('button', { className: 'play', onclick: pl.toggle });
const buttons = h('div', { className: 'buttons' });
$('#controls').append(h('div', { className: 'names' }, title, by), buttons, h('div', { className: 'progress' }, at, bar, total));

pl.onChange(() => {
  const t = player.track;
  $('#dock').hidden = !t; document.body.classList.toggle('docked', !!t);
  if (t) {
    title.textContent = t.title; by.textContent = t.artist;
    playBtn.replaceChildren(icon(player.playing ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
    buttons.replaceChildren(
      iconBtn('shuffle', 'Shuffle', () => pl.setMode('shuffle'), player.shuffle ? 'on' : '', player.shuffle),
      iconBtn('prev', 'Previous', pl.prev), playBtn, iconBtn('next', 'Next', pl.next),
      iconBtn('repeat', 'Repeat song', () => pl.setMode('repeat'), player.repeat ? 'on' : '', player.repeat));
    if (t !== lastTrack && !player.preview) store.addRecent(t.id);
  }
  lastTrack = t; markPlaying();
});
setInterval(() => {
  if (!player.track || dragging) return;
  const p = pl.position();
  bar.max = p.total || 1; bar.value = p.at; at.textContent = clock(p.at); total.textContent = clock(p.total);
}, 500);

// Follow the manager's list: at start, and when the app is opened again later.
let checkedAt = 0;
async function follow() {
  if (location.hash === '#/manage' || Date.now() - checkedAt < 600000) return;
  try {
    await server.loadMain();
    checkedAt = Date.now();
    pl.dropFromQueue(store.followMain());
    render();
  } catch { /* offline: keep playing what is already approved */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) follow(); });
window.addEventListener('hashchange', follow);

render();
follow();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
