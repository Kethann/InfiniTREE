import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

const context = {window:{},crypto:webcrypto};
for (const file of ['event-schema.js','model.js']) runInNewContext(await readFile(new URL('../'+file,import.meta.url),'utf8'),context);
const data = context.window.GardenData;
const hillsideState = data.validate({version:1,trees:[{id:'older',name:'Older'},{id:'newer',name:'Newer'},{id:'unknown',name:'Unknown'}],people:[{id:'old-root',treeId:'older',name:'Old root',birthYear:'1890'},{id:'new-root',treeId:'newer',name:'New root',birthYear:'1950'},{id:'unknown-root',treeId:'unknown',name:'Unknown root'}],links:[]});
const hillsideBefore = JSON.stringify(hillsideState);
const crowded = data.validate({version:1,trees:Array.from({length:25},(_,index)=>({id:'tree-'+index,name:'Family '+index})),people:Array.from({length:25},(_,index)=>({id:'person-'+index,name:'Root '+index,treeId:'tree-'+index,birthYear:'1900'})),links:[]});
const crowdedSizes = new Map(crowded.trees.map((tree,index)=>[tree.id,{width:index%4===0 ? 470 : 220,height:index%3===0 ? 500 : 310}]));
const crowdedHill = data.hillsideOrchardLayout(crowded,crowdedSizes);
assert.equal(crowdedHill.positions.size,25);
assert(crowdedHill.width<=1240,'Wide generations wrap down the hillside');
assert(crowdedHill.bands.length>1);
assert.equal(new Set(crowdedHill.bands.map(band=>band.id)).size,crowdedHill.bands.length);
const points=[...crowdedHill.positions.values()];
points.forEach((point,index)=>points.slice(index+1).forEach(other=>assert(point.x+point.width<=other.x || other.x+other.width<=point.x || point.y+point.height<=other.y || other.y+other.height<=point.y)));
const hillsideSizes = new Map(hillsideState.trees.map(tree=>[tree.id,{width:220,height:310}]));
const hillside = data.hillsideOrchardLayout(hillsideState,hillsideSizes);
assert.equal(hillside.positions.size,3);
assert(hillside.positions.get('older').y < hillside.positions.get('newer').y);
assert.equal(hillside.bands.at(-1).undated,true);
assert.equal(JSON.stringify(hillsideState),hillsideBefore);
hillsideState.jointFamilies = [{id:'joint',name:'Attached roots',treeIds:['older','newer']}];
const jointSizes = new Map([['older',{width:470,height:390}],['unknown',{width:220,height:310}]]);
const jointHillside = data.hillsideOrchardLayout(hillsideState,jointSizes);
assert.equal(jointHillside.positions.size,2);
assert.equal(jointHillside.bands[0].entries[0].treeIds.length,2);
assert.equal(jointHillside.bands[0].value,1890);
const filteredHillside = data.hillsideOrchardLayout(hillsideState,jointSizes,'decade','newer');
assert.equal(filteredHillside.positions.size,1);
assert.equal(filteredHillside.bands[0].entries[0].treeIds.length,2);
const compactSample = data.validate(data.sample());
const compact = data.compactLayout(compactSample,compactSample.trees[0].id);
const spacious = data.layout(compactSample,compactSample.trees[0].id);
assert(compact.height < spacious.height * .7);
for (const [personId,point] of compact.positions) {
  assert.equal(point.generation,spacious.positions.get(personId).generation);
  for (const [otherId,other] of compact.positions) if (personId !== otherId) assert(point.x+point.width <= other.x || other.x+other.width <= point.x || point.y+point.height <= other.y || other.y+other.height <= point.y);
}
console.log('Family hillside: whole-tree slopes, undated roots, joint placement, filtering, read-only layout and compact non-overlapping generations passed.');
assert.equal(data.timelineYear('1943').year,1943);
assert.equal(data.timelineYear('about 1943').approximate,true);
assert.equal(data.timelineYear('c. 1943').approximate,true);
for (const value of ['', '1940–1950','1940-1950','1940s','unknown','43','0000','born 1943','1943?']) assert.equal(data.timelineYear(value),null,value);
const state = data.validate({version:1,trees:[{id:'a',name:'A'},{id:'b',name:'B'}],people:[
  {id:'root',treeId:'a',name:'Earlier root',birthYear:'1889'},
  {id:'parent',treeId:'a',name:'Parent',birthYear:'about 1943'},
  {id:'same-decade',treeId:'b',name:'Same terrace',birthYear:'1948'},
  {id:'child',treeId:'b',name:'Child',birthYear:'1981'},
  {id:'unknown',treeId:'b',name:'Unknown date',birthYear:''},
  {id:'range',treeId:'a',name:'Uncertain range',birthYear:'1900-1910'}
],links:[{id:'root-parent',type:'parent',from:'root',to:'parent'},{id:'parent-child',type:'parent',from:'parent',to:'child'}]});
const before = JSON.stringify(state);
const decades = data.hillsideTimeline(state);
assert.deepEqual(Array.from(decades.bands,band=>band.id),['1880','1940','1980','unknown']);
assert.equal(decades.bands[1].entries.length,2);
assert.equal(decades.bands[1].gap,50);
assert.equal(decades.bands.at(-1).undated,true);
assert.equal(decades.bands.at(-1).entries.length,2);
assert.equal(data.hillsideTimeline(state,'a').count,3);
const generations = data.hillsideTimeline(state,null,'generation');
assert.equal(generations.bands.find(band=>band.entries.some(entry=>entry.personId==='child')).id,'3');
assert.equal(data.hillsideTimeline(state,'b','generation').bands.find(band=>band.entries.some(entry=>entry.personId==='child')).id,'3');
assert.equal(JSON.stringify(state),before,'Exploring the hillside must not rewrite dates or relationships');
const extended = data.copy(state);
extended.people.push({id:'new-generation',treeId:'b',name:'Next generation',birthYear:'2027'});
extended.links.push({id:'new-child',type:'parent',from:'child',to:'new-generation'});
assert.equal(data.hillsideTimeline(extended,null,'generation').bands.at(-1).id,'4');
assert.equal(data.hillsideTimeline(extended).bands.at(-2).id,'2020');
extended.people.push({id:'earlier',treeId:'a',name:'Earlier story',birthYear:'1750'});
assert.equal(data.hillsideTimeline(extended).bands[0].id,'1750');
extended.people.find(person=>person.id==='child').birthYear='1930';
assert(data.hillsideTimeline(extended).conflicts.includes('parent-child'));
assert.equal(data.hillsideTimeline({...state,people:[],links:[]}).bands.length,0);
const longFamily = data.validate({version:1,trees:[{id:'a',name:'Long family'}],people:Array.from({length:80},(_,index)=>({id:'person-'+index,treeId:'a',name:'Generation '+index})),links:Array.from({length:79},(_,index)=>({id:'link-'+index,type:'parent',from:'person-'+index,to:'person-'+(index+1)}))});
assert.equal(data.hillsideTimeline(longFamily,null,'generation').bands.length,80,'No fixed last generation');
console.log('Hillside model: exact/approximate/unknown dates, decade ordering/gaps, shared terraces, cross-tree generations, family filters, growth in both directions, date conflicts and 80-generation expansion passed.');
