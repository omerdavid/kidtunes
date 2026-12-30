import { readFile } from 'node:fs/promises';
import { createServer } from './app.js';

// On Cloud Run both secrets come from Secret Manager: the key as a variable, the families as a file.
const { YOUTUBE_API_KEY, FAMILIES_FILE = '/secrets/families.json', ALLOWED_ORIGINS = '', PORT = 8080 } = process.env;
if (!YOUTUBE_API_KEY) throw new Error('YOUTUBE_API_KEY is missing');

let saved, readAt = 0;
async function families() {
  if (!saved || Date.now() - readAt > 60000) {
    saved = JSON.parse(await readFile(FAMILIES_FILE, 'utf8'));
    readAt = Date.now();
  }
  return saved;
}
createServer({ key: YOUTUBE_API_KEY.trim(), families, origins: ALLOWED_ORIGINS.split(',').filter(Boolean) })
  .listen(PORT, () => console.log(`KidTunes server on port ${PORT}`));
