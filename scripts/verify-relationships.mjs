import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { relationshipFixture } from './relationship-fixture.mjs';

const context = {window:{},crypto:webcrypto};
runInNewContext(await readFile(new URL('../event-schema.js',import.meta.url),'utf8'),context);
runInNewContext(await readFile(new URL('../model.js',import.meta.url),'utf8'),context);
const data = context.window.GardenData;
const garden = data.validate(relationshipFixture);
const before = JSON.stringify(garden);
const relatives = data.kinship(garden,'focus');
assert(relatives.get('mother').some(record => record.role === 'parent'));
assert(relatives.get('sibling').some(record => record.role === 'sibling' && !record.uncertain));
assert(relatives.get('possible').every(record => record.uncertain));
assert(relatives.get('partner').every(record=>record.role==='affinity'), 'A parent’s partner is an affinity connection, not an inferred parent');
assert(!relatives.has('outsider'), 'Custom labels must not establish kinship');
assert.equal(relatives.get('cousin').filter(record => record.role === 'cousin').length,2);
assert(relatives.get('grandma').some(record => record.role === 'grandparent'));
assert(relatives.get('uncle').some(record => record.role === 'parents-sibling'));
assert(!relatives.get('sibling').some(record => record.role === 'cousin'));
assert(!relatives.has('focus'));
assert.equal(data.kinship(garden,'missing').size,0);
assert(data.kinship(garden,'mother').get('sibling').some(record => record.role === 'child'));
assert(data.kinship(garden,'grandma').get('focus').some(record => record.role === 'grandchild'));
assert(data.kinship(garden,'uncle').get('focus').some(record => record.role === 'nibling'));
let paths = 0;
relatives.forEach(records => records.forEach(record => {
  assert.equal(record.path[0],'focus');
  assert.equal(record.path.length,record.links.length+1);
  assert.equal(new Set(record.path).size,record.path.length);
  record.links.forEach((id,index) => {
    const link = garden.links.find(item => item.id === id);
    assert([link.from,link.to].includes(record.path[index]));
    assert([link.from,link.to].includes(record.path[index+1]));
  });
  paths++;
}));
const combined = {...garden,people:garden.people.map(person => ({...person,treeId:'family-a'}))};
const layout = data.layout(combined,'family-a');
const points = layout.positions;
assert.equal(points.get('focus').y,points.get('cousin').y);
assert.equal(points.get('focus').y,points.get('sibling').y);
assert.equal(points.get('focus').y,points.get('possible').y);
assert.equal(Math.abs(points.get('mother').x-points.get('partner').x),240);
assert.equal(Math.abs(points.get('uncle').x-points.get('aunt').x),240);
assert.equal(Math.abs(points.get('focus').x-points.get('sibling').x),240);
for (const [personId,first] of points) for (const [otherId,second] of points) {
  if (personId === otherId) continue;
  assert(first.x+first.width <= second.x || second.x+second.width <= first.x || first.y+first.height <= second.y || second.y+second.height <= first.y);
}
assert.equal(JSON.stringify(garden),before,'Exploring relationships must not change saved facts');
console.log('Relationships: direct/derived/uncertain links, cross-tree cousins, '+paths+' evidence paths, sibling grouping, partner adjacency and collision-free cards passed.');
