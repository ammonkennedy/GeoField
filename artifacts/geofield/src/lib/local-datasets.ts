import { getQueue, setQueue } from "./offline-queue.ts";
import { reassignMeasurementsDataset } from "./strike-dip-measurements.ts";
import { archiveLocalItem, getLocalDeletedItems, removeLocalDeletedItem, type LocalDeletedItem } from "./recently-deleted.ts";
import { readRecordArray as readDurableArray, writeRecordArray } from "./record-storage.ts";

export interface LocalDataset {
  id: number;
  localRevision?: string;
  deletedAt?: string | null;
  restore?: boolean;
  deletionMode?: "project-only" | "delete-data";
  name: string;
  description?: string;
  createdAt: string;
  isLocal: true;
  tripId?: string;
  cloudId?: string;
  syncId?: string;
  syncStatus?: "local" | "syncing" | "synced" | "error";
  syncedAt?: string;
}

const LOCAL_DATASETS_KEY = "geofield_local_datasets";
export const LOCAL_DATASETS_UPDATED_EVENT = "local-datasets-updated";

export async function initializeProjectRecords() {
  const stored = readDurableArray<LocalDataset>(LOCAL_DATASETS_KEY);
  const ids = new Set(stored.map((item) => item.id));
  let migrated = false;
  for (const item of getLocalDeletedItems()) {
    if (item.kind !== "dataset" || !item.data?.cloudId || ids.has(item.data.id)) continue;
    stored.push({ ...item.data, deletedAt: item.deletedAt, localRevision: crypto.randomUUID() });
    ids.add(item.data.id); migrated = true;
  }
  if (migrated) await writeRecordArray(LOCAL_DATASETS_KEY, stored);
}

export function getLocalDatasets(includeDeleted = false): LocalDataset[] {
  return readDurableArray<LocalDataset>(LOCAL_DATASETS_KEY).filter((item) => includeDeleted || !item.deletedAt);
}

async function saveLocalDatasets(datasets: LocalDataset[]) {
  await writeRecordArray(LOCAL_DATASETS_KEY, datasets);
  window.dispatchEvent(new CustomEvent(LOCAL_DATASETS_UPDATED_EVENT));
}

/** Persist before sending so a lost AWS response cannot create duplicate datasets. */
export async function getLocalDatasetSyncId(id: number): Promise<string> {
  const datasets = getLocalDatasets(true);
  const dataset = datasets.find((item) => item.id === id);
  if (!dataset) throw new Error("Local project no longer exists.");
  if (dataset.syncId) return dataset.syncId;
  const syncId = crypto.randomUUID();
  await saveLocalDatasets(datasets.map((item) => item.id === id ? { ...item, syncId } : item));
  return syncId;
}

export function getPendingLocalDatasets(): LocalDataset[] {
  return getLocalDatasets(true).filter((dataset) => !dataset.cloudId || dataset.localRevision);
}

export function getVisibleLocalDatasets(
  localDatasets: LocalDataset[],
  cloudDatasets: Array<{ id: number | string }> | undefined,
): LocalDataset[] {
  const cloudIds = new Set((cloudDatasets || []).map((dataset) => String(dataset.id)));
  return localDatasets.filter((dataset) => !dataset.cloudId || !cloudIds.has(String(dataset.cloudId)));
}

export async function setLocalDatasetSyncStatus(
  id: number | string,
  syncStatus: LocalDataset["syncStatus"],
) {
  await saveLocalDatasets(
    getLocalDatasets(true).map((dataset) =>
      String(dataset.id) === String(id) ? { ...dataset, syncStatus } : dataset
    )
  );
}

export async function markLocalDatasetSynced(id: number | string, cloudId: string, revision?: string) {
  await saveLocalDatasets(
    getLocalDatasets(true).map((dataset) =>
      String(dataset.id) === String(id)
        ? {
            ...dataset,
            cloudId,
            localRevision: dataset.localRevision === revision ? undefined : dataset.localRevision,
            restore: dataset.localRevision === revision ? undefined : dataset.restore,
            syncStatus: dataset.localRevision === revision ? "synced" : "local",
            syncedAt: new Date().toISOString(),
          }
        : dataset
    )
  );

  await setQueue(
    getQueue(true).map((item) =>
      String(item.payload.folderId) === String(id)
        ? { ...item, payload: { ...item.payload, folderId: cloudId } }
        : item
    )
  );
  await reassignMeasurementsDataset(id, cloudId);
}

function nextLocalDatasetId(datasets = getLocalDatasets(true)) {
  const used = new Set(datasets.map((item) => item.id));
  let id = -Date.now();
  while (used.has(id)) id--;
  return id;
}

export async function createLocalDataset(input: { name: string; description?: string }): Promise<LocalDataset> {
  const dataset: LocalDataset = {
    id: nextLocalDatasetId(),
    localRevision: crypto.randomUUID(),
    name: input.name.trim(),
    description: input.description?.trim() || "",
    createdAt: new Date().toISOString(),
    isLocal: true,
  };

  await saveLocalDatasets([...getLocalDatasets(true), dataset]);
  return dataset;
}

export async function createTripDataset(input: { tripId: string; name: string; description?: string; cloudId?: string | null }): Promise<LocalDataset> {
  if (input.cloudId) return await attachTripDataset(input.tripId, input.cloudId, input.name);
  const existing = getLocalDatasets(true).find((dataset) => dataset.tripId === input.tripId);
  if (existing) return existing;

  const dataset: LocalDataset = {
    id: nextLocalDatasetId(),
    localRevision: crypto.randomUUID(),
    name: input.name.trim(),
    description: input.description?.trim() || "",
    createdAt: new Date().toISOString(),
    isLocal: true,
    tripId: input.tripId,
  };

  await saveLocalDatasets([...getLocalDatasets(true), dataset]);
  return dataset;
}

export async function updateLocalDataset(id: number, input: { name: string; description?: string }) {
  await saveLocalDatasets(
    getLocalDatasets(true).map((dataset) =>
      String(dataset.id) === String(id)
        ? { ...dataset, name: input.name.trim(), description: input.description?.trim() || "", localRevision: crypto.randomUUID() }
        : dataset
    )
  );
}

/** Stage cloud-dataset edits locally so airplane mode and brief outages behave alike. */
export async function editCloudDatasetOffline(cloudId: string | number, input: { name: string; description?: string }) {
  const datasets = getLocalDatasets(true);
  const existing = datasets.find(dataset => dataset.cloudId === String(cloudId));
  if (existing?.deletedAt) throw new Error("Restore this project before editing it.");
  const edited: LocalDataset = {
    ...(existing ?? { id: nextLocalDatasetId(datasets), createdAt: new Date().toISOString(), isLocal: true as const }),
    cloudId: String(cloudId),
    name: input.name.trim(),
    description: input.description?.trim() || "",
    localRevision: crypto.randomUUID(),
    syncStatus: "local",
  };
  await saveLocalDatasets([...datasets.filter(dataset => dataset.id !== edited.id), edited]);
  return edited;
}

export async function deleteLocalDataset(id: number | string) {
  const dataset = getLocalDatasets(true).find((item) => String(item.id) === String(id));
  if (dataset) await archiveLocalItem("dataset", dataset.name, dataset);
  await saveLocalDatasets(getLocalDatasets(true).map((item) => String(item.id) === String(id) ? { ...item, deletedAt: new Date().toISOString(), localRevision: crypto.randomUUID() } : item));

  // Keep samples and measurements instead of deleting them: move them to Uncategorized.
  await setQueue(
    getQueue(true).map((item) =>
      (String(item.payload.folderId) === String(id) || (dataset?.cloudId && String(item.payload.folderId) === dataset.cloudId))
        ? { ...item, payload: { ...item.payload, folderId: null } }
        : item
    )
  );
  await reassignMeasurementsDataset(id, null);
  if (dataset?.cloudId) await reassignMeasurementsDataset(dataset.cloudId, null);
}

export async function restoreLocalDataset(item: LocalDeletedItem) {
  if (item.kind !== "dataset") return;
  const datasets = getLocalDatasets(true);
  const restored = { ...item.data, deletedAt: null, restore: true, localRevision: crypto.randomUUID() };
  await saveLocalDatasets([...datasets.filter((dataset) => String(dataset.id) !== String(item.data.id)), restored]);
  await removeLocalDeletedItem(item.trashId);
}

/** Apply explicit cloud deletions; never infer deletion from an incomplete list. */
export async function reconcileLocalDatasets(remote: Array<{ id: string | number; name: string; description?: string | null; deletedAt?: string | null }>) {
  const byId = new Map(remote.map((item) => [String(item.id), item]));
  const datasets = getLocalDatasets(true);
  const reconciled = datasets.map((local) => {
    const cloud = local.cloudId ? byId.get(local.cloudId) : undefined;
    return cloud && !local.localRevision ? { ...local, name: cloud.name, description: cloud.description ?? "", deletedAt: cloud.deletedAt ?? null } : local;
  });
  const knownCloudIds = new Set(reconciled.map((local) => local.cloudId).filter((id): id is string => Boolean(id)));
  for (const cloud of remote) {
    const cloudId = String(cloud.id);
    if (cloud.deletedAt || knownCloudIds.has(cloudId)) continue;
    reconciled.push({
      id: nextLocalDatasetId(reconciled),
      cloudId,
      name: cloud.name,
      description: cloud.description ?? "",
      createdAt: "createdAt" in cloud && typeof cloud.createdAt === "string" ? cloud.createdAt : new Date().toISOString(),
      isLocal: true,
      syncStatus: "synced",
      syncedAt: new Date().toISOString(),
    });
    knownCloudIds.add(cloudId);
  }
  await saveLocalDatasets(reconciled);
}

/** Give a downloaded trip a local dataset alias without creating another cloud dataset. */
export async function attachTripDataset(tripId: string, cloudId: string, name: string): Promise<LocalDataset> {
  const datasets = getLocalDatasets(true);
  const existing = datasets.find((item) => item.tripId === tripId && item.cloudId === cloudId)
    ?? datasets.find((item) => item.cloudId === cloudId);
  if (existing) return existing;
  const dataset: LocalDataset = { id: nextLocalDatasetId(), tripId, cloudId, name, createdAt: new Date().toISOString(), isLocal: true, syncStatus: "synced" };
  await saveLocalDatasets([...datasets, dataset]);
  return dataset;
}

/** Finalize only after local contents have been preserved or archived. */
export async function markProjectDeleted(id: number, deletionMode: "project-only" | "delete-data") {
  const all = getLocalDatasets(true);
  const project = all.find(item => item.id === id);
  if (!project) throw new Error("Project is unavailable.");
  await archiveLocalItem("dataset", project.name, { ...project, deletionMode: undefined });
  await saveLocalDatasets(all.map(item => item.id === id ? { ...item, deletionMode, deletedAt: new Date().toISOString(), localRevision: crypto.randomUUID() } : item));
}
