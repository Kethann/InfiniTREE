import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {relationshipFixture} from './relationship-fixture.mjs';

const context={window:{},crypto:webcrypto};
for (const file of ['event-schema.js','model.js']) runInNewContext(await readFile(file,'utf8'),context);
const data=context.window.GardenData;
const garden=data.validate(relationshipFixture);
garden.links.push({id:'marriage',type:'partner',from:'focus',to:'cousin',union:'married',description:'Married in 2024. Family register, page 8.'});
const original=JSON.stringify(garden);
const result=data.kinship(garden,'focus');
assert.equal(result.get('cousin').filter(record=>record.role==='cousin').length,2);
assert(result.get('cousin').some(record=>record.role==='partner' && record.label==='Spouse'));
assert(result.get('uncle').some(record=>record.role==='affinity' && record.label==='Spouse’s parent'));
assert(result.get('sibling').some(record=>record.parentKinds.includes('adoptive')));
assert.equal(JSON.stringify(garden),original);
garden.links.at(-1).union='partner';
assert(data.kinship(garden,'focus').get('cousin').some(record=>record.label==='Partner'));
assert(!data.kinship(garden,'focus').get('cousin').some(record=>record.label==='Spouse'));
garden.links.at(-1).to='uncle';garden.links.at(-1).union='married';
const intergeneration=data.kinship(garden,'focus');
assert(intergeneration.get('uncle').some(record=>record.label==='Spouse'));
assert(intergeneration.get('uncle').some(record=>record.role==='parents-sibling'));
const reverse=data.kinship(garden,'uncle');
assert(reverse.get('focus').some(record=>record.label==='Spouse'));
assert(reverse.get('focus').some(record=>record.role==='nibling'));
const combined={...garden,people:garden.people.map(person=>({...person,treeId:'all'}))};
const positions=[...data.compactLayout(combined,'all').positions.values()];
positions.forEach((point,index)=>positions.slice(index+1).forEach(other=>assert(point.x+point.width<=other.x || other.x+other.width<=point.x || point.y+point.height<=other.y || other.y+other.height<=point.y)));
const build=(ids,edges)=>data.validate({version:1,trees:[{id:'tree',name:'Recorded family'}],people:ids.map(id=>({id,name:id,treeId:'tree'})),links:edges.map(([from,to],index)=>({id:'link-'+index,type:'parent',from,to,kind:'birth'}))});
const removed=build(['ancestor','left1','left2','focus','right1','right2','right3','relative'],[['ancestor','left1'],['left1','left2'],['left2','focus'],['ancestor','right1'],['right1','right2'],['right2','right3'],['right3','relative']]);
const cousin=data.kinship(removed,'focus').get('relative')[0];
assert.equal(cousin.label,'Second cousin once removed');
assert.equal(cousin.cousinDegree,2);assert.equal(cousin.removed,1);
assert.equal(cousin.commonAncestorId,'ancestor');assert.equal(cousin.generationsFromFocus,3);assert.equal(cousin.generationsFromRelative,4);
assert.equal(data.kinship(removed,'relative').get('focus')[0].label,'Second cousin once removed');
const double=build(['grand1','grand2','grand3','grand4','parent1','parent2','parent3','parent4','focus','relative'],[
  ...['grand1','grand2'].flatMap(parent=>[['parent1',parent],['parent3',parent]].map(([child,from])=>[from,child])),
  ...['grand3','grand4'].flatMap(parent=>[['parent2',parent],['parent4',parent]].map(([child,from])=>[from,child])),
  ['parent1','focus'],['parent2','focus'],['parent3','relative'],['parent4','relative']
]);
const doubleRecords=data.kinship(double,'focus').get('relative').filter(record=>record.role==='cousin');
assert.equal(doubleRecords.length,4);
assert.equal(new Set(doubleRecords.map(record=>JSON.stringify([record.path[1],record.path.at(-2)]))).size,2,'Two parent-pair branches remain distinct, not just two grandparent paths');
const collapse=build(['root','left','right','focus'],[['root','left'],['root','right'],['left','focus'],['right','focus']]);
assert.equal(data.kinship(collapse,'focus').get('root').length,2,'Repeated ancestor paths stay separate');
const long=build(Array.from({length:30},(_,index)=>'person-'+index),Array.from({length:29},(_,index)=>['person-'+index,'person-'+(index+1)]));
assert(data.kinship(long,'person-0').limits.truncated);
assert([...data.kinship(long,'person-0').values()].flat().every(record=>record.links.length<=10));
const denseIds=Array.from({length:56},(_,index)=>'dense-'+index);
const denseEdges=Array.from({length:6},(_,row)=>Array.from({length:8},(_,parent)=>Array.from({length:8},(_,child)=>['dense-'+(row*8+parent),'dense-'+((row+1)*8+child)]))).flat(2);
const dense=data.kinship(build(denseIds,denseEdges),'dense-0');
assert(dense.limits.truncated);assert(dense.limits.expanded<=16000);
assert([...dense.values()].every(records=>records.length<=32));
for (const records of result.values()) for (const record of records) {
  assert.equal(new Set(record.path).size,record.path.length);
  assert.equal(record.path.length,record.links.length+1);
}
assert.throws(()=>data.validate({...garden,links:[...garden.links,{id:'invalid',from:'focus',to:'outsider',type:'partner',union:'guessed'}]}));
assert.throws(()=>data.validate({...garden,links:garden.links.map(link=>({...link,description:'x'.repeat(2001)}))}));
const notesOnly=build(['first','second'],[]);
notesOnly.links=[{id:'note',type:'custom',from:'first',to:'second',label:'Cousins',description:'Married, shared ancestor'}];
assert.equal(data.kinship(notesOnly,'first').size,0,'Descriptions never create kinship');
console.log('Multiple relationships: spouse + cousin, marriage across generations, reverse roles, non-overlap, cousin degree/removal, two parental branches, repeated ancestors, typed parent links, search bounds, validation and notes-only safety passed.');
