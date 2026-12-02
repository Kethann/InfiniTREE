import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

const context = {window:{},crypto:webcrypto};
runInNewContext(await readFile('event-schema.js','utf8'),context);
runInNewContext(await readFile('model.js','utf8'),context);
const data = context.window.GardenData;
const garden = data.validate(data.sample());
assert(!Object.hasOwn(garden.people[0],'photo'),'Existing records need no migration');
for (const photo of ['https://example.com/photo.jpg','javascript:alert(1)','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,aAAA','data:image/jpeg;base64,/9j/" onerror="alert(1)',42,{},null]) {
  const next = data.copy(garden); next.people[0].photo = photo;
  assert.throws(()=>data.validate(next),/photo/i);
  assert.equal(data.validPhoto(photo),false);
}
const envelope = 'data:image/jpeg;base64,/9j/2Q==';
const next = data.copy(garden); next.people[0].photo = envelope;
assert.equal(data.validate(JSON.parse(JSON.stringify(next))).people[0].photo,envelope);
assert(!Object.hasOwn(garden.people[0],'photo'),'Validation does not mutate source records');
next.people[0].photo = 'data:image/jpeg;base64,/9j/'+'A'.repeat(65536);
assert.throws(()=>data.validate(next),/photo/i);
next.people = Array.from({length:20},(_,index)=>({...garden.people[0],id:'photo-'+index,photo:'data:image/jpeg;base64,/9j/'+'A'.repeat(60000)}));
next.links = [];
assert.throws(()=>data.validate(next),/Photo storage is full/);
console.log('Photo schema: optional field, round-trip, nonmutation, unsafe URL/MIME/base64 rejection, per-photo and aggregate limits passed.');
