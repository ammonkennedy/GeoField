import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSatelliteLoader, satelliteParentCrop } from '../src/lib/satellite-map.ts';
const signal = () => new AbortController().signal;
const tile = () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
test('uses detailed imagery directly when available', async () => {
  const load = createSatelliteLoader(async () => tile(), async () => { throw new Error('Unexpected fallback'); });
  assert.deepEqual([...new Uint8Array((await load('geofield-satellite://tile/21/100/101', signal())).data)], [1, 2, 3]);
});
test('missing high zoom tiles fall back to correctly positioned parent and reuse session cache', async () => {
  const requests: string[] = [];
  const load = createSatelliteLoader(async url => {
    requests.push(String(url));
    return String(url).includes('/19/') ? tile() : new Response('', { status: 404 });
  }, async (bytes, target, parent) => {
    assert.deepEqual(parent, { z: 19, y: 25, x: 25 });
    assert.deepEqual(satelliteParentCrop(target, parent), { x: 64, y: 128, size: 64 });
    return bytes.slice(0);
  });
  await load('geofield-satellite://tile/21/102/101', signal());
  await load('geofield-satellite://tile/21/102/101', signal());
  assert.equal(requests.length, 3);
  assert.ok(requests.every(url => url.endsWith('?blankTile=false')));
});
test('network errors, rate limits, invalid responses and cancellation are not cached as missing coverage', async () => {
  let calls = 0;
  const load = createSatelliteLoader(async () => { calls++; return new Response('', { status: 429 }); });
  await assert.rejects(load('geofield-satellite://tile/19/1/1', signal()), /429/);
  assert.equal(calls, 1);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(load('geofield-satellite://tile/19/1/1', controller.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
  await assert.rejects(load('geofield-satellite://tile/24/1/1', signal()), /coordinates/);
  const invalid = createSatelliteLoader(async () => new Response('{}', { headers: { 'content-type': 'application/json' } }));
  await assert.rejects(invalid('geofield-satellite://tile/19/1/1', signal()), /Invalid satellite/);
});
