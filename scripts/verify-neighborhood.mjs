import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';

const context = { window: {}, crypto: webcrypto };
runInNewContext(await readFile(new URL('../event-schema.js',import.meta.url),'utf8'),context);
runInNewContext(await readFile(new URL('../model.js', import.meta.url), 'utf8'), context);
const data = context.window.GardenData;
const garden = data.validate(data.sample());
assert.equal(garden.houses.length, 0);
assert.equal(garden.jointFamilies.length, 0);
assert.equal(garden.people[0].currentLocation, '');
const treeId = garden.trees[0].id;
garden.people[0].currentLocation = 'Hyderabad, Telangana';
garden.houses.push({id:'home', treeId, name:'Grandparents’ home', relationship:'Relatives', location:'Nellore'});
const restored = data.validate(JSON.parse(JSON.stringify(garden)));
assert.equal(restored.people[0].currentLocation, 'Hyderabad, Telangana');
assert.equal(restored.houses[0].name, 'Grandparents’ home');
for (const mutate of [
  state => { state.houses[0].treeId = 'missing'; },
  state => { state.houses.push(state.houses[0]); },
  state => { state.houses[0].name = ' '; },
  state => { state.houses[0].location = 42; },
  state => { state.people[0].currentLocation = 'x'.repeat(301); }
]) {
  const invalid = data.copy(garden);
  mutate(invalid);
  assert.throws(() => data.validate(invalid));
}
const grown = data.treeGrowth(garden, treeId);
const small = data.treeGrowth(garden, garden.trees[1].id);
assert.equal(grown.count, 5);
assert.equal(grown.generations, 3);
assert.equal(grown.branches, 4);
assert(grown.scale > small.scale);
assert.equal(small.branches, 0);
const fixture = data.validate({version:1, trees:['a','b','c','d'].map(id => ({id,name:id})), people:['a','b','c','d'].map(id => ({id:'person-'+id,treeId:id,name:id})), links:[{id:'ab',from:'person-a',to:'person-b',type:'partner'},{id:'ac',from:'person-a',to:'person-c',type:'custom',label:'Friend'}]});
const sizes = new Map(fixture.trees.map(tree => [tree.id, {width:340,height:500}]));
const geometry = data.orchardLayout(fixture, sizes);
const distance = (first, second) => Math.hypot(first.x - second.x, first.y - second.y);
assert(distance(geometry.positions.get('a'), geometry.positions.get('b')) < distance(geometry.positions.get('a'), geometry.positions.get('c')));
assert(distance(geometry.positions.get('a'), geometry.positions.get('c')) < distance(geometry.positions.get('a'), geometry.positions.get('d')));
assert.equal(data.neighborhood(fixture).strength('a','b'), 3);
fixture.links.push({id:'ac2',from:'person-c',to:'person-a',type:'custom',label:'Another label'});
assert.equal(data.neighborhood(fixture).strength('a','c'), 1);
for (let index = 0; index < 20; index++) {
  fixture.trees.push({id:'extra-'+index,name:'Extra tree',x:40,y:40});
  fixture.people.push({id:'extra-person-'+index,treeId:'extra-'+index,name:'Extra person',birthYear:''});
  fixture.links.push({id:'extra-link-'+index,from:'person-'+['a','b','c','d'][index%4],to:'extra-person-'+index,type:'custom',label:'Relative'});
  sizes.set('extra-'+index,{width:340,height:450 + index%5 * 173});
}
let collisionChecks = 0;
for (const narrow of [false,true]) {
  const result = data.orchardLayout(fixture, sizes, narrow);
  assert.deepEqual([...result.positions], [...data.orchardLayout(fixture, sizes, narrow).positions]);
  const positions = [...result.positions.values()];
  positions.forEach((first, index) => {
    assert(first.x >= 30 && first.y >= 20);
    positions.slice(index+1).forEach(second => {
      assert(first.x + first.width <= second.x || second.x + second.width <= first.x || first.y + first.height <= second.y || second.y + second.height <= first.y, 'Neighborhood plots must not overlap');
      collisionChecks++;
    });
  });
}
assert.equal(data.orchardLayout({...fixture,trees:[],people:[],links:[]},new Map()).positions.size, 0);
const jointGarden = data.copy(fixture);
jointGarden.jointFamilies = [{id:'joint-ab',name:'Joint family',treeIds:['a','b']},{id:'joint-cd',name:'Other joint family',treeIds:['c','d']}];
assert.equal(data.validate(jointGarden).jointFamilies.length,2);
for (const mutate of [
  state => { state.jointFamilies[0].treeIds = ['a','a']; },
  state => { state.jointFamilies[0].treeIds = ['a','missing']; },
  state => { state.jointFamilies[0].treeIds = ['a','b','c']; },
  state => { state.jointFamilies[1].treeIds = ['a','c']; },
  state => { state.jointFamilies[0].name = ''; },
  state => { state.jointFamilies.push(state.jointFamilies[0]); }
]) { const invalid = data.copy(jointGarden); mutate(invalid); assert.throws(()=>data.validate(invalid)); }
const beforeGrouping = JSON.stringify(jointGarden);
const groups = data.orchardGroups(jointGarden);
assert.equal(groups.length,jointGarden.trees.length-2);
assert.equal(groups.find(group=>group.treeIds.includes('b')).treeIds.length,2);
for (const narrow of [false,true]) {
  const groupSizes = new Map(groups.map((group,index)=>[group.id,{width:group.jointId && !narrow ? 730 : 340,height:500+index%4*100}]));
  const result = data.groupedOrchardLayout(jointGarden,groupSizes,narrow);
  assert.deepEqual([...result.positions],[...data.groupedOrchardLayout(jointGarden,groupSizes,narrow).positions]);
  const positions = [...result.positions.values()];
  positions.forEach((first,index)=>positions.slice(index+1).forEach(second=>assert(first.x+first.width<=second.x || second.x+second.width<=first.x || first.y+first.height<=second.y || second.y+second.height<=first.y,'Joint groves must not overlap')));
}
assert.equal(JSON.stringify(jointGarden),beforeGrouping,'Grouping must not merge or edit people and relationships');
const shapes = data.validate({version:1,trees:[{id:'wide',name:'Wide'},{id:'tall',name:'Tall'}],people:['wide','tall'].flatMap(treeId=>Array.from({length:6},(_,index)=>({id:treeId+index,treeId,name:treeId+index}))),links:['wide','tall'].flatMap(treeId=>Array.from({length:5},(_,index)=>({id:treeId+'-link'+index,type:'parent',from:treeId+(treeId==='wide'?0:index),to:treeId+(index+1)})))});
assert(data.treeGrowth(shapes,'wide').spread > data.treeGrowth(shapes,'tall').spread);
assert(data.treeGrowth(shapes,'tall').generations > data.treeGrowth(shapes,'wide').generations);
console.log('Joint families: migration, invalid pairs, one-pair membership, grouped collision checks, read-only layout and structure-driven crown variation passed.');
console.log('Neighborhood model: migration, validation, growth, weighted proximity, deterministic layout and ' + collisionChecks + ' collision checks passed.');
