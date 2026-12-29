// Official YouTube embedded player. It stays visible while playing, as YouTube's terms require.
let yt, apiReady, wakeLock;
let queue = [], index = -1, failures = 0;
export const player = { track: null, playing: false, shuffle: false, repeat: false, preview: false };
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => fn());

function loadApi() {
  return apiReady ||= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = resolve;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiReady = null; s.remove(); reject(new Error('Cannot reach YouTube. Check the internet connection.')); };
    document.head.append(s);
  });
}

let creating;
function ensurePlayer(id) {
  return creating ||= loadApi().then(() => new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.id = 'yt';
    frame.title = 'YouTube player';
    frame.allow = 'autoplay; encrypted-media';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    // No popups and no top navigation: links in the player cannot open YouTube itself.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
    const q = new URLSearchParams({ enablejsapi: 1, origin: location.origin, playsinline: 1, rel: 0, fs: 0, disablekb: 1, iv_load_policy: 3 });
    frame.src = `https://www.youtube-nocookie.com/embed/${id}?${q}`;
    document.getElementById('video').replaceChildren(frame);
    yt = new YT.Player(frame, { events: { onReady: resolve, onStateChange, onError } });
  })).catch(e => { creating = null; throw e; });
}

function loadedId() {
  try { return new URL(yt.getVideoUrl()).searchParams.get('v'); } catch { return null; }
}

function onStateChange({ data }) {
  if (!player.track) { if (data === 1) yt.stopVideo(); return; }
  if (data === 1) {
    // A suggestion tapped inside the player is not on the approved list: go back to our song.
    const id = loadedId();
    if (id && id !== player.track.id) return yt.loadVideoById(player.track.id);
    failures = 0;
  }
  if (data === 0) return player.repeat ? (yt.seekTo(0), yt.playVideo()) : next();
  if (data === 1 || data === 2) { player.playing = data === 1; keepAwake(player.playing); emit(); }
}

function onError() {
  failures++;
  if (failures < Math.min(queue.length, 5)) return next();
  player.playing = false;
  emit();
  window.dispatchEvent(new CustomEvent('player-error', { detail: 'This song cannot be played right now.' }));
}

async function keepAwake(on) {
  try {
    if (on && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on) await wakeLock?.release();
  } catch { /* unsupported or battery saver */ }
}

async function start() {
  const track = player.track = queue[index];
  emit();
  await ensurePlayer(track.id);
  if (player.track === track) yt.loadVideoById(track.id);
}

export function play(tracks, at = 0, { preview = false } = {}) {
  queue = [...tracks]; index = at; failures = 0; player.preview = preview;
  return start().catch(e => {
    stop();
    window.dispatchEvent(new CustomEvent('player-error', { detail: e.message }));
  });
}
export function toggle() { if (yt && player.track) player.playing ? yt.pauseVideo() : yt.playVideo(); }
export function next() {
  if (!queue.length) return;
  if (player.shuffle && queue.length > 1) {
    index = (index + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length;
  } else index = (index + 1) % queue.length;
  start();
}
export function prev() {
  if (!queue.length) return;
  if (position().at > 4) return seek(0);
  index = (index - 1 + queue.length) % queue.length;
  start();
}
export function stop() {
  queue = []; index = -1; player.track = null; player.playing = false; player.preview = false;
  yt?.stopVideo?.();
  keepAwake(false);
  emit();
}
// Removes songs a parent just unapproved from what is playing.
export function dropFromQueue(ids) {
  if (player.track && ids.includes(player.track.id)) return stop();
  queue = queue.filter(t => !ids.includes(t.id));
  index = queue.findIndex(t => t === player.track);
}
export const seek = sec => yt?.seekTo?.(sec, true);
export const position = () => ({ at: yt?.getCurrentTime?.() || 0, total: yt?.getDuration?.() || player.track?.dur || 0 });
export function setMode(name) { player[name] = !player[name]; emit(); }
