import { createServer } from './app.js';
import { managerCheck } from './google.js';
import { bucketStorage } from './storage.js';

// On Cloud Run the first two come from Secret Manager.
const { YOUTUBE_API_KEY, MANAGER_EMAIL, GOOGLE_CLIENT_ID, BUCKET, ALLOWED_ORIGINS = '', PORT = 8080 } = process.env;
if (!YOUTUBE_API_KEY || !MANAGER_EMAIL || !GOOGLE_CLIENT_ID || !BUCKET) throw new Error('YOUTUBE_API_KEY, MANAGER_EMAIL, GOOGLE_CLIENT_ID and BUCKET are needed');
createServer({
  key: YOUTUBE_API_KEY.trim(), checkManager: managerCheck({ clientId: GOOGLE_CLIENT_ID, email: MANAGER_EMAIL.trim() }), storage: bucketStorage(BUCKET),
  origins: ALLOWED_ORIGINS.split(',').filter(Boolean)
}).listen(PORT, () => console.log(`KidTunes server on port ${PORT}`));
