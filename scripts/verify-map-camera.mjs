import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const context={window:{}};
runInNewContext(await readFile(new URL('../relationship-diagram.js',import.meta.url),'utf8'),context);
const {minimumScale,constrain,space}=context.window.RelationshipDiagram;
for (const viewport of [{width:280,height:350},{width:768,height:500},{width:1280,height:700}]) {
  for (const bounds of [{x:0,y:0,width:0,height:0},{x:30,y:40,width:156,height:112},{x:-80,y:-45,width:1500,height:600},{x:150,y:200,width:400,height:8000}]) {
    const before=JSON.stringify(bounds),minimum=minimumScale(bounds,viewport);
    const fitted=constrain({scale:.000001,x:999999,y:-999999},bounds,viewport);
    assert.equal(fitted.scale,minimum);
    assert(bounds.width*fitted.scale<=viewport.width-39);
    assert(bounds.height*fitted.scale<=viewport.height-39);
    for (const scale of [minimum,minimum*1.7,1,2,100]) {
      for (const shift of [-999999,0,999999]) {
        const view=constrain({scale,x:shift,y:-shift},bounds,viewport);
        assert(view.scale>=minimum && view.scale<=2);
        for (const [axis,size,available] of [['x','width',viewport.width],['y','height',viewport.height]]) {
          const start=view[axis]+bounds[axis]*view.scale,extent=bounds[size]*view.scale;
          if (extent<=available-40) assert(Math.abs(start-(available-extent)/2)<.00001);
          else {assert(start<=20.00001);assert(start+extent>=available-20.00001);}
        }
        assert.equal(JSON.stringify(bounds),before);
      }
    }
  }
}
const layout=space({positions:new Map([['first',{x:0,y:24,generation:1,width:156,height:112}],['second',{x:184,y:184,generation:2,width:156,height:112}]]),generations:2});
assert.equal(layout.rowStep,196);
assert(layout.positions.get('second').x<184*1.65);
assert(layout.height<368);
console.log('Map camera: content-based zoom floors, fit, pan bounds, extreme dimensions, phones/desktop, nonmutation and tighter generation spacing passed.');
