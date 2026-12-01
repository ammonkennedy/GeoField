import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importSampleBatch } from '../src/lib/import-sample-batch.ts';
import { getQueue } from '../src/lib/offline-queue.ts';

test('batch survives reopening, preserves earlier edits and rejects account changes or failed writes', () => {
  const values = new Map<string, string>();
  let full = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return values.size; }, key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { if (full) throw new DOMException('Full', 'QuotaExceededError'); values.set(key, value); },
    removeItem: (key: string) => values.delete(key),
  } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  values.set('geofield-account:test', JSON.stringify({ user: { id: 'a' } }));
  const sample = { sampleId: 'original', sampleType: 'water', folderId: -1, fields: { ph: '0' } };
  importSampleBatch([sample], 'a');
  importSampleBatch([{ ...sample, sampleId: 'imported1' }, { ...sample, sampleId: 'imported2' }], 'a');
  assert.equal(getQueue().length, 3);
  assert.equal(new Set(getQueue().map(item => item.queuedId)).size, 3);
  full = true;
  assert.throws(() => importSampleBatch([{ ...sample, sampleId: 'must not save' }], 'a'));
  assert.equal(getQueue().length, 3);
  full = false;
  values.set('geofield-account:test', JSON.stringify({ user: { id: 'b' } }));
  assert.throws(() => importSampleBatch([sample], 'a'), /account changed/);
  assert.equal(getQueue().length, 0);
  values.set('geofield-account:test', JSON.stringify({ user: { id: 'a' } }));
  assert.equal(getQueue().length, 3);
});
