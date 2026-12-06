import { sampleStorageFixture } from "./sample-storage-fixture.ts";
import { initializeRecordStorage } from "../src/lib/record-storage.ts";
import { IDBObjectStore } from "fake-indexeddb";
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importSampleBatch } from '../src/lib/import-sample-batch.ts';
import { getQueue } from '../src/lib/offline-queue.ts';

test('batch survives reopening, preserves earlier edits and rejects account changes or failed writes', async () => {
  const values = await sampleStorageFixture();
  values.set('geofield-account:pool',JSON.stringify({user:{id:'a'}}));
  await initializeRecordStorage();
  const sample = { sampleId: 'original', sampleType: 'water', folderId: -1, fields: { ph: '0' } };
  await importSampleBatch([sample], 'a');
  await importSampleBatch([{ ...sample, sampleId: 'imported1' }, { ...sample, sampleId: 'imported2' }], 'a');
  assert.equal(getQueue().length, 3);
  assert.equal(new Set(getQueue().map(item => item.queuedId)).size, 3);
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(){throw new DOMException("Full","QuotaExceededError")};
  await assert.rejects(async () => await importSampleBatch([{ ...sample, sampleId: 'must not save' }], 'a'));
  assert.equal(getQueue().length, 3);
  IDBObjectStore.prototype.put=put;
  values.set('geofield-account:pool', JSON.stringify({ user: { id: 'b' } }));
  await assert.rejects(async () => await importSampleBatch([sample], 'a'), /account changed/);
  await initializeRecordStorage();
  assert.equal(getQueue().length, 0);
  values.set('geofield-account:pool', JSON.stringify({ user: { id: 'a' } }));
  assert.equal(getQueue().length, 3);
});
