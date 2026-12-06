import { accountCollectionKey, getStorageAccountId } from "./storage-account.ts";
const BACKUP_SUFFIX = "__backup";

/** Never silently replace unreadable data with an empty collection. */
export function readDurableArray<T>(key: string): T[] {
  key = accountCollectionKey(key);
  let found = false;
  for (const candidate of [key, `${key}${BACKUP_SUFFIX}`]) {
    const raw = localStorage.getItem(candidate);
    if (raw === null) continue;
    found = true;
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { continue; }
    if (!Array.isArray(parsed)) continue;
    // Recovery must remain readable even when device storage is full.
    if (candidate !== key) { try { localStorage.setItem(key, raw); } catch {} }
    return parsed as T[];
  }
  if (found) throw new Error("Saved data could not be read. The original data has been preserved; do not clear app storage.");
  return [];
}

/** Keep the last committed value recoverable if a write is interrupted. */
export function writeDurableArray<T>(key: string, items: T[]) {
  key = accountCollectionKey(key);
  const serialized = JSON.stringify(items);
  if (!Array.isArray(JSON.parse(serialized))) throw new Error("Expected a saved collection.");
  // Validate before overwriting either copy. Corruption is never an empty store.
  const previous = readDurableArray<T>(key);
  const primary = localStorage.getItem(key);
  if (primary === serialized) return; // No-op sync must not allocate another backup.
  let primaryValid = false;
  try { primaryValid = primary !== null && Array.isArray(JSON.parse(primary)); } catch { /* backup is authoritative */ }
  // localStorage replacement is atomic. Redundancy must not consume the space
  // needed to commit the primary, nor discard the only readable copy.
  if (primaryValid) {
    try { localStorage.setItem(`${key}${BACKUP_SUFFIX}`, JSON.stringify(previous)); }
    catch (error) { if (!isStorageQuotaError(error)) throw error; }
  }
  try { localStorage.setItem(key, serialized); }
  catch (error) {
    if (!isStorageQuotaError(error)) throw error;
    if (primaryValid) localStorage.removeItem(`${key}${BACKUP_SUFFIX}`);
    releaseIdenticalAccountBackups();
    // If this also fails, the previous primary is still intact.
    localStorage.setItem(key, serialized);
  }
  if (localStorage.getItem(key) !== serialized) throw new Error(`Could not verify saved data for ${key}`);
  // Once committed, both copies should represent the acknowledged save.
  // Failure refreshing redundancy must not report a committed save as lost.
  try { localStorage.setItem(`${key}${BACKUP_SUFFIX}`, serialized); } catch {}
}

function isStorageQuotaError(error: unknown): boolean {
  return error instanceof Error && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED");
}

/** Reclaim only byte-identical array backups owned by the active account.
 * Never discard a different revision, an unreadable primary, or another account.
 */
export function releaseIdenticalAccountBackups() {
  const account = getStorageAccountId();
  if (!account) return;
  const suffix = `:account:${account}${BACKUP_SUFFIX}`;
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith("geofield_") && key.endsWith(suffix)) keys.push(key);
  }
  for (const backupKey of keys) {
    const primaryKey = backupKey.slice(0, -BACKUP_SUFFIX.length);
    const primary = localStorage.getItem(primaryKey);
    if (primary === null || primary !== localStorage.getItem(backupKey)) continue;
    try { if (!Array.isArray(JSON.parse(primary))) continue; } catch { continue; }
    localStorage.removeItem(backupKey);
  }
}
