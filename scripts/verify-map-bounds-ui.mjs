import assert from 'node:assert/strict';
import {relationshipFixture} from './relationship-fixture.mjs';

export async function verifyMapBoundsUI({evaluate,viewport,pause,capture,send}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const transform=()=>evaluate(`document.querySelector('#treeCanvas').style.transform`);
  const wheelOut=selector=>evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)}),bounds=element.getBoundingClientRect();for(let index=0;index<30;index++)element.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:200,clientX:bounds.left+50,clientY:bounds.top+50}));})()`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(relationshipFixture)})));location.reload()`);await pause(700);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('[data-action="open-tree"][data-value="family-a"]');
    await click('[data-action="family-view"][data-value="tree"]');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);await pause(250);await click('#resetView');
      const fitted=await transform();
      assert(await evaluate(`document.querySelector('#zoomOut').disabled`));
      await wheelOut('#gardenViewport');
      assert.equal(await transform(),fitted,'Wheel stops at content bounds at '+width);
      await evaluate(`(()=>{const garden=document.querySelector('#garden');for(const key of ['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','-'])for(let index=0;index<20;index++)garden.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));})()`);
      assert.equal(await transform(),fitted,'Cannot pan away from a fully fitted family');
      assert(await evaluate(`(()=>{const viewport=document.querySelector('#gardenViewport').getBoundingClientRect();return [...document.querySelectorAll('.person-card,.diagram-edge-label rect')].every(element=>{const rect=element.getBoundingClientRect();return rect.left>=viewport.left-1 && rect.right<=viewport.right+1 && rect.top>=viewport.top-1 && rect.bottom<=viewport.bottom+1;});})()`),'Whole family and labels fit at '+width);
      await click('#zoomIn');await click('#zoomIn');
      assert.notEqual(await transform(),fitted,'Zoom in still works');
      await wheelOut('#gardenViewport');assert.equal(await transform(),fitted);
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
      await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);await capture('bounded-map-'+width);
    }
    await viewport(768,1000);await pause(250);await click('#resetView');
    const fitted=await transform();
    const point=await evaluate(`(()=>{const bounds=document.querySelector('#gardenViewport').getBoundingClientRect();return {x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2};})()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x-80,y:point.y,id:0},{x:point.x+80,y:point.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x-20,y:point.y,id:0},{x:point.x+20,y:point.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal(await transform(),fitted,'Pinch cannot zoom below content-fit limit');
    await click('#overviewButton');await click('#resetView');const overview=await transform();await wheelOut('#gardenViewport');assert.equal(await transform(),overview);
    await click('[data-garden-view="timeline"]');await click('#resetView');const hillside=await transform();await wheelOut('#gardenViewport');assert.equal(await transform(),hillside);
    await click('[data-garden-view="garden"]');await click('[data-action="relationship-map"]');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);await pause(250);await click('[data-map-action="fit"]');
      assert(await evaluate(`(()=>{const viewport=document.querySelector('.map-viewport');return document.querySelector('[data-map-action="zoom-out"]').disabled && viewport.scrollWidth<=viewport.clientWidth+1 && viewport.scrollHeight<=viewport.clientHeight+1;})()`),'No unscaled blank scroll area in relationship map at '+width);
      const initial=await evaluate(`document.querySelector('.map-world').style.transform`);
      await click('[data-map-action="zoom-in"]');await click('[data-map-action="zoom-in"]');await wheelOut('.map-viewport');
      assert.equal(await evaluate(`document.querySelector('.map-world').style.transform`),initial);
      assert(await evaluate(`(()=>{const viewport=document.querySelector('.map-viewport');viewport.scrollLeft=100000;viewport.scrollTop=100000;return viewport.scrollLeft===0 && viewport.scrollTop===0;})()`));
      await capture('bounded-relationship-map-'+width);
    }
    await click('[data-map-action="center"]');
    assert(await evaluate(`!document.querySelector('[data-map-action="zoom-out"]').disabled`),'Center person returns to readable scale');
    await click('[data-map-action="fit"]');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Map bounds UI: tighter family view, all labels visible, fit limits, wheel/buttons/keyboard/pinch, garden/hillside, no blank scroll area, four widths and unchanged records passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(700);
  }
}
