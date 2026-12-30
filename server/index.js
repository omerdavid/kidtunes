import { createServer } from './app.js';
import { bucketStorage } from './storage.js';

// On Cloud Run the first two come from Secret Manager.
const { YOUTUBE_API_KEY, MANAGER_HASH, BUCKET, ALLOWED_ORIGINS = '', PORT = 8080 } = process.env;
if (!YOUTUBE_API_KEY || !MANAGER_HASH || !BUCKET) throw new Error('YOUTUBE_API_KEY, MANAGER_HASH and BUCKET are needed');
createServer({
  key: YOUTUBE_API_KEY.trim(), managerHash: MANAGER_HASH.trim(), storage: bucketStorage(BUCKET),
  origins: ALLOWED_ORIGINS.split(',').filter(Boolean)
}).listen(PORT, () => console.log(`KidTunes server on port ${PORT}`));
