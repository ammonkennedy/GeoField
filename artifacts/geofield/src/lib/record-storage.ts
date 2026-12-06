import { assertStorageAccount, getStorageAccountId } from './storage-account.ts';

const DB = 'geofield_records_v1';
const collections = ['geofield_offline_queue', 'geofield_strike_dip', 'geofield_recently_deleted', 'geofield_field_notes', 'geofield_note_folders', 'geofield_local_datasets', 'geofield_trips', 'geofield_stereonets', 'geofield_account_preferences', 'geofield_export_defaults'] as const;
type Collection = typeof collections[number];
type Snapshot = { version: number; items: any[] };
const snapshots = new Map<string, Snapshot>();
let factory: IDBFactory | undefined;
const pending = new Map<string, Promise<void>>();
const edits = new Map<string, Promise<unknown>>();
export const RECORD_STORAGE_UPDATED = 'geofield-record-storage-updated';
const cacheKey = (account: string, collection: string) => JSON.stringify([account, collection]);
function resetForFactory() {
  if (factory !== indexedDB) { factory = indexedDB; snapshots.clear(); pending.clear(); }
}
function open(): Promise<IDBDatabase> {
  resetForFactory();
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records');
      req.result.createObjectStore('meta');
      req.result.createObjectStore('legacy');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Close other GeoField tabs and retry loading saved records.'));
  });
}
function resolve(key: string): {account: string; collection: Collection} {
  const account = getStorageAccountId();
  if (!account) throw new Error('Sign in to access saved records.');
  const collection = collections.find(c => key === c || key === `${c}:${account}`);
  if (!collection) throw new Error('This record collection belongs to another account.');
  return {account, collection};
}
function recordId(collection: Collection, item: any): string {
  const id = collection === 'geofield_offline_queue' ? item?.queuedId : collection === 'geofield_recently_deleted' ? item?.trashId : (collection === 'geofield_account_preferences' || collection === 'geofield_export_defaults') ? item?.key : item?.id;
  if ((typeof id !== 'string' || !id) && (typeof id !== 'number' || !Number.isFinite(id))) throw new Error('A saved record has no valid ID. Original data has been preserved.');
  return String(id);
}
function idsFor(collection: Collection, items: any[]): string[] {
  const ids = items.map(item => recordId(collection, item));
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate saved record IDs. Original data has been preserved.');
  return ids;
}
function oldKeys(account: string, collection: Collection, legacyOwner: string | undefined) {
  if (collection === 'geofield_field_notes' || collection === 'geofield_note_folders') return [`${collection}:${account}`];
  return [`${collection}:account:${account}`, ...(legacyOwner === account ? [collection] : [])];
}
function readLegacy(bases: string[]): {items: any[]; originals: [string,string][]} {
  const originals: [string,string][] = [];
  for (const base of bases) for (const key of [base, `${base}__backup`]) {
    const raw = localStorage.getItem(key); if (raw !== null) originals.push([key,raw]);
  }
  for (const base of bases) {
    let found = false;
    for (const key of [base, `${base}__backup`]) {
      const raw = originals.find(([candidate])=>candidate === key)?.[1];
      if (raw === undefined) continue;
      found = true;
      try { const items = JSON.parse(raw); if (Array.isArray(items)) return {items,originals}; } catch {}
    }
    if (found) throw new Error('Saved records could not be read. Original data has been preserved.');
  }
  return {items:[],originals};
}
async function readSnapshot(db: IDBDatabase, account: string, collection: Collection): Promise<Snapshot> {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['meta','records']);
    const request=tx.objectStore('meta').get([account,collection]);
    const items:any[]=[]; let version=0; let failure:unknown;
    request.onsuccess=()=>{
      const meta=request.result;
      if (!meta) { failure=new Error('Saved records are not initialized.'); tx.abort(); return; }
      version=meta.version;
      meta.ids.forEach((id:string,index:number)=>{
        const row=tx.objectStore('records').get([account,collection,id]);
        row.onsuccess=()=>{ if(row.result === undefined){ failure=new Error('Saved record is missing. Original data has been preserved.'); tx.abort(); } else items[index]=row.result; };
      });
    };
    tx.oncomplete=()=>resolve({version,items});
    tx.onabort=()=>reject(failure ?? tx.error);
    tx.onerror=()=>{};
  });
}
export async function initializeRecordStorage(force = false): Promise<void> {
  resetForFactory();
  const account=getStorageAccountId(); if(!account) return;
  if(pending.has(account)) return pending.get(account)!;
  if(!force && collections.every(c=>snapshots.has(cacheKey(account,c)))) return;
  const work=(async()=>{
    const db=await open();
    try {
      for(const collection of collections){
        let originals:[string,string][]=[];
        await new Promise<void>((resolve,reject)=>{
          const tx=db.transaction(['meta','records','legacy'],'readwrite');
          let failure:unknown;
          const meta=tx.objectStore('meta'), records=tx.objectStore('records'), legacy=tx.objectStore('legacy');
          const owner=meta.get('legacy-owner');
          owner.onsuccess=()=>{
            try {
              assertStorageAccount(account);
              const legacyOwner=localStorage.getItem('geofield_legacy_data_owner') ?? owner.result ?? account;
              if(!owner.result) meta.put(legacyOwner,'legacy-owner');
              const req=meta.get([account,collection]);
              req.onsuccess=()=>{
                try {
                  assertStorageAccount(account);
                  if(req.result) return;
                  const loaded=readLegacy(oldKeys(account,collection,legacyOwner));
                  originals=loaded.originals;
                  const ids=idsFor(collection,loaded.items);
                  loaded.items.forEach((item,index)=>records.put(item,[account,collection,ids[index]]));
                  legacy.put(originals,[account,collection]);
                  meta.put({version:1,ids},[account,collection]);
                }catch(error){failure=error;tx.abort();}
              };
            }catch(error){failure=error;tx.abort();}
          };
          tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure??tx.error);tx.onerror=()=>{};
        });
        const saved=await readSnapshot(db,account,collection);
        assertStorageAccount(account);
        // Verify archived originals independently before reclaiming browser storage.
        const archive=await new Promise<[string,string][]>((resolve,reject)=>{
          const req=db.transaction('legacy').objectStore('legacy').get([account,collection]);
          req.onsuccess=()=>resolve(req.result??[]);req.onerror=()=>reject(req.error);
        });
        if(originals.length && JSON.stringify(archive)!==JSON.stringify(originals)) throw new Error('Could not verify migrated originals. Old storage was retained.');
        if(originals.length){
          const expected=readLegacy(oldKeys(account,collection,localStorage.getItem('geofield_legacy_data_owner')??account)).items;
          if(JSON.stringify(saved.items)!==JSON.stringify(expected)) throw new Error('Records changed during migration. Old storage was retained.');
        }
        snapshots.set(cacheKey(account,collection),saved);
        for(const [key,raw] of archive){
          assertStorageAccount(account);
          const remaining=localStorage.getItem(key);
          if(remaining!==null && remaining!==raw) throw new Error("An older GeoField window changed saved data during migration. Close other windows and retry; both copies have been preserved.");
          if(remaining===raw) localStorage.removeItem(key);
        }
      }
    } finally {db.close();}
  })().catch(error=>{for(const c of collections) snapshots.delete(cacheKey(account,c));throw error;}).finally(()=>pending.delete(account));
  pending.set(account,work);return work;
}
export function readRecordArray<T>(key:string):T[]{
  if (!getStorageAccountId()) return [];
  const {account,collection}=resolve(key);
  const snapshot=snapshots.get(cacheKey(account,collection));
  if(!snapshot) throw new Error('Saved records are still loading. Please retry.');
  return structuredClone(snapshot.items);
}
export async function writeRecordArray<T>(key:string,items:T[]):Promise<void>{
  const {account,collection}=resolve(key);
  const snapshot=snapshots.get(cacheKey(account,collection));
  if(!snapshot) throw new Error('Saved records are still loading. Please retry.');
  // Capture caller's data before yielding. Never publish an uncommitted save.
  const next=JSON.parse(JSON.stringify(items));
  const ids=idsFor(collection,next);
  const before=new Map(snapshot.items.map(item=>[recordId(collection,item),JSON.stringify(item)]));
  const db=await open();
  let committed: Snapshot | undefined;
  try{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(['meta','records'],'readwrite');let failure:unknown;
      const meta=tx.objectStore('meta'), records=tx.objectStore('records');
      const req=meta.get([account,collection]);
      req.onsuccess=()=>{
        try{
          assertStorageAccount(account);
          if(!req.result) throw new Error('Saved records are not initialized.');
          const currentIds: string[] = req.result.ids;
          const keep=new Set(ids);
          const changes = new Map<string, any>();
          next.forEach((item:any,index:number)=>{if(before.get(ids[index])!==JSON.stringify(item)) changes.set(ids[index],item);});
          for(const id of before.keys()) if(!keep.has(id)) changes.set(id,undefined);
          let waiting=changes.size;
          const finish=()=>{
            assertStorageAccount(account);
            const currentSet = new Set(currentIds);
            // Unchanged rows deleted concurrently must not be resurrected.
            const mergedIds=[...ids.filter(id=>currentSet.has(id)||changes.has(id)), ...currentIds.filter(id=>!before.has(id)&&!keep.has(id))];
            const changed = changes.size > 0 || JSON.stringify(mergedIds) !== JSON.stringify(currentIds);
            const version=req.result.version + (changed ? 1 : 0);
            if (changed) meta.put({version,ids:mergedIds},[account,collection]);
            const items:any[]=[];
            committed={version,items};
            mergedIds.forEach((id,index)=>{
              const saved=records.get([account,collection,id]);
              saved.onsuccess=()=>{ if(saved.result===undefined){failure=new Error('Record commit verification failed.');tx.abort();}else items[index]=saved.result; };
            });
          };
          if(!waiting) finish();
          for(const [id,item] of changes){
            const row=records.get([account,collection,id]);
            row.onsuccess=()=>{
              try{
                assertStorageAccount(account);
                const actual=JSON.stringify(row.result), expected=before.get(id), desired=JSON.stringify(item);
                if(actual!==expected && actual!==desired) throw new Error('This record changed in another operation. Your edit was not saved; reload the latest record and retry.');
                if(actual!==desired){ if(item===undefined) records.delete([account,collection,id]); else records.put(item,[account,collection,id]); }
                if(--waiting===0) finish();
              }catch(error){failure=error;tx.abort();}
            };
          }
        }catch(error){failure=error;tx.abort();}
      };
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure??tx.error);tx.onerror=()=>{};
    });
    if(committed && committed.version >= (snapshots.get(cacheKey(account,collection))?.version??0)) snapshots.set(cacheKey(account,collection),committed);
    broadcast(account,collection);
  }catch(error){
    // Refresh after conflicts, retaining caller's rejected edit in its form.
    try{snapshots.set(cacheKey(account,collection),await readSnapshot(db,account,collection));}catch{}
    throw error;
  }finally{db.close();}
}
export async function removeAccountRecords(account:string){
  const db=await open();
  try{await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(['meta','records','legacy'],'readwrite');
    for(const name of ['meta','records','legacy']){
      const req=tx.objectStore(name).openCursor();
      req.onsuccess=()=>{const cursor=req.result;if(!cursor)return;if(Array.isArray(cursor.key)&&cursor.key[0]===account)cursor.delete();cursor.continue();};
    }
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);tx.onerror=()=>{};
  });for(const c of collections)snapshots.delete(cacheKey(account,c));}finally{db.close();}
}

/** Serialize local read/modify/write edits while preserving transaction conflicts across tabs. */
export function withRecordEdit<T>(key: string, action: () => Promise<T>): Promise<T> {
  const {account,collection}=resolve(key);
  const id=cacheKey(account,collection);
  const work=(edits.get(id)??Promise.resolve()).catch(()=>{}).then(()=>{assertStorageAccount(account);return action();});
  edits.set(id,work);
  void work.finally(()=>{if(edits.get(id)===work)edits.delete(id);}).catch(()=>{});
  return work;
}

const collectionEvents: Record<Collection,string> = {
  geofield_offline_queue: 'offline-queue-updated', geofield_strike_dip: 'strike-dip-updated',
  geofield_recently_deleted: 'recently-deleted-updated', geofield_field_notes: 'field-notes-updated',
  geofield_note_folders: 'note-folders-updated',
  geofield_local_datasets: 'local-datasets-updated', geofield_trips: 'trips-updated',
  geofield_stereonets: 'geofield-stereonets-updated', geofield_account_preferences: 'account-preferences-updated', geofield_export_defaults: 'account-preferences-updated',
};
let channel: BroadcastChannel | undefined;
function broadcast(account: string, collection: Collection) {
  channel?.postMessage({account,collection});
}
if(typeof document !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  channel = new BroadcastChannel('geofield-record-commits');
  channel.onmessage = async ({data}) => {
    if(data?.account !== getStorageAccountId() || !collections.includes(data?.collection)) return;
    const collection = data.collection as Collection;
    const key=cacheKey(data.account,collection);
    if(!snapshots.has(key)) return;
    let db: IDBDatabase | undefined;
    try {
      db=await open(); const saved=await readSnapshot(db,data.account,collection);
      if(data.account!==getStorageAccountId()) return;
      if(saved.version>(snapshots.get(key)?.version??0)){
        snapshots.set(key,saved);window.dispatchEvent(new Event(collectionEvents[collection]));
      }
    } catch { /* Next transaction checks authoritative records; never erase the last readable cache. */ }
    finally { db?.close(); }
  };
}

/** Claim legacy preferences without needing free space in localStorage. */
export async function legacyPreferenceOwner(): Promise<string> {
  const account = getStorageAccountId();
  assertStorageAccount(account);
  const db = await open();
  try {
    return await new Promise<string>((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const request = store.get('preferences-owner');
      let owner: string;
      request.onsuccess = () => {
        owner = localStorage.getItem('geofield_preferences_legacy_owner') ?? localStorage.getItem('geofield_legacy_data_owner') ?? request.result ?? account!;
        store.put(owner, 'preferences-owner');
      };
      tx.oncomplete = () => resolve(owner);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Call only after imported preferences commit. Preserve raw originals off localStorage. */
export async function archiveLegacyPreferences(originals: [string, string][], account: string): Promise<void> {
  if (!originals.length) return;
  assertStorageAccount(account);
  const db = await open();
  const key = [account, 'supplemental-preferences', crypto.randomUUID()];
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('legacy', 'readwrite');
      tx.objectStore('legacy').put(originals, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    const archived = await new Promise<unknown>((resolve, reject) => {
      const req = db.transaction('legacy').objectStore('legacy').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (JSON.stringify(archived) !== JSON.stringify(originals)) throw new Error('Could not verify saved settings. Original settings were retained.');
    assertStorageAccount(account);
    for (const [key, value] of originals) {
      if (localStorage.getItem(key) === value) localStorage.removeItem(key);
    }
  } finally { db.close(); }
}
