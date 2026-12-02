import assert from 'node:assert/strict';
import Landscape from '../landscape.js';

const plots = [
  {id:'first',x:30,y:20,width:340,height:470,roots:[{x:200,y:340,radius:120}]},
  {id:'second',x:460,y:20,width:340,height:470,roots:[{x:630,y:340,radius:120}]}
];
const edges = [{from:'first',to:'second'}];
const before = JSON.stringify(plots);
const garden = Landscape.create(plots,edges);
assert.equal(garden.patches.length,2);
assert.equal(garden.paths.length,1);
assert.equal(garden.patches[0].rootY,340);
assert.equal(garden.hill,null);
assert.equal(JSON.stringify(plots),before);
assert.deepEqual(Landscape.create(plots,edges),garden);
const expanded = Landscape.create([{...plots[0],height:800},plots[1]],edges);
assert(expanded.patches[0].bottom > garden.patches[0].bottom);
assert(expanded.bounds.height > garden.bounds.height);
const moved = Landscape.create([plots[0],{...plots[1],x:700,y:500,roots:[{x:870,y:820,radius:120}]}],edges,true);
assert(moved.hill.surface);
assert.equal(moved.terraces.length,2);
assert(moved.terraces[0].rootY<moved.terraces[1].rootY);
assert(moved.terraces[0].left>=moved.terraces[1].left);
assert(moved.terraces[0].right<=moved.terraces[1].right);
assert(moved.hill.bottom>Math.max(...moved.patches.map(patch=>patch.bottom)));
assert.equal(Landscape.create(plots,edges,true).terraces.length,1);
assert.equal(Landscape.create([],[],true).hill,null);
assert.notEqual(moved.paths[0].d,garden.paths[0].d);
assert.notEqual(moved.patches[1].surface,garden.patches[1].surface);
assert(moved.bounds.height>garden.bounds.height);
assert.equal(Landscape.create([plots[0]],edges).paths.length,0);
const joint = Landscape.create([{...plots[0],width:700,roots:[...plots[0].roots,{x:550,y:340,radius:120}]}],[],true);
assert.equal(joint.patches[0].roots.length,2);
for (const scene of [garden,moved,expanded,joint,Landscape.create([],[])]) {
  assert(Number.isFinite(scene.bounds.width) && scene.bounds.width>0);
  assert(!JSON.stringify(scene).includes('NaN'));
  for (const patch of scene.patches) {
    assert(patch.left>=scene.bounds.x);
    assert(patch.right<=scene.bounds.x+scene.bounds.width);
    assert(patch.bottom<=scene.bounds.y+scene.bounds.height);
  }
}
console.log('Landscape: deterministic, read-only root anchoring, growing home areas, linked paths, continuous hillside terraces, joint roots and empty state passed.');
