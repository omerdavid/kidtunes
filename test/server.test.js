import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanList, createServer, hashCode, newCode } from '../server/app.js';

const song = (id, extra) => ({ id: id.padEnd(11, '_'), title: 'T', artist: 'A', artistId: 'UC1', thumb: 'https://i.ytimg.com/x.jpg', dur: 5, ...extra });
export function memory() {
  let file = null;
  return {
    read: async () => file && { ...file },
    write: async (text, version) => (version === (file?.version ?? '0') ? (file = { text, version: String(Number(version) + 1) }).version : null)
  };
}
async function setup(t, reply = () => Response.json({ items: [] })) {
  const calls = [], code = newCode();
  const srv = createServer({
    key: 'SECRETKEY', managerHash: hashCode(code), origins: ['https://app.example'], storage: memory(),
    fetchImpl: async (url, opts) => { calls.push({ url: String(url), opts }); return reply(); }
  });
  await new Promise(r => srv.listen(0, r));
  t.after(() => srv.close());
  const get = async (path, { as = code, ...init } = {}) => {
    const res = await fetch(`http://localhost:${srv.address().port}${path}`, { ...init, headers: { origin: 'https://app.example', ...(as && { authorization: `Bearer ${as}` }), ...init.headers } });
    return { status: res.status, headers: res.headers, text: await res.text() };
  };
  const put = (list, version, as) => get('/list', { as, method: 'PUT', body: typeof list === 'string' ? list : JSON.stringify(list), headers: { 'x-version': version } });
  return { calls, get, put };
}

test('without the manager code only the main list can be read', async t => {
  const { get, put, calls } = await setup(t);
  for (const as of ['', 'WRONG']) {
    assert.equal((await get('/list', { as })).status, 200);
    assert.equal((await get('/manage', { as })).status, 401);
    assert.equal((await get('/youtube/search?q=x', { as })).status, 401);
    assert.equal((await put({ tracks: [song('a')], albums: [] }, '0', as || 'x')).status, 401);
  }
  assert.equal(JSON.parse((await get('/list')).text).tracks.length, 0);
  assert.equal(calls.length, 0);
});
test('the manager changes the list, and an outdated window cannot overwrite it', async t => {
  const { get, put } = await setup(t);
  assert.equal((await put({ tracks: [song('a')], albums: [] }, '0')).status, 200);
  assert.equal(JSON.parse((await get('/list', { as: '' })).text).tracks.length, 1);
  assert.equal((await put({ tracks: [], albums: [] }, '0')).status, 409);
  assert.equal((await put('not json', '1')).status, 400);
  assert.equal((await put({ nothing: 1 }, '1')).status, 400);
  const { version, list } = JSON.parse((await get('/manage')).text);
  assert.deepEqual([version, list.tracks.length], ['1', 1]);
});
test('unexpected data is dropped from the list', () => {
  const out = cleanList({ tracks: [song('a', { evil: 1, thumb: 'javascript:x' }), song('bad id!!')], albums: [{ id: 'P', title: 'x', trackIds: ['a__________', 'zzz'] }, { id: 'Q', title: 'y', trackIds: ['zzz'] }], artists: { UC1: 'http://x' }, extra: 1 });
  assert.deepEqual(Object.keys(out), ['tracks', 'albums', 'artists', 'whole']);
  assert.deepEqual([out.tracks.length, out.tracks[0].thumb, out.tracks[0].evil], [1, '', undefined]);
  assert.deepEqual(out.albums.map(a => a.trackIds), [['a__________']]);
  assert.deepEqual(out.artists, {});
});
test('strict safe search is forced, repeats are free, unknown calls never reach YouTube', async t => {
  const { get, calls } = await setup(t);
  for (let i = 0; i < 2; i++) await get('/youtube/search?q=x&safeSearch=none&key=other&forMine=true');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /safeSearch=strict/);
  assert.doesNotMatch(calls[0].url, /none|key=|forMine|SECRETKEY/);
  for (const p of ['/youtube/captions', '/youtube/constructor', '/youtube/../x', '/youtube/']) assert.equal((await get(p)).status, 404);
  assert.equal((await get('/youtube/search?q=y', { method: 'POST' })).status, 404);
  assert.equal(calls.length, 1);
});
test('YouTube errors are explained without leaking details', async t => {
  const { get } = await setup(t, () => Response.json({ error: { message: 'SECRETKEY detail', errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 }));
  const res = await get('/youtube/videos?id=x');
  assert.equal(res.status, 429);
  assert.doesNotMatch(res.text, /SECRETKEY|detail/);
});
test('other websites get no access', async t => {
  const { get } = await setup(t);
  assert.equal((await get('/list', { headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
});
