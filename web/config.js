// Public address of the KidTunes server. Not a secret.
const LIVE = '';
export const SERVER = location.hostname === 'localhost' ? 'http://localhost:8080' : LIVE;
