import { IDBFactory } from 'fake-indexeddb';
import { initializeRecordStorage } from '../src/lib/record-storage.ts';
import { loadTemplates } from '../src/lib/sample-sheet-defaults.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acknowledgePreference, initializeAccountPreferences, loadAccountPreferences, mergeAccountPreferences, readAccountPreference, writeAccountPreference, type AccountPreference } from '../src/lib/account-preferences.ts';
import { syncPreferenceRecords, type PreferenceSyncStore } from '../src/lib/sync-account-preferences-core.ts';

function device(account = 'owner') {
  const database = new IDBFactory();
  const values = new Map<string,string>([['geofield-account:pool', JSON.stringify({user:{id:account}})]]);
  const activate = () => { Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:database}); Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
    get length(){ return values.size; }, key:(i:number)=>[...values.keys()][i]??null,
    getItem:(key:string)=>values.get(key)??null, setItem:(key:string,value:string)=>values.set(key,value), removeItem:(key:string)=>values.delete(key),
  }}); };
  const ready = async () => { activate(); await initializeRecordStorage(); };
  return {values, activate, ready};
}
function fixture() {
  const cloud = new Map<string,AccountPreference>();
  const store = (d:ReturnType<typeof device>):PreferenceSyncStore => ({
    check:()=>d.ready(), load:()=>{d.activate();return loadAccountPreferences();},
    list:async()=>structuredClone([...cloud.values()]),
    put:async e=>{cloud.set(e.revision,structuredClone(e));}, get:async e=>structuredClone(cloud.get(e.revision)),
    acknowledge:async e=>{d.activate();await acknowledgePreference(e);}, merge:async entries=>{d.activate();await mergeAccountPreferences(entries);},
  });
  return {cloud,store};
}
test('phone and website exchange defaults independently per sample type, preserving IDs and ordering',async()=>{
  const phone=device(), web=device(), f=fixture();
  await phone.ready();
  const water={labels:['Alkalinity'],customIds:['custom-1'],basicOrder:['location','name'],parameterOrder:['custom-1','ph'],hiddenParameters:['.$turbidity']};
  await writeAccountPreference('sample-sheet:water',water);
  await syncPreferenceRecords(f.store(phone)); await syncPreferenceRecords(f.store(web));
  await web.ready(); assert.deepEqual(readAccountPreference('sample-sheet:water'),water);
  assert.deepEqual(loadTemplates().water.hiddenParameters, ['.$turbidity']);
  await writeAccountPreference('sample-sheet:rock',{labels:['Grain size']});
  await syncPreferenceRecords(f.store(web)); await syncPreferenceRecords(f.store(phone));
  await phone.ready(); assert.deepEqual(readAccountPreference('sample-sheet:rock'),{labels:['Grain size']});
  assert.deepEqual(readAccountPreference('sample-sheet:water'),water);
  assert.equal(loadAccountPreferences().some(e=>e.pending),false);
});
test('failed upload and failed readback preserve pending changes across reopening',async()=>{
  const d=device(),f=fixture(); await d.ready();await writeAccountPreference('north-reference','magnetic');
  await assert.rejects(syncPreferenceRecords({...f.store(d),put:async()=>{throw Error('offline');}}));
  await d.ready();assert.equal(loadAccountPreferences()[0].pending,true);
  await assert.rejects(syncPreferenceRecords({...f.store(d),get:async()=>({})}));
  await d.ready();assert.equal(loadAccountPreferences()[0].pending,true);
  await syncPreferenceRecords(f.store(d));await d.ready();assert.equal(loadAccountPreferences()[0].pending,false);
});
test('edit made during upload is not acknowledged or overwritten by older upload',async()=>{
  const d=device(),f=fixture();await d.ready();await writeAccountPreference('north-reference','true');
  const s=f.store(d);
  await syncPreferenceRecords({...s,put:async e=>{await s.put(e);await d.ready();await writeAccountPreference('north-reference','magnetic');}});
  await d.ready();assert.equal(readAccountPreference('north-reference'),'magnetic');assert.equal(loadAccountPreferences()[0].pending,true);
  await syncPreferenceRecords(s);await d.ready();assert.equal(loadAccountPreferences()[0].pending,false);
});
test('simultaneous revisions converge and cloud retains both revisions',async()=>{
  const a=device(),b=device(),f=fixture();
  await a.ready();await writeAccountPreference('north-reference','true');
  await b.ready();await writeAccountPreference('north-reference','magnetic');
  await syncPreferenceRecords(f.store(a));await syncPreferenceRecords(f.store(b));await syncPreferenceRecords(f.store(a));
  await a.ready();const result=readAccountPreference('north-reference');await b.ready();assert.equal(readAccountPreference('north-reference'),result);assert.equal(f.cloud.size,2);
});
test('legacy imports yield to cloud settings and cannot migrate into another account',async()=>{
  const d=device(),f=fixture(); d.values.set('geofield_custom_param_templates',JSON.stringify({water:['Old']}));
  await d.ready();await initializeAccountPreferences();assert.equal(loadAccountPreferences()[0].legacy,true);
  f.cloud.set('remote',{key:'sample-sheet:water',value:{labels:['Current']},revision:'remote',updatedAt:1});
  await syncPreferenceRecords(f.store(d));await d.ready();assert.deepEqual(readAccountPreference('sample-sheet:water'),{labels:['Current']});
  assert.equal(d.values.has('geofield_custom_param_templates'),false);
  d.values.set('geofield-account:pool',JSON.stringify({user:{id:'different'}}));await d.ready();await initializeAccountPreferences();assert.deepEqual(loadAccountPreferences(),[]);
});
test('deleted map layer tombstone propagates and is not resurrected',async()=>{
  const a=device(),b=device(),f=fixture();await a.ready();await writeAccountPreference('map-layer:one',{id:'one'});
  await syncPreferenceRecords(f.store(a));await syncPreferenceRecords(f.store(b));
  await b.ready();await writeAccountPreference('map-layer:one',null);await syncPreferenceRecords(f.store(b));await syncPreferenceRecords(f.store(a));
  await a.ready();assert.equal(readAccountPreference('map-layer:one'),null);
});
test('account switch interrupts sync before acknowledgment',async()=>{
  const d=device(),f=fixture();await d.ready();await writeAccountPreference('north-reference','true');let switched=false;
  const s=f.store(d);
  await assert.rejects(syncPreferenceRecords({...s,check:async()=>{if(switched)throw Error('account changed');await d.ready();},put:async e=>{await s.put(e);switched=true;}}),/account changed/);
  await d.ready();assert.equal(loadAccountPreferences()[0].pending,true);
});
test('invalid cloud revision cannot overwrite local settings',async()=>{
  const d=device(),f=fixture();await d.ready();await writeAccountPreference('north-reference','true');
  await assert.rejects(syncPreferenceRecords({...f.store(d),list:async()=>[{updatedAt:1,value:'bad'} as AccountPreference]}));
  await d.ready();assert.equal(readAccountPreference('north-reference'),'true');assert.equal(loadAccountPreferences()[0].pending,true);
});
test('malformed legacy defaults preserve original bytes and fail visibly',async()=>{
  const d=device();await d.ready();d.values.set('geofield_custom_param_templates','broken JSON');
  await assert.rejects(initializeAccountPreferences,/preserved/);assert.equal(d.values.get('geofield_custom_param_templates'),'broken JSON');
});
test('large legacy layers migrate with full localStorage and retain archived originals',async()=>{
 const d=device();d.values.set('geofield_custom_layers',JSON.stringify([{id:'large',geojson:{coordinates:Array.from({length:10000},(_,i)=>[i,i])}}]));
 await d.ready();localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError');};
 await initializeAccountPreferences();
 assert.ok(readAccountPreference('map-layer:large'));
 assert.equal(d.values.has('geofield_custom_layers'),false);
 await d.ready();await initializeAccountPreferences();assert.ok(readAccountPreference('map-layer:large'));
});
