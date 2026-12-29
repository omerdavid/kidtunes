import * as store from './store.js';
import * as yt from './youtube.js';
import * as pl from './player.js';
import { clock, searchTracks } from './util.js';
const { state } = store, { player } = pl;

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
  library: 'M4 4h2v16H4zM9 4h2v16H9zM14.2 4.6l1.9-.6 4.7 15.3-1.9.6z',
  lock: 'M12 2a5 5 0 0 0-5 5v3H5v11h14V10h-2V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z',
  play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  next: 'M5 4v16l11-8zM17 4h2v16h-2z', prev: 'M19 4v16L8 12zM5 4h2v16H5z',
  shuffle: 'M17 3l4 4-4 4V8h-2.2L7 18H3v-2h3l7.8-10H17zM3 6h4l2.2 2.8L8 10.4 6 8H3zm14 7 4 4-4 4v-3h-3.2l-2.2-2.8 1.3-1.6L14.8 16H17z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v7h2zM17 17H7v-3l-4 4 4 4v-3h12v-7h-2z',
  heart: 'M12 21 3.6 12.6a5.4 5.4 0 0 1 7.6-7.6l.8.8.8-.8a5.4 5.4 0 0 1 7.6 7.6z',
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
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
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
const songs = n => `${n} ${n === 1 ? 'song' : 'songs'}`;
const shelf = (title, items) => items.length ? h('section', {}, h('h2', {}, title), h('div', { className: 'shelf' }, items)) : null;
const emptyNote = (title, body, link) => h('div', { className: 'empty' }, h('h2', {}, title), h('p', {}, body), link);

/* ---------- kids' screens: these read only the approved list ---------- */
function home() {
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  if (!state.tracks.length) {
    return [h('h1', {}, hello), emptyNote('No music yet', 'Ask a parent to add songs you can listen to.',
      h('a', { className: 'btn', href: '#/parent' }, 'I am a parent'))];
  }
  const recent = store.byIds(state.recent), newest = [...state.tracks].reverse().slice(0, 20);
  const quick = (recent.length ? recent : state.tracks).slice(0, 6);
  return [
    h('h1', {}, hello),
    h('div', { className: 'quick' }, quick.map((t, i) =>
      h('button', { onclick: () => pl.play(quick, i) }, img(t.thumb), text('b', t.title)))),
    shelf('Artists', store.artists().map(artistCard)),
    shelf('Newly added', newest.map(songCard)),
    h('section', {}, h('h2', {}, 'All songs'), rows(state.tracks))
  ];
}

let kidQuery = '';
function search() {
  const out = h('div');
  const update = () => {
    const found = searchTracks(state.tracks, kidQuery);
    const names = new Set(searchTracks(store.artists().map(a => ({ ...a, title: '', artist: a.name })), kidQuery).map(a => a.id));
    const people = store.artists().filter(a => !kidQuery.trim() || names.has(a.id));
    out.replaceChildren(...[
      shelf('Artists', people.map(artistCard)),
      found.length ? h('section', {}, h('h2', {}, 'Songs'), rows(found)) : null,
      kidQuery.trim() && !found.length && !people.length
        ? emptyNote('Not in your music', 'Ask a parent if they can add it.') : null
    ].filter(Boolean));
  };
  const box = h('input', { type: 'search', placeholder: 'Artists or songs', 'aria-label': 'Search your music', value: kidQuery, dir: 'auto',
    oninput: e => { kidQuery = e.target.value; update(); } });
  update();
  return [h('h1', {}, 'Search'), box, out];
}

function library() {
  const liked = store.byIds(state.liked);
  return [h('h1', {}, 'Your Library'),
    h('section', {}, h('h2', {}, 'Liked songs'),
      liked.length ? rows(liked) : h('p', { className: 'muted' }, 'Tap the heart on a song to keep it here.')),
    shelf('Artists', store.artists().map(artistCard))];
}

function artist(id) {
  const a = store.artists().find(x => x.id === id);
  if (!a) return [emptyNote('Artist not found', 'This artist is not in your music.', h('a', { className: 'btn', href: '#/home' }, 'Go home'))];
  return [h('header', { className: 'hero' }, img(a.thumb), h('div', {}, text('h1', a.name), h('p', { className: 'muted' }, songs(a.tracks.length)),
    h('button', { className: 'btn', onclick: () => pl.play(a.tracks) }, icon('play'), 'Play'))), rows(a.tracks)];
}

/* ---------- parent area ---------- */
let picking = false; // the file chooser also hides the page
let unlocked = false, tab = 'add', results = null, mode = 'songs', parentQuery = '';
function lock() {
  unlocked = false; results = null; parentQuery = '';
  if (player.preview) pl.stop();
}

function pinScreen() {
  const isNew = !state.pin;
  const input = h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'PIN', 'aria-label': 'PIN', maxLength: 12 });
  const again = isNew && h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'PIN again', 'aria-label': 'PIN again', maxLength: 12 });
  const error = h('p', { className: 'error', role: 'alert' });
  const submit = async e => {
    e.preventDefault(); error.textContent = '';
    try {
      if (isNew) {
        if (!/^\d{4,12}$/.test(input.value)) throw new Error('Use 4 to 12 digits.');
        if (input.value !== again.value) throw new Error('The two PINs are different.');
        await store.setPin(input.value);
        tab = 'settings';
      } else if (!(await store.checkPin(input.value))) { input.value = ''; throw new Error('Wrong PIN.'); }
      unlocked = true; render();
    } catch (err) { error.textContent = err.message; }
  };
  return [h('form', { className: 'pin', onsubmit: submit }, icon('lock'),
    h('h1', {}, isNew ? 'Choose a parent PIN' : 'Parents only'),
    h('p', { className: 'muted' }, isNew ? 'You need it to add or remove music. Keep it secret from the kids.' : 'Enter your PIN to manage the music.'),
    input, again, error, h('button', { className: 'btn' }, isNew ? 'Save PIN' : 'Unlock'))];
}

function parent() {
  if (!unlocked) return pinScreen();
  const tabs = { add: 'Add music', approved: `Approved (${state.tracks.length})`, settings: 'Settings' };
  return [
    h('header', { className: 'bar' }, h('h1', {}, 'Parents'),
      h('button', { className: 'btn ghost', onclick: () => { lock(); location.hash = '#/home'; } }, 'Lock')),
    h('div', { className: 'tabs' }, Object.entries(tabs).map(([k, label]) =>
      h('button', { 'aria-pressed': k === tab, onclick: () => { tab = k; render(); } }, label))),
    ...{ add: addTab, approved: approvedTab, settings: settingsTab }[tab]()
  ];
}

async function busy(button, job) {
  button.disabled = true;
  try { await job(); } catch (e) { toast(e.message); } finally { button.disabled = false; }
}

function addTab() {
  if (!state.apiKey) {
    return [emptyNote('Connect YouTube first', 'Searching YouTube needs a free API key.',
      h('button', { className: 'btn', onclick: () => { tab = 'settings'; render(); } }, 'Open Settings'))];
  }
  const go = h('button', { className: 'btn' }, 'Search');
  const run = e => {
    e.preventDefault();
    const q = parentQuery.trim();
    if (!q) return;
    busy(go, async () => {
      if (mode === 'artists' && !/^https?:/.test(q)) results = { artists: await yt.findArtists(q) };
      else results = songResults(await yt.findSongs(q), page => yt.findSongs(q, page));
      if (unlocked) render();
    });
  };
  return [
    h('form', { className: 'find', onsubmit: run },
      h('input', { type: 'search', dir: 'auto', value: parentQuery, 'aria-label': 'Search YouTube', placeholder: 'Search YouTube or paste a link',
        oninput: e => { parentQuery = e.target.value; } }), go),
    h('div', { className: 'tabs small' }, ['songs', 'artists'].map(m =>
      h('button', { 'aria-pressed': m === mode, onclick: () => { mode = m; results = null; render(); } }, m === 'songs' ? 'Songs' : 'Artists'))),
    results?.artists ? artistResults() : results ? pickList() : h('p', { className: 'muted' }, 'Kids can only find and play what you approve here.')
  ];
}

const songResults = (page, more, from) => ({ ...page, more, from, picked: new Set() });

function artistResults() {
  if (!results.artists.length) return h('p', { className: 'muted' }, 'No artists found.');
  return h('ul', { className: 'rows' }, results.artists.map(a => h('li', { className: 'row' },
    img(a.thumb, 'round'), h('span', { className: 'names' }, text('b', a.name)),
    h('button', { className: 'btn ghost', onclick: e => busy(e.currentTarget, async () => {
      results = songResults(await yt.artistSongs(a.id), page => yt.artistSongs(a.id, page), a);
      if (unlocked) render();
    }) }, 'Choose songs'))));
}

function pickList() {
  const open = results.tracks.filter(t => !store.isApproved(t.id));
  const { picked } = results;
  const approveBtn = h('button', { className: 'btn', onclick: () => {
    if (results.from) state.artists[results.from.id] = results.from.thumb;
    const n = store.approve(results.tracks.filter(t => picked.has(t.id)));
    picked.clear(); toast(`${songs(n)} approved`); render();
  } });
  const sync = () => { approveBtn.textContent = `Approve ${songs(picked.size)}`; approveBtn.disabled = !picked.size; };
  sync();
  if (!results.tracks.length) return h('p', { className: 'muted' }, 'No playable songs found. Try a different search or paste a link.');
  return h('div', {},
    results.from && text('h2', results.from.name),
    h('div', { className: 'actions' },
      h('button', { className: 'btn ghost', disabled: !open.length, onclick: () => {
        const all = open.every(t => picked.has(t.id));
        open.forEach(t => all ? picked.delete(t.id) : picked.add(t.id)); render();
      } }, open.length && open.every(t => picked.has(t.id)) ? 'Clear all' : 'Select all'), approveBtn),
    h('ul', { className: 'rows' }, results.tracks.map(t => {
      const done = store.isApproved(t.id);
      return h('li', { className: 'row' },
        h('label', { className: 'row-main' },
          h('input', { type: 'checkbox', checked: done || picked.has(t.id), disabled: done,
            onchange: e => { e.target.checked ? picked.add(t.id) : picked.delete(t.id); sync(); } }),
          img(t.thumb), h('span', { className: 'names' }, text('b', t.title), text('small', done ? `${t.artist} · Approved` : t.artist))),
        iconBtn('play', `Listen to ${t.title}`, () => pl.play([t], 0, { preview: true })),
        h('span', { className: 'time' }, clock(t.dur)));
    })),
    results.next && h('button', { className: 'btn ghost', onclick: e => busy(e.currentTarget, async () => {
      const current = results, page = await current.more(current.next);
      const seen = new Set(current.tracks.map(t => t.id));
      current.tracks.push(...page.tracks.filter(t => !seen.has(t.id))); current.next = page.next;
      if (unlocked) render();
    }) }, 'Load more'));
}

function approvedTab() {
  const remove = ids => { store.unapprove(ids); pl.dropFromQueue(ids); render(); };
  const list = store.artists();
  if (!list.length) return [h('p', { className: 'muted' }, 'Nothing approved yet. Add songs from the first tab.')];
  return list.map(a => h('details', {}, h('summary', {}, text('b', a.name), ` · ${songs(a.tracks.length)}`),
    h('button', { className: 'btn ghost danger', onclick: () => {
      if (confirm(`Remove all songs by ${a.name}?`)) remove(a.tracks.map(t => t.id));
    } }, 'Remove artist'),
    h('ul', { className: 'rows' }, a.tracks.map(t => h('li', { className: 'row' },
      img(t.thumb), h('span', { className: 'names' }, text('b', t.title)),
      h('button', { className: 'btn ghost danger', onclick: () => remove([t.id]) }, 'Remove'))))));
}

function settingsTab() {
  const key = h('input', { type: 'password', autocomplete: 'off', value: state.apiKey, placeholder: 'AIza…', 'aria-label': 'YouTube API key' });
  const pin = h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', placeholder: 'New PIN', 'aria-label': 'New PIN', maxLength: 12 });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try { toast(`${songs(store.importList(await file.files[0].text()))} added`); render(); }
    catch (e) { toast(e instanceof SyntaxError ? 'This file cannot be read.' : e.message); }
  } });
  const paste = h('textarea', { rows: 3, placeholder: 'Or paste a copied list here', 'aria-label': 'Paste a list' });
  return [
    h('form', { className: 'setting', onsubmit: e => { e.preventDefault(); state.apiKey = key.value.trim(); store.save(); toast('API key saved'); render(); } },
      h('h2', {}, 'YouTube API key'), h('p', { className: 'muted' }, 'Stored only on this device.'), key, h('button', { className: 'btn' }, 'Save key')),
    h('div', { className: 'setting' }, h('h2', {}, 'Move the list to another device'),
      h('p', { className: 'muted' }, 'Each device keeps its own list. Copy it here and paste it there. The PIN and API key are not included.'),
      h('div', { className: 'actions' },
        h('button', { className: 'btn ghost', onclick: () => navigator.clipboard.writeText(store.exportList()).then(() => toast('List copied'), () => toast('Copying was blocked')) }, 'Copy list'),
        h('button', { className: 'btn ghost', onclick: () => { picking = true; file.click(); } }, 'Import file'), file),
      paste, h('button', { className: 'btn ghost', onclick: () => {
        try { toast(`${songs(store.importList(paste.value))} added`); render(); }
        catch (e) { toast(e instanceof SyntaxError ? 'That is not a copied list.' : e.message); }
      } }, 'Add pasted list')),
    h('form', { className: 'setting', onsubmit: async e => {
      e.preventDefault();
      if (!/^\d{4,12}$/.test(pin.value)) return toast('Use 4 to 12 digits.');
      await store.setPin(pin.value); pin.value = ''; toast('PIN changed');
    } }, h('h2', {}, 'Change PIN'), pin, h('button', { className: 'btn' }, 'Change PIN'))
  ];
}

/* ---------- navigation ---------- */
const routes = { home, search, library, artist, parent };
let shown = '';
function render() {
  const [name = 'home', arg] = location.hash.replace(/^#\//, '').split('/');
  const page = routes[name] ? name : 'home';
  if (page !== 'parent' && unlocked) lock();
  const focusId = location.hash;
  const top = shown === focusId ? scrollY : 0;
  $('#view').replaceChildren(...routes[page](arg).filter(Boolean));
  $('#nav').replaceChildren(h('strong', {}, 'KidTunes'), ...[['home', 'Home'], ['search', 'Search'], ['library', 'Library'], ['parent', 'Parents']].map(([k, label]) =>
    h('a', { href: `#/${k}`, 'aria-current': k === page ? 'page' : null }, icon(k === 'parent' ? 'lock' : k), h('span', {}, label))));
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

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
