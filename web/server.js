// Talks to the KidTunes server: everyone reads the main list, the manager also changes it.
import { SERVER } from './config.js';
import { main } from './store.js';

// Google's sign-in token. It works for one hour and is kept only until this browser tab is closed.
const CODE = 'kidtunes.manager';
export const managerCode = () => sessionStorage.getItem(CODE);
let expired = () => {};
export const onExpired = fn => { expired = fn; };

export async function call(path, { code, ...options } = {}) {
  let res;
  try { res = await fetch(SERVER + path, { ...options, headers: { ...options.headers, ...(code && { authorization: `Bearer ${code}` }) } }); }
  catch { throw new Error('Cannot reach the KidTunes server. Check the internet connection and your content filter.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && code) { signOut(); expired(); }
  if (!res.ok) throw new Error(data.error?.message || `The server answered ${res.status}.`);
  return data;
}

export let mainLoaded = false;
export async function loadMain() {
  const list = await call('/list');
  if (!Array.isArray(list.tracks)) throw new Error('The music list could not be read.');
  main.data = list; mainLoaded = true;
}

let version = '0', timer, saving = Promise.resolve(), pending = 0;
let report = () => {};
export const onSaving = fn => { report = fn; };
export const unsaved = () => pending > 0;

export async function signIn(code) {
  if (pending) { // Signed in again in the middle of work: keep the changes and save them now.
    await call('/manage', { code });
    sessionStorage.setItem(CODE, code);
    return main.save();
  }
  const data = await call('/manage', { code });
  sessionStorage.setItem(CODE, code);
  main.data = data.list; version = data.version; mainLoaded = true;
}
export function signOut() { sessionStorage.removeItem(CODE); }

// Saves a moment after the last change, one save at a time.
main.save = () => {
  pending++; report('Saving…');
  clearTimeout(timer);
  timer = setTimeout(() => {
    saving = saving.then(async () => {
      const count = pending;
      try {
        ({ version } = await call('/list', { method: 'PUT', code: managerCode(), body: JSON.stringify(main.data), headers: { 'content-type': 'application/json', 'x-version': version } }));
        pending -= count;
        if (!pending) report('All changes saved');
      } catch (e) { report(`Not saved: ${e.message}`, true); }
    });
  }, 400);
};
