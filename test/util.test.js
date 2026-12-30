import test from 'node:test';
import assert from 'node:assert/strict';
import { artistKey, isTopicOf, parseLink, parseDuration, clock, searchTracks } from '../web/util.js';

test('parseLink', () => {
  const v = { video: 'dQw4w9WgXcQ' };
  assert.deepEqual(parseLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x'), v);
  assert.deepEqual(parseLink('https://youtu.be/dQw4w9WgXcQ?si=1'), v);
  assert.deepEqual(parseLink('https://music.youtube.com/playlist?list=PL123'), { list: 'PL123' });
  assert.equal(parseLink('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseLink('baby shark'), null);
});
test('durations', () => {
  assert.equal(parseDuration('PT1H2M3S'), 3723);
  assert.equal(parseDuration('P0D'), 0);
  assert.equal(clock(3723), '1:02:03');
  assert.equal(clock(65), '1:05');
});
test('search covers only the given list, any language', () => {
  const list = [{ title: 'Halo', artist: 'Beyoncé' }, { title: 'יונתן הקטן', artist: 'שירי ילדים' }];
  assert.equal(searchTracks(list, 'beyonce halo').length, 1);
  assert.equal(searchTracks(list, 'יונתן').length, 1);
  assert.equal(searchTracks(list, 'other').length, 0);
  assert.equal(searchTracks(list, ' ').length, 0);
});
test('artist channels with the same name are one artist', () => {
  assert.equal(artistKey('AdeleVEVO'), artistKey('Adele '));
  assert.notEqual(artistKey('Adele'), artistKey('Adel'));
});
test('topic channels match a two-language artist name', () => {
  assert.ok(isTopicOf('Ishay Ribo', 'ישי ריבו Ishay Ribo'));
  assert.ok(!isTopicOf('Ishay Levi', 'ישי ריבו Ishay Ribo'));
  assert.ok(!isTopicOf('Band Covers', 'Band'));
});
