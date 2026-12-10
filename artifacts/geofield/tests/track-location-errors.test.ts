import test from 'node:test';
import assert from 'node:assert/strict';
import { trackLocationError } from '../src/lib/track-location-errors.ts';

test('iOS callbacks without a plugin code are recoverable, not fatal service startup failures', () => {
  assert.deepEqual(trackLocationError({ message: 'The operation could not be completed.' }, 'ios'), {
    code: 2, message: 'The operation could not be completed.',
  });
  assert.equal(trackLocationError({}, 'ios').code, 2);
});
test('explicit permission denial still stops recording; GPS interruptions do not', () => {
  assert.equal(trackLocationError({code:'NOT_AUTHORIZED'}, 'ios').code,1);
  for (const code of ['TIMEOUT','POSITION_UNAVAILABLE','UNKNOWN']) {
    assert.equal(trackLocationError({code}, 'ios').code,2);
  }
});

test('Android service startup failures remain fatal instead of appearing to record', () => {
  assert.equal(trackLocationError({message:'Service not running.'}, 'android').code,4);
  assert.equal(trackLocationError({code:'NOT_AUTHORIZED'}, 'android').code,1);
});
