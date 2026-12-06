import { initializeProjectRecords } from '../src/lib/local-datasets.ts';
import { sampleStorageFixture } from "./sample-storage-fixture.ts";
import { initializeMeasurementRecords } from "../src/lib/strike-dip-measurements.ts";
import { writeRecordArray } from "../src/lib/record-storage.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalDataset, markLocalDatasetSynced, updateLocalDataset, deleteLocalDataset, getLocalDatasets, getPendingLocalDatasets, getVisibleLocalDatasets, reconcileLocalDatasets } from "../src/lib/local-datasets.ts";
import { saveMeasurements, loadMeasurements, deleteMeasurement, restoreMeasurement } from "../src/lib/strike-dip-measurements.ts";
import { getLocalDeletedItems } from "../src/lib/recently-deleted.ts";
async function setup() { await sampleStorageFixture(); }
test("dataset edits made during creation remain pending after cloud acknowledgment", async () => {
 await setup();const folder=await createLocalDataset({name:"Original"});await updateLocalDataset(folder.id,{name:"Edited during sync"});
 await markLocalDatasetSynced(folder.id,"cloud",folder.localRevision);
 assert.equal(getPendingLocalDatasets()[0].name,"Edited during sync");
});
test("dataset deletion is durable, preserves measurements, and remains pending until acknowledged", async () => {
 await setup();const folder=await createLocalDataset({name:"Dataset"});await markLocalDatasetSynced(folder.id,"cloud",folder.localRevision);
 await saveMeasurements([{id:"measurement",datasetId:"cloud",label:"Keep",strike:"30",dip:"20"} as any]);
 await deleteLocalDataset(folder.id);assert.equal(getLocalDatasets().length,0);assert.equal(getPendingLocalDatasets().length,1);assert.equal(loadMeasurements()[0].datasetId,null);
 const deletion=getPendingLocalDatasets()[0];await markLocalDatasetSynced(deletion.id,"cloud",deletion.localRevision);assert.equal(getPendingLocalDatasets().length,0);
});
test("cloud dataset deletion hides its local mirror without deleting samples or measurements", async () => {
 await setup();const folder=await createLocalDataset({name:"Dataset"});await markLocalDatasetSynced(folder.id,"cloud",folder.localRevision);
 await reconcileLocalDatasets([{id:"cloud",name:"Dataset",deletedAt:"2026-09-18T12:00:00Z"}]);assert.equal(getLocalDatasets().length,0);assert.equal(getLocalDatasets(true).length,1);
});
test("account datasets are durably mirrored for offline use without duplicate entries", async () => {
 await setup();
 const remote = [{ id: "account-folder", name: "Field sites", description: "Season 1" }];
 await reconcileLocalDatasets(remote);
 const cached = getLocalDatasets();
 assert.equal(cached.length, 1);
 assert.equal(cached[0].cloudId, "account-folder");
 assert.deepEqual(getVisibleLocalDatasets(cached, undefined).map(item => item.name), ["Field sites"]);
 assert.equal(getPendingLocalDatasets().length, 0);
 await reconcileLocalDatasets(remote);
 assert.equal(getLocalDatasets().length, 1);
 await reconcileLocalDatasets([{ ...remote[0], name: "Updated field sites" }]);
 assert.equal(getLocalDatasets()[0].name, "Updated field sites");
});
test("measurement deletion keeps a sync tombstone and restoration keeps the photo", async () => {
 await setup();await saveMeasurements([{id:"m",label:"Outcrop",strike:"10",dip:"20",photo:"local-photo"} as any]);
 await deleteMeasurement("m");assert.equal(loadMeasurements().length,0);assert.ok(loadMeasurements(true)[0].deletedAt);
 await restoreMeasurement(getLocalDeletedItems()[0]);assert.equal(loadMeasurements()[0].photo,"local-photo");assert.equal(loadMeasurements()[0].deletedAt,null);
});

test("sample links recover if storage failed between dataset acknowledgment and relinking", async () => {
 await setup();const { enqueue, getQueue, reconcileQueuedDatasetIds }=await import("../src/lib/offline-queue.ts");
 await enqueue({sampleType:"rock",sampleId:"A",folderId:-123,fields:{}});
 await reconcileQueuedDatasetIds([{id:-123,cloudId:"cloud-dataset"}]);assert.equal(getQueue()[0].payload.folderId,"cloud-dataset");
});
test("datasets created in the same millisecond receive distinct local IDs", async () => {
 await setup();const original=Date.now;Date.now=()=>123;
 try { const first=await createLocalDataset({name:"One"});const second=await createLocalDataset({name:"Two"});assert.notEqual(first.id,second.id);assert.equal(getLocalDatasets().length,2); }
 finally { Date.now=original; }
});
test("measurements deleted by older app versions acquire tombstones instead of reappearing", async () => {
 await setup();const {archiveLocalItem}=await import("../src/lib/recently-deleted.ts");
 await archiveLocalItem("measurement","Old deletion",{id:"old",strike:"10",dip:"20",photo:"retained"});
 await initializeMeasurementRecords(); assert.deepEqual(loadMeasurements(),[]);const all=loadMeasurements(true);assert.equal(all.length,1);assert.ok(all[0].deletedAt);assert.ok(all[0].localRevision);assert.equal(all[0].photo,"retained");
 assert.equal(loadMeasurements(true)[0].localRevision,all[0].localRevision);
});
test("older cloud-linked dataset deletions remain pending instead of silently reappearing", async () => {
 await setup();const {archiveLocalItem}=await import("../src/lib/recently-deleted.ts");
 await archiveLocalItem("dataset","Old dataset",{id:-1,cloudId:"cloud",name:"Old dataset",isLocal:true,createdAt:"2026-09-01T00:00:00Z"});
 await initializeProjectRecords();assert.deepEqual(getLocalDatasets(),[]);assert.equal(getPendingLocalDatasets().length,1);assert.ok(getPendingLocalDatasets()[0].deletedAt);
});

test("confirmed deletion of an unuploaded measurement photo does not become pending again", async () => {
 await setup();
 await saveMeasurements([{id:"deleted-photo",label:"",strike:"10",dip:"20",photoLocalKey:"local-photo",updatedAt:"2026-10-06T12:00:00Z"} as any]);
 await deleteMeasurement("deleted-photo");
 const deleted=loadMeasurements(true)[0];
 await saveMeasurements([{...deleted,localRevision:undefined,photoUploadId:undefined,photoUploadOnly:undefined,cloudUpdatedAt:deleted.updatedAt}],{fromSync:true});
 assert.equal(loadMeasurements(true)[0].localRevision,undefined);
 assert.equal(loadMeasurements(true)[0].photoUploadId,undefined);
 assert.equal(loadMeasurements(true)[0].photoLocalKey,"local-photo");
 assert.equal(getLocalDeletedItems().length,1);
 // Reopening the app must leave the acknowledgment intact; restoring must
 // still queue the recovered photo for upload.
 assert.equal(loadMeasurements(true)[0].localRevision,undefined);
 await restoreMeasurement(getLocalDeletedItems()[0]);
 assert.equal(loadMeasurements()[0].photoLocalKey,"local-photo");
 assert.ok(loadMeasurements()[0].localRevision);
 assert.ok(loadMeasurements()[0].photoUploadId);
});

test("cloud dataset edits save offline, retain the cloud ID and survive a later download", async () => {
 await setup();
 const { editCloudDatasetOffline } = await import("../src/lib/local-datasets.ts");
 const edited = await editCloudDatasetOffline("existing-cloud-id", { name: "Offline rename", description: "Keep this edit" });
 assert.equal(getPendingLocalDatasets()[0].cloudId, "existing-cloud-id");
 await reconcileLocalDatasets([{ id: "existing-cloud-id", name: "Old cloud name" }]);
 assert.equal(getLocalDatasets()[0].name, "Offline rename");
 const second = await editCloudDatasetOffline("existing-cloud-id", { name: "Newer offline rename" });
 assert.equal(second.id, edited.id);
 assert.equal(getLocalDatasets().length, 1);
 await markLocalDatasetSynced(second.id, "existing-cloud-id", edited.localRevision);
 assert.equal(getPendingLocalDatasets()[0].name, "Newer offline rename");
 assert.equal(getPendingLocalDatasets()[0].syncStatus, "local");
 await markLocalDatasetSynced(second.id, "existing-cloud-id", second.localRevision);
 assert.equal(getPendingLocalDatasets().length, 0);
});
