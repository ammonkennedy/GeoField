import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { initializeRecordStorage, readRecordArray, writeRecordArray, removeAccountRecords } from '../src/lib/record-storage.ts';
function setup(){
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:new IDBFactory()});
 const values=new Map<string,string>([['geofield-account:pool',JSON.stringify({user:{id:'a'}})],['geofield_legacy_data_owner','a']]);
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{get length(){return values.size},key:(i:number)=>[...values.keys()][i]??null,getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value),removeItem:(key:string)=>values.delete(key)}});
 return values;
}
const key='geofield_offline_queue';
test('large queue migrates despite full localStorage and survives repeated reopening',async()=>{
 const values=setup();
 const rows=Array.from({length:4000},(_,i)=>({queuedId:`q-${i}`,payload:{notes:'field data '.repeat(100)}}));
 values.set(key+':account:a',JSON.stringify(rows));values.set(key+':account:a__backup',JSON.stringify(rows));
 localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
 await initializeRecordStorage();assert.equal(values.has(key+':account:a'),false);
 for(let i=0;i<5;i++){await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),rows);}
 await writeRecordArray(key,[...rows,{queuedId:'new'}]);await initializeRecordStorage(true);assert.equal(readRecordArray(key).length,4001);
});
test('failed migration retains originals and permits retry',async()=>{
 const values=setup();values.set(key,'[{"queuedId":"original"}]');
 const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(){throw new DOMException('full','QuotaExceededError')};
 try{await assert.rejects(initializeRecordStorage(),/full/);assert.equal(values.get(key),'[{"queuedId":"original"}]');}finally{IDBObjectStore.prototype.put=put;}
 await initializeRecordStorage();assert.deepEqual(readRecordArray(key),[{queuedId:'original'}]);
});
test('corrupt primary recovers valid backup but two corrupt copies are preserved',async()=>{
 const values=setup();values.set(key+':account:a','bad');values.set(key+':account:a__backup','bad');
 await assert.rejects(initializeRecordStorage(),/preserved/);
 values.set(key+':account:a__backup','[{"queuedId":"recovery"}]');
 await initializeRecordStorage();assert.deepEqual(readRecordArray(key),[{queuedId:'recovery'}]);
});
test('failed commit never acknowledges new data',async()=>{
 setup();await initializeRecordStorage();await writeRecordArray(key,[{queuedId:'old'}]);
 const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException('full','QuotaExceededError')};
 try{await assert.rejects(writeRecordArray(key,[{queuedId:'new'}]),/full/);assert.deepEqual(readRecordArray(key),[{queuedId:'old'}]);}finally{IDBObjectStore.prototype.put=put;}
 await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),[{queuedId:'old'}]);
});
test('concurrent independent additions merge; conflicting edits are rejected',async()=>{
 setup();await initializeRecordStorage();
 await Promise.all([writeRecordArray(key,[{queuedId:'one'}]),writeRecordArray(key,[{queuedId:'two'}])]);
 await initializeRecordStorage(true);const rows:any[]=readRecordArray(key);assert.equal(rows.length,2);
 const results=await Promise.allSettled([writeRecordArray(key,rows.map(r=>({...r,notes:'a'}))),writeRecordArray(key,rows.map(r=>({...r,notes:'b'})))]);
 assert.equal(results.filter(r=>r.status==='rejected').length,1);
});
test('accounts remain isolated and deleting one does not affect the other',async()=>{
 const values=setup();await initializeRecordStorage();await writeRecordArray(key,[{queuedId:'a'}]);
 values.set('geofield-account:pool',JSON.stringify({user:{id:'b'}}));await initializeRecordStorage();assert.deepEqual(readRecordArray(key),[]);await writeRecordArray(key,[{queuedId:'b'}]);
 await removeAccountRecords('a');await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),[{queuedId:'b'}]);
});
test('account switch during save aborts without publishing the edit',async()=>{
 const values=setup();await initializeRecordStorage();const save=writeRecordArray(key,[{queuedId:'blocked'}]);
 values.set('geofield-account:pool',JSON.stringify({user:{id:'b'}}));await assert.rejects(save,/account changed/);
 values.set('geofield-account:pool',JSON.stringify({user:{id:'a'}}));await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),[]);
});
test('all field collections migrate and reopen without localStorage writes',async()=>{
 const values=setup();
 const collections=['geofield_strike_dip','geofield_local_datasets','geofield_trips','geofield_stereonets','geofield_field_notes','geofield_note_folders','geofield_recently_deleted','geofield_account_preferences','geofield_export_defaults'];
 const row={id:'one',trashId:'one',key:'one',notes:'retained'};
 for(const collection of collections) values.set(collection+(collection==='geofield_field_notes'||collection==='geofield_note_folders'?':a':':account:a'),JSON.stringify([row]));
 localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
 await initializeRecordStorage();
 for(const collection of collections) assert.deepEqual(readRecordArray(collection),[row]);
 await initializeRecordStorage(true);
 for(const collection of collections) assert.deepEqual(readRecordArray(collection),[row]);
 assert.equal([...values.keys()].filter(k=>collections.some(c=>k.startsWith(c))).length,0);
});
test('editing one record only writes that record and retains untouched data',async()=>{
 setup();await initializeRecordStorage();
 await writeRecordArray(key,[{queuedId:'one',notes:'a'},{queuedId:'two',notes:'b'}]);
 const put=IDBObjectStore.prototype.put, writes:unknown[]=[];
 IDBObjectStore.prototype.put=function(value:any,...args:any[]){if(this.name==='records')writes.push(value);return put.call(this,value,...args as [any]);};
 try{await writeRecordArray(key,[{queuedId:'one',notes:'edited'},{queuedId:'two',notes:'b'}]);}finally{IDBObjectStore.prototype.put=put;}
 assert.deepEqual(writes,[{queuedId:'one',notes:'edited'}]);
 await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),[{queuedId:'one',notes:'edited'},{queuedId:'two',notes:'b'}]);
});
test('interrupted cleanup resumes from committed records without resurrecting old data',async()=>{
 const values=setup();values.set(key,JSON.stringify([{queuedId:'old'}]));
 const remove=localStorage.removeItem;localStorage.removeItem=()=>{throw Error('interrupted');};
 await assert.rejects(initializeRecordStorage(),/interrupted/);
 assert.ok(values.has(key));localStorage.removeItem=remove;
 await initializeRecordStorage();assert.equal(values.has(key),false);
 await writeRecordArray(key,[]);await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),[]);
});
test('unchanged saves do not allocate writes even when the database is full',async()=>{
 setup();await initializeRecordStorage();await writeRecordArray(key,[{queuedId:'keep'}]);
 const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(){throw new DOMException('full','QuotaExceededError');};
 try{await writeRecordArray(key,[{queuedId:'keep'}]);}finally{IDBObjectStore.prototype.put=put;}
 assert.deepEqual(readRecordArray(key),[{queuedId:'keep'}]);
});
test('independent concurrent deletion and addition do not resurrect deleted rows',async()=>{
 setup();await initializeRecordStorage();await writeRecordArray(key,[{queuedId:'remove'}]);
 await Promise.all([writeRecordArray(key,[]),writeRecordArray(key,[{queuedId:'remove'},{queuedId:'new'}])]);
 await initializeRecordStorage(true);assert.deepEqual(readRecordArray(key),[{queuedId:'new'}]);
});
