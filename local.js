// Runs all of KidTunes on this computer: node local.js   (page on :5173, server on :8080)
// The main list is kept in .local/, separate from the live one. The YouTube key is read from
// Google Secret Manager at every start and is never written to disk.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './server/app.js';
import { managerCheck } from './server/google.js';

const root = path.dirname(fileURLToPath(import.meta.url)), data = path.join(root, '.local');
mkdirSync(data, { recursive: true });

const page = 'http://localhost:5173/#/manage', fromIcon = process.argv.includes('--icon');
const openPage = () => { if (fromIcon) execFileSync('cmd.exe', ['/c', 'start', '', page]); };
// Started from the icon there is no window, so problems are shown in a message box.
function stop(message) {
  console.error(message);
  if (fromIcon) {
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName PresentationFramework; [Windows.MessageBox]::Show($env:TEXT, "KidTunes") | Out-Null'], { env: { ...process.env, TEXT: message } });
  }
  process.exit(1);
}
process.on('uncaughtException', e => stop(`KidTunes stopped: ${e.message}`));
if (!process.env.KIDTUNES_CHILD && await fetch('http://localhost:5173/').then(x => x.ok, () => false)) {
  console.log('KidTunes is already running.');
  openPage();
  process.exit(0);
}

// NetSpark re-signs web traffic. Windows trusts its certificate, Node has to be told at start.
if (process.platform === 'win32' && !process.env.NODE_EXTRA_CA_CERTS) {
  const pem = path.join(data, 'filter-ca.pem');
  writeFileSync(pem, execFileSync('powershell.exe', ['-NoProfile', '-Command',
    "Get-ChildItem Cert:\\LocalMachine\\Root, Cert:\\CurrentUser\\Root | Where-Object Subject -match 'netspark' | ForEach-Object { '-----BEGIN CERTIFICATE-----'; [Convert]::ToBase64String($_.RawData, 'InsertLineBreaks'); '-----END CERTIFICATE-----' }"]));
  process.exit(spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, NODE_EXTRA_CA_CERTS: pem, KIDTUNES_CHILD: '1' } }).status ?? 1);
}

// Google's command-line tool, run through its own Python so a missing gcloud.cmd does not matter.
const sdk = path.join(process.env.LOCALAPPDATA || '', 'Google/Cloud SDK/google-cloud-sdk');
function gcloud(args, stdio) {
  const roots = path.join(data, 'ca-bundle.pem');
  writeFileSync(roots, [path.join(sdk, 'lib/third_party/botocore/cacert.pem'), process.env.NODE_EXTRA_CA_CERTS]
    .filter(f => f && existsSync(f)).map(f => readFileSync(f, 'utf8').replace(/\r/g, '')).join('\n'));
  // Certificates are still checked. Only the strict format rule is off, because NetSpark's lacks an optional field.
  const start = 'import _ssl, ssl, sys, runpy; _ssl.VERIFY_X509_STRICT = 0; ssl.VERIFY_X509_STRICT = ssl.VerifyFlags(0); sys.argv = sys.argv[1:]; sys.path.insert(0, __import__("os").path.dirname(sys.argv[0])); runpy.run_path(sys.argv[0], run_name="__main__")';
  return spawnSync(path.join(sdk, 'platform/bundledpython/python.exe'), ['-c', start, path.join(sdk, 'lib/gcloud.py'), ...args],
    { stdio, encoding: 'utf8', env: { ...process.env, CLOUDSDK_CORE_CUSTOM_CA_CERTS_FILE: roots } });
}
function getKey() {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY;
  const read = () => gcloud(['secrets', 'versions', 'access', 'latest', '--secret=youtube-api-key', '--project=kidtunes-519312', '--quiet'], ['ignore', 'pipe', 'pipe']);
  console.log('Getting the YouTube key from Google Secret Manager...');
  let result = read();
  if (result.status !== 0 && /auth login|reauth|invalid_grant|credentials/i.test(result.stderr)) {
    console.log('Please sign in to Google in the browser window that opens.');
    gcloud(['auth', 'login'], 'inherit');
    result = read();
  }
  if (result.status === 0 && result.stdout.trim()) return result.stdout.trim();
  stop('Could not get the YouTube key from Google:\n' + (result.error?.message || result.stderr || 'no answer').slice(0, 600));
}
const key = getKey();

const config = readFileSync(path.join(root, 'web/config.js'), 'utf8');
const live = /SERVER = '([^']+)'/.exec(config)[1], clientId = /GOOGLE_CLIENT_ID = '([^']+)'/.exec(config)[1];
const file = path.join(data, 'main-list.json');
const read = () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
const storage = {
  read: async () => read(),
  write: async (text, version) => {
    if (version !== (read()?.version ?? '0')) return null;
    const next = String(Number(version) + 1);
    writeFileSync(file, JSON.stringify({ text, version: next }));
    return next;
  }
};
// Only this computer can reach this server, so any real Google sign-in is accepted here.
const google = managerCheck({ clientId, email: '' });
const checkManager = async token => (await google(token) === 'signin' ? 'signin' : 'ok');
createServer({ key, storage, origins: ['http://localhost:5173'], checkManager }).listen(8080, 'localhost');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  const name = path.normalize(new URL(req.url, 'http://x').pathname).replace(/^[\\/]+/, '') || 'index.html';
  const full = path.join(root, 'web', name);
  if (!full.startsWith(path.join(root, 'web') + path.sep) || !existsSync(full) || !types[path.extname(full)]) { res.writeHead(404); return res.end(); }
  let body = readFileSync(full);
  if (/\.(html|js)$/.test(full)) body = body.toString().replaceAll(live, 'http://localhost:8080');
  res.writeHead(200, { 'content-type': types[path.extname(full)], 'cache-control': 'no-store' });
  res.end(body);
}).listen(5173, 'localhost', () => {
  console.log('\nKidTunes is running. \n  Kids and parents: http://localhost:5173\n  Manager:          http://localhost:5173/#/manage\n');
  openPage();
});
