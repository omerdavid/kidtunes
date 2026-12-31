// "Sign in with Google", loaded only on the manager's page.
import { GOOGLE_CLIENT_ID } from './config.js';

let ready;
const load = () => ready ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.onload = resolve;
  s.onerror = () => { ready = null; s.remove(); reject(new Error('Cannot reach Google sign-in. Check the internet connection and your content filter.')); };
  document.head.append(s);
});
export async function googleButton(place, onToken) {
  await load();
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: r => onToken(r.credential) });
  google.accounts.id.renderButton(place, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
}
