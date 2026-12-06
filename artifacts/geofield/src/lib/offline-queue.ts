import { getCachedCloudSamples } from "./cloud-samples.ts";
import { sameSampleContent, sameSampleAfterUpload } from "./sample-content.ts";
export interface QueuedSample {
  queuedId: string;
  targetId?: string;
  baseUpdatedAt?: string;
  deletedAt?: string | null;
  restore?: boolean;
  queuedAt: string;
  payload: {
    sampleType: string;
    sampleId: string;
    folderId: number | string | null;
    notes?: string;
    fields: Record<string, any>;
  };
}
import { readRecordArray as readDurableArray, writeRecordArray } from "./record-storage.ts";

const QUEUE_KEY = "geofield_offline_queue";
export const QUEUE_UPDATED_EVENT = "offline-queue-updated";

export function getQueue(includeDeleted = false): QueuedSample[] {
  return readDurableArray<QueuedSample>(QUEUE_KEY).filter((item) => includeDeleted || !item.deletedAt);
}

export async function setQueue(queue: QueuedSample[]) {
  await writeRecordArray(QUEUE_KEY, queue);
  window.dispatchEvent(new CustomEvent(QUEUE_UPDATED_EVENT));
}

export async function enqueue(payload: QueuedSample["payload"], targetId?: string, baseUpdatedAt?: string): Promise<QueuedSample> {
  const existing = targetId ? getQueue(true).find((item) => item.targetId === targetId) : undefined;
  if (existing) { await updateQueuedSample(existing.queuedId, payload); return { ...existing, payload }; }
  const item: QueuedSample = {
    targetId,
    baseUpdatedAt,
    queuedId: `q_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    queuedAt: new Date().toISOString(),
    payload,
  };
  await setQueue([...getQueue(true), item]);
  return item;
}

export async function updateQueuedSample(queuedId: string, payload: QueuedSample["payload"], expected?: QueuedSample) {
  const current = getQueue(true);
  const latest = current.find(item => item.queuedId === queuedId);
  if (latest?.deletedAt) throw new Error("This sample was deleted while the sheet was open. Your draft has not overwritten the deletion.");
  if (latest && expected && !sameSampleContent(latest.payload, expected.payload)) {
    throw new Error("This sample changed while the sheet was open. Keep your draft and reopen the latest sample before applying changes.");
  }
  if (!latest) {
    const saved = getCachedCloudSamples().find(sample => String(sample.id) === String(expected?.targetId ?? queuedId));
    if (saved) await enqueue(payload, String(saved.id), expected && sameSampleAfterUpload(saved, expected.payload) ? saved.updatedAt : undefined);
    else await enqueue({ ...payload, sampleId: `${payload.sampleId} (recovered edit)` });
    return;
  }
  await setQueue(
    current.map((item) =>
      item.queuedId === queuedId
        ? { ...item, payload }
        : item
    )
  );
}

export async function removeFromQueue(queuedId: string) {
  await setQueue(getQueue(true).filter((q) => q.queuedId !== queuedId));
}

export async function deleteQueuedSample(queuedId: string) {
  await setQueue(getQueue(true).map((item) => item.queuedId === queuedId ? { ...item, deletedAt: new Date().toISOString() } : item));
}

/** Repair a link even if storage failed after the dataset's cloud ID was saved. */
export async function reconcileQueuedDatasetIds(datasets: Array<{ id: number | string; cloudId?: string }>) {
  const ids = new Map(datasets.filter((item) => item.cloudId).map((item) => [String(item.id), item.cloudId!]));
  let changed = false;
  const queue = getQueue(true).map((item) => {
    const cloudId = ids.get(String(item.payload.folderId));
    if (!cloudId) return item;
    changed = true;
    return { ...item, payload: { ...item.payload, folderId: cloudId } };
  });
  if (changed) await setQueue(queue);
}
