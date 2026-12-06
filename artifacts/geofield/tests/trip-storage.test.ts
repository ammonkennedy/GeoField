import { initializeRecordStorage } from "../src/lib/record-storage.ts";
import { IDBFactory } from "fake-indexeddb";
import { initializeSampleCache } from "../src/lib/sample-cache-storage.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeTripRecords, loadTrips, saveTrips, deleteTripRecord } from "../src/lib/trips.ts";
import { loadSyncTrips, storeSyncTrips, reconcileTripSites } from "../src/lib/trip-sync-storage.ts";
import { getPendingLocalDatasets, createTripDataset, markLocalDatasetSynced } from "../src/lib/local-datasets.ts";
import { getQueue, setQueue } from "../src/lib/offline-queue.ts";
async function setup(legacy?: unknown[]) {
  Object.defineProperty(globalThis, "indexedDB", {configurable:true,value:new IDBFactory()});
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    get length() { return values.size; }, key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key),
  } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { dispatchEvent: () => true } });
  const account = (id: string) => values.set("geofield-account:pool", JSON.stringify({ user: { id } }));
  account("a"); if(legacy) values.set("geofield_trips",JSON.stringify(legacy)); await initializeSampleCache(true); await initializeRecordStorage(true); return { values, account };
}
const trip = { id: "trip", name: "Spring", notes: "Keep", sites: [{ id: "site", name: "Water", description: "Collect", lat: 40, lng: -110, addedAt: "2026-09-20T10:00:00Z" }], createdAt: "2026-09-20T10:00:00Z", updatedAt: "2026-09-20T10:00:00Z" };
test("legacy trips acquire one durable upload revision and remain account isolated", async () => {
  const s = await setup([trip]); await initializeTripRecords();
  const first = loadTrips(); assert.ok(first[0].localRevision); assert.equal(loadTrips()[0].localRevision, first[0].localRevision);
  s.account("b"); await initializeRecordStorage(); assert.equal(loadTrips().length, 0); s.account("a"); assert.equal(loadTrips()[0].name, "Spring");
});
test("trip deletion is a durable tombstone rather than a missing row", async () => {
  await setup(); await saveTrips([trip]); await deleteTripRecord(trip.id);
  assert.equal(loadTrips().length, 0); assert.ok(loadTrips(true)[0].deletedAt); assert.ok(loadTrips(true)[0].localRevision);
});
test("a downloaded trip reuses its cloud dataset and reconstructs planned sites", async () => {
  await setup(); const remote = { ...trip, datasetId: "cloud-dataset", cloudUpdatedAt: trip.updatedAt };
  await storeSyncTrips([remote]); const local = loadTrips()[0];
  assert.ok(local.datasetId! < 0); assert.equal(local.cloudDatasetId, "cloud-dataset");
  assert.equal(getPendingLocalDatasets().length, 0);
  assert.equal((await createTripDataset({ tripId: trip.id, name: trip.name, cloudId: "cloud-dataset" })).id, local.datasetId);
  assert.deepEqual(loadSyncTrips(), [remote]);
  await reconcileTripSites(); assert.equal(getQueue()[0].payload.folderId, "cloud-dataset");
  await reconcileTripSites(); assert.equal(getQueue().length, 1);
});
test("deleting a trip never erases a collected sample waiting for upload", async () => {
  await setup(); await storeSyncTrips([{ ...trip, cloudUpdatedAt: trip.updatedAt }]); await reconcileTripSites();
  await setQueue(getQueue().map((item) => ({ ...item, payload: { ...item.payload, fields: { ...item.payload.fields, collectionStatus: "collected", important: "data" } } })));
  await deleteTripRecord(trip.id); await reconcileTripSites();
  assert.equal(getQueue().length, 1); assert.equal(getQueue()[0].payload.fields.important, "data");
});
test("removed or collected sites remove only their planned placeholders", async () => {
  await setup(); await storeSyncTrips([{ ...trip, cloudUpdatedAt: trip.updatedAt }]); await reconcileTripSites();
  assert.equal(getQueue().length, 1);
  await saveTrips([{ ...loadTrips()[0], sites: [] }]); await reconcileTripSites(); assert.equal(getQueue().length, 0);
});

test("an explicit cloud dataset unlink clears the local trip link", async () => {
  await setup(); await storeSyncTrips([{ ...trip, datasetId: "cloud-dataset", cloudUpdatedAt: trip.updatedAt }]);
  await storeSyncTrips([{ ...trip, datasetId: null, cloudUpdatedAt: trip.updatedAt }]);
  assert.equal(loadTrips()[0].datasetId, undefined); assert.equal(loadSyncTrips()[0].datasetId, null);
});

test("legacy trips resolve dataset aliases by trip identity when their numeric ID is stale", async () => {
  await setup(); await storeSyncTrips([{ ...trip, datasetId: "cloud-dataset", cloudUpdatedAt: trip.updatedAt }]);
  await saveTrips([{ ...loadTrips()[0], datasetId: -999, cloudDatasetId: undefined }]);
  assert.equal(loadSyncTrips()[0].datasetId, "cloud-dataset");
});

test("planned sites retain their dataset after its local ID gains a cloud alias", async () => {
  await setup();
  const dataset = await createTripDataset({ tripId: trip.id, name: trip.name });
  await saveTrips([{ ...trip, datasetId: dataset.id }]);
  await reconcileTripSites();
  assert.equal(getQueue()[0].payload.folderId, dataset.id);
  await markLocalDatasetSynced(dataset.id, "cloud-dataset");
  // A subsequent trip update must not put the local ID back into its placeholder.
  await reconcileTripSites();
  assert.equal(getQueue()[0].payload.folderId, "cloud-dataset");
  assert.equal(getQueue()[0].payload.fields.collectionStatus, "planned");
  assert.equal(getQueue().length, 1);
});
