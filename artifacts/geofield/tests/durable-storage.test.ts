import assert from "node:assert/strict";
import { test } from "node:test";
import { removeAccountLocalData, getStorageAccountId, assertStorageAccount } from "../src/lib/storage-account.ts";
import { readDurableArray, writeDurableArray } from "../src/lib/durable-storage.ts";

function setup() {
  const values = new Map<string,string>();
  let fail = "";
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    get length() { return values.size; }, key: (i:number) => [...values.keys()][i] ?? null,
    removeItem: (key:string) => values.delete(key),
    getItem: (key:string) => values.get(key) ?? null,
    setItem: (key:string,value:string) => { if (key === fail) throw new Error("full"); values.set(key,value); },
  }});
  return { values, fail: (key:string) => { fail = key; } };
}
test("corrupt primary recovers even when repair cannot be written", () => {
  const s = setup(); s.values.set("items", "broken"); s.values.set("items__backup", '[{"id":1}]'); s.fail("items");
  assert.deepEqual(readDurableArray("items"), [{id:1}]);
});
test("both copies corrupt blocks overwrite and preserves original bytes", () => {
  const s = setup(); s.values.set("items", "broken"); s.values.set("items__backup", "also broken");
  assert.throws(() => writeDurableArray("items", []), /preserved/);
  assert.equal(s.values.get("items"), "broken");
});
test("failed primary write keeps the last committed collection recoverable", () => {
  const s = setup(); writeDurableArray("items", [{id:1}]); s.fail("items");
  assert.throws(() => writeDurableArray("items", [{id:2}]));
  s.values.set("items", "broken"); assert.deepEqual(readDurableArray("items"), [{id:1}]);
});
test("legacy data belongs to one account and survives logout and account switching", () => {
  const s = setup(); s.values.set("geofield_strike_dip", '[{"id":"original"}]');
  s.values.set("geofield-account:pool", JSON.stringify({user:{id:"a"}}));
  assert.deepEqual(readDurableArray("geofield_strike_dip"), [{id:"original"}]);
  s.values.set("geofield-account:pool", JSON.stringify({signedOut:true}));
  assert.deepEqual(readDurableArray("geofield_strike_dip"), []);
  s.values.set("geofield-account:pool", JSON.stringify({user:{id:"b"}}));
  assert.deepEqual(readDurableArray("geofield_strike_dip"), []);
  writeDurableArray("geofield_strike_dip", [{id:"b-note"}]);
  s.values.set("geofield-account:pool", JSON.stringify({user:{id:"a"}}));
  assert.deepEqual(readDurableArray("geofield_strike_dip"), [{id:"original"}]);
  assert.equal(s.values.get("geofield_strike_dip"), '[{"id":"original"}]');
});

test("deleting one account leaves the other account's notes and samples intact", () => {
 const s=setup();s.values.set("geofield_offline_queue:account:a", "[1]");s.values.set("geofield_offline_queue:account:b", "[2]");s.values.set("geofield_field_notes:b", "[3]");
 removeAccountLocalData("a");assert.equal(s.values.has("geofield_offline_queue:account:a"),false);assert.equal(s.values.get("geofield_offline_queue:account:b"),"[2]");assert.equal(s.values.get("geofield_field_notes:b"),"[3]");
});

test("multiple saved auth pools cannot select an arbitrary account", () => {
 const s=setup();s.values.set("geofield-account:staging",JSON.stringify({user:{id:"staging-user"}}));s.values.set("geofield-account:production",JSON.stringify({user:{id:"production-user"}}));
 assert.equal(getStorageAccountId(),null);s.values.set("geofield-active-account-profile","geofield-account:production");assert.equal(getStorageAccountId(),"production-user");
});

test("async saves refuse a switched or logged-out storage account", () => {
  const s = setup();
  s.values.set("geofield-account:pool", JSON.stringify({user:{id:"a"}}));
  assert.doesNotThrow(() => assertStorageAccount("a"));
  s.values.set("geofield-account:pool", JSON.stringify({user:{id:"b"}}));
  assert.throws(() => assertStorageAccount("a"), /account changed/);
  s.values.set("geofield-account:pool", JSON.stringify({signedOut:true}));
  assert.throws(() => assertStorageAccount("a"), /account changed/);
});

test('redundant backup cannot block a primary save at the storage quota', () => {
 const s = setup();
 writeDurableArray('items', [{id:1}]);
 const set = localStorage.setItem;
 localStorage.setItem = (key, value) => {
   const next = new Map(s.values); next.set(key, value);
   if ([...next.values()].join('').length > 25) throw new DOMException('full', 'QuotaExceededError');
   set(key, value);
 };
 writeDurableArray('items', [{id:2, value:3}]);
 assert.deepEqual(readDurableArray('items'), [{id:2, value:3}]);
 assert.throws(() => writeDurableArray('items', [{text:'too big'.repeat(100)}]), /full/);
 assert.deepEqual(readDurableArray('items'), [{id:2, value:3}]);
});

test('first save succeeds when there is space for one copy but not two', () => {
 const s = setup();
 localStorage.setItem = (key, value) => {
  if (key.endsWith('__backup')) throw new DOMException('full', 'QuotaExceededError');
  s.values.set(key, value);
 };
 writeDurableArray('items', [{id:1}]);
 assert.deepEqual(readDurableArray('items'), [{id:1}]);
});

test('new collection can reclaim identical account backups without removing originals or other revisions', () => {
 const s = setup();
 s.values.set('geofield-account:pool', JSON.stringify({user:{id:'a'}}));
 s.values.set('geofield_legacy_data_owner', 'a');
 const primary = 'geofield_strike_dip:account:a';
 const large = JSON.stringify([{notes:'x'.repeat(1000)}]);
 s.values.set(primary, large); s.values.set(primary+'__backup', large);
 s.values.set('geofield_trips:account:a', '[1]'); s.values.set('geofield_trips:account:a__backup', '[2]');
 s.values.set('geofield_trips:account:b', '[3]'); s.values.set('geofield_trips:account:b__backup', '[3]');
 s.values.set('geofield_stereonets:account:a', 'broken'); s.values.set('geofield_stereonets:account:a__backup', '[4]');
 const limit = [...s.values.values()].join('').length;
 localStorage.setItem = (key,value) => {
  const next = new Map(s.values); next.set(key,value);
  if ([...next.values()].join('').length > limit) throw new DOMException('full','QuotaExceededError');
  s.values.set(key,value);
 };
 writeDurableArray('geofield_offline_queue', [{id:'new'}]);
 assert.deepEqual(readDurableArray('geofield_offline_queue'), [{id:'new'}]);
 assert.equal(s.values.get(primary), large);
 assert.equal(s.values.has(primary+'__backup'), false);
 assert.equal(s.values.get('geofield_trips:account:a__backup'), '[2]');
 assert.equal(s.values.get('geofield_trips:account:b__backup'), '[3]');
 assert.equal(s.values.get('geofield_stereonets:account:a__backup'), '[4]');
});

test('unchanged saves succeed without any new storage writes', () => {
 const s=setup(); writeDurableArray('items', [{id:1}]);
 localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError');};
 writeDurableArray('items', [{id:1}]);
 assert.deepEqual(readDurableArray('items'), [{id:1}]);
});

test('legacy migration commits current primary without first duplicating an older backup', () => {
 const s=setup();
 s.values.set('geofield-account:pool', JSON.stringify({user:{id:'a'}}));
 s.values.set('geofield_legacy_data_owner','a');
 s.values.set('geofield_strike_dip','[{"id":"current"}]');
 s.values.set('geofield_strike_dip__backup','[{"id":"old"}]');
 const set=localStorage.setItem;
 localStorage.setItem=(key,value)=>{
  if(key.endsWith('__backup')) throw new DOMException('full','QuotaExceededError');
  set(key,value);
 };
 assert.deepEqual(readDurableArray('geofield_strike_dip'), [{id:'current'}]);
 assert.equal(s.values.get('geofield_strike_dip__backup'),'[{"id":"old"}]');
});
