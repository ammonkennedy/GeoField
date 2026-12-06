import { getQueue, setQueue, type QueuedSample } from './offline-queue.ts';
import { assertStorageAccount } from './storage-account.ts';

/** One durable write: never leave a partially imported spreadsheet in the queue. */
export async function importSampleBatch(payloads: QueuedSample['payload'][], accountId: string) {
  assertStorageAccount(accountId);
  const queuedAt = new Date().toISOString();
  const items: QueuedSample[] = payloads.map(payload => ({ payload, queuedAt, queuedId: `q_${crypto.randomUUID()}` }));
  const existing = getQueue(true);
  assertStorageAccount(accountId);
  await setQueue([...existing, ...items]);
  return items.length;
}
