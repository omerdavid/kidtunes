import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, hashCode } from '../server/app.js';

async function setup(t, reply = () => Response.json({ items: [] }), extra = {}) {
  const calls = [];
  let list = [{ name: 'Cohen', hash: hashCode('AAAA-BBBB'), searchesPerDay: 2 }, { name: 'Levi', hash: hashCode('CCCC') }];
  const srv = createServer({
    key: 'SECRETKEY', families: async () => list, origins: ['https://app.example'],
    fetchImpl: async (url, opts) => { calls.push({ url: String(url), opts }); return reply(); }, ...extra
  });
  await new Promise(r => srv.listen(0, r));
  t.after(() => srv.close());
  const get = async (path, code = 'aaaa bbbb', init = {}) => {
    const res = await fetch(`http://localhost:${srv.address().port}${path}`, { headers: { authorization: `Bearer ${code}`, origin: 'https://app.example' }, ...init });
    return { status: res.status, headers: res.headers, text: await res.text() };
  };
  return { calls, get, revoke: () => { list = []; } };
}

test('only valid codes get in, and removing a code takes effect', async t => {
  const { get, calls, revoke } = await setup(t);
  assert.equal((await get('/me')).text, '{"name":"Cohen"}');
  assert.equal((await get('/youtube/search?q=x', 'WRONG')).status, 401);
  assert.equal((await get('/youtube/search?q=x', '', { headers: {} })).status, 401);
  revoke();
  assert.equal((await get('/me')).status, 401);
  assert.equal(calls.length, 0);
});
test('strict safe search is forced and unknown calls or parameters never reach YouTube', async t => {
  const { get, calls } = await setup(t);
  await get('/youtube/search?q=x&safeSearch=none&key=other&forMine=true');
  assert.match(calls[0].url, /safeSearch=strict/);
  assert.doesNotMatch(calls[0].url, /none|key=|forMine|SECRETKEY/);
  assert.equal(calls[0].opts.headers['X-Goog-Api-Key'], 'SECRETKEY');
  for (const p of ['/youtube/captions', '/youtube/constructor', '/youtube/../x', '/youtube/']) assert.equal((await get(p)).status, 404);
  assert.equal((await get('/youtube/search?q=x', 'CCCC', { method: 'POST', headers: {} })).status, 405);
  assert.equal(calls.length, 1);
});
test('each family has its own daily limit, and repeated searches are free', async t => {
  let time = Date.parse('2026-12-30T12:00:00Z');
  const { get, calls } = await setup(t, undefined, { now: () => time });
  for (const q of ['a', 'a', 'b', 'a']) assert.equal((await get(`/youtube/search?q=${q}`)).status, 200);
  assert.equal(calls.length, 2);
  assert.equal((await get('/youtube/search?q=c')).status, 429);
  assert.equal((await get('/youtube/search?q=c', 'CCCC')).status, 200);
  time += 24 * 60 * 60 * 1000;
  assert.equal((await get('/youtube/search?q=d')).status, 200);
});
test('YouTube errors are explained without leaking details', async t => {
  const { get } = await setup(t, () => Response.json({ error: { message: 'SECRETKEY detail', errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 }));
  const res = await get('/youtube/videos?id=x');
  assert.equal(res.status, 429);
  assert.doesNotMatch(res.text, /SECRETKEY|detail/);
});
test('only the KidTunes page may call it from a browser', async t => {
  const { get } = await setup(t);
  assert.equal((await get('/me')).headers.get('access-control-allow-origin'), 'https://app.example');
  assert.equal((await get('/me', '', { headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
});
