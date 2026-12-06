import { sampleStorageFixture } from "./sample-storage-fixture.ts";
import { initializeMeasurementRecords } from "../src/lib/strike-dip-measurements.ts";
import { writeRecordArray } from "../src/lib/record-storage.ts";
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyBulkRecord } from '../src/lib/bulk-records.ts';
import { enqueue, getQueue, updateQueuedSample } from '../src/lib/offline-queue.ts';
import { loadMeasurements, saveMeasurements } from '../src/lib/strike-dip-measurements.ts';
import { getLocalDeletedItems } from '../src/lib/recently-deleted.ts';
async function setup() { await sampleStorageFixture(); }
test('bulk moving a queued sample preserves the latest edits and attachments',async ()=>{
 await setup();const sample=await await enqueue({sampleType:'rock',sampleId:'A',folderId:null,fields:{media:[{storageKey:'photo'}],notes:'old'}});
 await updateQueuedSample(sample.queuedId,{...sample.payload,fields:{...sample.payload.fields,notes:'new'}});
 await applyBulkRecord({key:'s',kind:'sample',id:sample.queuedId,name:'A',sample:sample.payload},'move','dataset');
 assert.equal(getQueue()[0].payload.folderId,'dataset');assert.equal(getQueue()[0].payload.fields.notes,'new');assert.deepEqual(getQueue()[0].payload.fields.media,[{storageKey:'photo'}]);
});
test('bulk deletion preserves recovery copies and queues sample and measurement tombstones',async ()=>{
 await setup();const sample=await await enqueue({sampleType:'rock',sampleId:'A',folderId:null,fields:{}});
 await saveMeasurements([{id:'m',label:'M',strike:'20',dip:'30',photoLocalKey:'photo'} as any]);
 await applyBulkRecord({key:'m',kind:'measurement',id:'m',name:'M'},'move','dataset');
 assert.equal(loadMeasurements()[0].photoLocalKey,'photo');
 await applyBulkRecord({key:'s',kind:'sample',id:sample.queuedId,name:'A'},'delete',null);
 await applyBulkRecord({key:'m',kind:'measurement',id:'m',name:'M'},'delete',null);
 assert.equal(getQueue().length,0);assert.ok(getQueue(true)[0].deletedAt);
 await initializeMeasurementRecords(); assert.equal(loadMeasurements().length,0);assert.ok(loadMeasurements(true)[0].deletedAt);
 assert.equal(getLocalDeletedItems().length,2);
});
