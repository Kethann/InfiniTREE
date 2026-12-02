import assert from 'node:assert/strict';
import * as filesystem from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { openCircleStorage, validateCircleDatabase } from '../circle-storage.mjs';
import GardenStorage from '../garden-storage.js';

const root = path.resolve('.preview-storage-tests-' + randomUUID());
const database = {version:1,users:[],sessions:[],families:[],invites:[]};
const filename = path.join(root,'circles.json');
let failure = '';
const io = {
  ...filesystem,
  async rename(from,to) {
    if (failure === 'replace' && to === filename) throw new Error('Simulated disk failure');
    if (failure === 'backup' && path.dirname(to) === path.join(root,'backups')) throw new Error('Simulated backup failure');
    return filesystem.rename(from,to);
  },
  async open(target,...args) {
    const handle = await filesystem.open(target,...args);
    if (failure === 'flush' && target.startsWith(filename + '.')) {
      return {writeFile:(...values) => handle.writeFile(...values),sync:async () => { throw new Error('Simulated flush failure'); },close:() => handle.close()};
    }
    return handle;
  }
};
let store = await openCircleStorage(root,{io});
try {
  assert.deepEqual(store.read(),database);
  await assert.rejects(openCircleStorage(root),/locked/);
  await store.write({...database,testRevision:1});
  let names = await filesystem.readdir(path.join(root,'backups'));
  assert.equal(names.length,1);
  assert.deepEqual(JSON.parse(await filesystem.readFile(path.join(root,'backups',names[0]),'utf8')),database);
  for (const mode of ['replace','backup','flush']) {
    failure = mode;
    const before = await filesystem.readFile(filename,'utf8');
    await assert.rejects(store.write({...database,testRevision:2}),/Simulated/);
    assert.equal(await filesystem.readFile(filename,'utf8'),before);
    assert.equal(store.read().testRevision,1);
    assert.equal((await filesystem.readdir(root)).some(name => name.endsWith('.tmp')),false);
  }
  failure = '';
  await assert.rejects(store.write({...database,version:2}),/Unsupported/);
  for (let revision = 2; revision <= 15; revision++) await store.write({...database,testRevision:revision});
  names = await filesystem.readdir(path.join(root,'backups'));
  assert.equal(names.length,10);
  const revisions = [];
  for (const name of names) revisions.push(validateCircleDatabase(JSON.parse(await filesystem.readFile(path.join(root,'backups',name),'utf8'))).testRevision);
  assert.deepEqual(revisions.sort((first,second) => first-second),[5,6,7,8,9,10,11,12,13,14]);
  await store.close();
  await store.close();
  await assert.rejects(store.write(database),/closed/);
  store = await openCircleStorage(root);
  assert.equal(store.read().testRevision,15);
  const external = JSON.stringify({...database,testRevision:99});
  await filesystem.writeFile(filename,external);
  await assert.rejects(store.write(database),/changed outside/);
  assert.equal(await filesystem.readFile(filename,'utf8'),external);
  await store.close();
  await filesystem.writeFile(filename,'{unreadable');
  await assert.rejects(openCircleStorage(root),/Existing data has not been replaced/);
  assert.equal(await filesystem.readFile(filename,'utf8'),'{unreadable');
  await assert.rejects(filesystem.access(path.join(root,'circles.lock')));
  await filesystem.rename(filename,path.join(root,'unreadable-preserved.json'));
  await assert.rejects(openCircleStorage(root),/primary database is missing/);
  const backup = path.join(root,'backups',names.sort().at(-1));
  await filesystem.copyFile(backup,filename);
  store = await openCircleStorage(root);
  assert.ok(store.read().testRevision >= 5);
  assert.throws(() => validateCircleDatabase({...database,sessions:[{userId:'missing'}]}),/session/);
  assert.throws(() => validateCircleDatabase({...database,users:[{id:'duplicate'},{id:'duplicate'}]}),/duplicate/);
  console.log('Server storage: lock, backups, retention, restart, restore, corrupt/missing data, external edits, invalid records and disk/flush failures passed.');
} finally { await store.close(); }

const values = new Map();
let rejectedKey = '';
const browser = {
  getItem:key => values.get(key) ?? null,
  setItem(key,value) { if (key === rejectedKey) throw new Error('Quota exceeded'); values.set(key,value); }
};
const validate = value => {
  if (!value || value.version !== 1 || typeof value.name !== 'string') throw new Error('Invalid garden');
  return structuredClone(value);
};
const sample = () => ({version:1,name:'Sample'});
const first = GardenStorage.open(browser,validate,sample);
assert.equal(first.loadError,false);
first.save({...sample(),name:'First saved'});
const second = GardenStorage.open(browser,validate,sample);
first.save({...sample(),name:'Latest'});
assert.equal(second.changed(),true);
assert.throws(() => second.save({...sample(),name:'Stale overwrite'}),/Another tab/);
assert.equal(JSON.parse(browser.getItem(GardenStorage.key)).name,'Latest');
assert.equal(first.recovery().garden.name,'First saved');
const original = browser.getItem(GardenStorage.key);
for (const key of [GardenStorage.key,GardenStorage.recoveryKey]) {
  rejectedKey = key;
  assert.throws(() => first.save({...sample(),name:'Must not save'}),/could not save/);
  assert.equal(browser.getItem(GardenStorage.key),original);
}
rejectedKey = '';
first.save({...sample(),name:'Recovered from write failure'});
assert.equal(first.recovery().garden.name,'Latest');
values.set(GardenStorage.key,'{corrupt');
const broken = GardenStorage.open(browser,validate,sample);
assert.equal(broken.loadError,true);
assert.equal(browser.getItem(GardenStorage.key),'{corrupt');
broken.save(sample());
assert.equal(browser.getItem(GardenStorage.key + '-unreadable'),'{corrupt');
assert.equal(broken.recovery().garden.name,'Latest');
values.delete(GardenStorage.key);
assert.throws(() => broken.save(sample()),/Another tab/);
const denied = GardenStorage.open({getItem() { throw new Error('Denied'); }},validate,sample);
assert.equal(denied.loadError,true);
assert.throws(() => denied.save(sample()),/unavailable/);
console.log('Browser storage: previous-version recovery, stale-tab blocking, cleared storage, quota failures, corrupt preservation and denied access passed.');
console.log('Disposable fixtures: ' + root);
