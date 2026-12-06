import { newerPreference, validatePreference, type AccountPreference } from './account-preferences.ts';
export interface PreferenceSyncStore {
  check: () => void | Promise<void>;
  load: () => AccountPreference[];
  list: () => Promise<AccountPreference[]>;
  put: (entry: AccountPreference) => Promise<void>;
  get: (entry: AccountPreference) => Promise<unknown>;
  acknowledge: (entry: AccountPreference) => void | Promise<void>;
  merge: (entries: AccountPreference[]) => void | Promise<void>;
}
export async function syncPreferenceRecords(store: PreferenceSyncStore) {
  await store.check();
  const remote = (await store.list()).map(validatePreference);
  await store.check();
  // Existing cloud values take precedence over legacy device-only imports.
  await store.merge(remote);
  for (const local of store.load().filter(item => item.pending)) {
    const snapshot = validatePreference(local);
    await store.put(snapshot);
    await store.check();
    const confirmed = validatePreference(await store.get(snapshot));
    await store.check();
    if (JSON.stringify(confirmed) !== JSON.stringify(snapshot)) throw new Error('Cloud did not confirm your settings. They remain saved on this device.');
    await store.acknowledge(local);
    remote.push(confirmed);
  }
  // Repeat listing to include simultaneous changes from other devices.
  for (const entry of await store.list()) remote.push(validatePreference(entry));
  await store.check();
  const latest = new Map<string, AccountPreference>();
  for (const entry of remote) {
    const previous = latest.get(entry.key);
    if (!previous || newerPreference(entry, previous)) latest.set(entry.key, entry);
  }
  await store.merge([...latest.values()]);
}
