import assert from 'node:assert/strict';
import {relationshipFixture} from './relationship-fixture.mjs';

export async function verifyMapNavigationUI({evaluate,viewport,pause,capture,send}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const level = () => evaluate(`document.querySelector('#garden').dataset.mapLevel`);
  const geometry = () => evaluate(`(()=>{const bounds=document.querySelector('#gardenViewport').getBoundingClientRect();return {x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height,scroll:scrollY};})()`);
  const camera = () => evaluate(`document.querySelector('#treeCanvas').style.transform`);
  const treeSelector = '.orchard-tree[data-value="family-a"]';
  const settle = () => pause(550);
  const treePoint = () => evaluate(`(()=>{const bounds=document.querySelector('${treeSelector}').getBoundingClientRect();return {x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2};})()`);
  const wheel = async (deltaY, point) => evaluate(`document.querySelector('#gardenViewport').dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:${deltaY},clientX:${point.x},clientY:${point.y}}))`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(relationshipFixture)})));location.reload()`);
    await pause(1200);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000); await pause(250); await click('#resetView');
      await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);
      const initial = await geometry(), initialCamera = await camera();
      await click(treeSelector);
      assert.equal(await level(),'people');
      assert(await evaluate(`(()=>{const snapshot=document.querySelector('.map-transition-snapshot');return !snapshot || (snapshot.inert && [...snapshot.querySelectorAll('[id]')].every(element=>document.querySelectorAll('[id="'+element.id+'"]').length===1) && [...snapshot.querySelectorAll('*')].every(element=>[...element.attributes].every(attribute=>[...attribute.value.matchAll(/url\\(#([^)]*)\\)/g)].every(match=>!!document.getElementById(match[1])))));})()`),'Transition keeps unique SVG identifiers and working gradients');
      assert.deepEqual(await geometry(),initial,'Map does not move when entering at '+width);
      await settle();
      assert(await evaluate(`document.querySelector('#relationshipTools').hidden && document.querySelector('#relationshipReader').hidden && document.querySelector('#relationshipDetails').hidden`));
      assert(await evaluate(`document.querySelectorAll('#treeCanvas .person-card').length>=11`));
      assert(await evaluate(`!document.querySelector('#zoomOut').disabled`),'Zoom out remains available at family fit');
      await click('.person-card[data-value="focus"]');
      assert.deepEqual(await geometry(),initial,'Changing viewpoint does not shift the map');
      assert(await evaluate(`document.querySelector('.person-card[data-value="mother"] .relationship-badge').textContent.length>0`));
      await capture('continuous-map-'+width);
      await click('#zoomOut'); await settle();
      assert.equal(await level(),'trees');
      assert.deepEqual(await geometry(),initial,'Map does not move when returning at '+width);
      assert.equal(await camera(),initialCamera,'Restores the orchard camera');
      assert(await evaluate(`document.activeElement.matches('${treeSelector}')`),'Keyboard focus returns to the tree');
      assert(await evaluate(`document.querySelectorAll('.map-transition-snapshot').length===0`));
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
    }
    await viewport(768,1000); await pause(250); await click('#resetView');
    await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);
    for (let attempt=0;attempt<12 && await level()==='trees';attempt++) {
      await wheel(-150,await treePoint()); await pause(50);
    }
    assert.equal(await level(),'people','Wheel zoom enters the targeted tree');
    const viewportPoint = await evaluate(`(()=>{const bounds=document.querySelector('#gardenViewport').getBoundingClientRect();return {x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2};})()`);
    for (let attempt=0;attempt<8;attempt++) await wheel(-150,viewportPoint);
    await settle();
    await wheel(200,viewportPoint); await settle();
    assert.equal(await level(),'trees','Wheel zoom out returns to trees');
    await click('#resetView');
    const fitted = await camera();
    await wheel(200,viewportPoint);
    assert.equal(await camera(),fitted,'Overview cannot zoom out into blank space');
    await click(treeSelector); await settle();
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:viewportPoint.x-60,y:viewportPoint.y,id:0},{x:viewportPoint.x+60,y:viewportPoint.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:viewportPoint.x-15,y:viewportPoint.y,id:0},{x:viewportPoint.x+15,y:viewportPoint.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await settle();
    assert.equal(await level(),'trees','Pinch inward returns to trees');
    await click('#resetView');
    const pinchPoint = await treePoint();
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pinchPoint.x-25,y:pinchPoint.y,id:0},{x:pinchPoint.x+25,y:pinchPoint.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:pinchPoint.x-110,y:pinchPoint.y,id:0},{x:pinchPoint.x+110,y:pinchPoint.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await settle();
    assert.equal(await level(),'people','Pinch outward enters the targeted tree');
    await click('#resetView');
    assert.equal(await level(),'people','Fit does not leave the family');
    await click('#overviewButton'); await settle();
    await click(treeSelector); await click('#overviewButton'); await settle();
    assert.equal(await level(),'trees','Back works even during the entry animation');
    assert(await evaluate(`document.querySelectorAll('.map-transition-snapshot').length===0`));
    await click('[data-garden-view="timeline"]'); await click('#resetView');
    await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);
    const hillside = await geometry(), hillsideCamera = await camera();
    await click(treeSelector); await settle();
    assert.deepEqual(await geometry(),hillside,'Hillside stays in the same viewport');
    await click('#overviewButton'); await settle();
    assert.deepEqual(await geometry(),hillside);
    assert.equal(await camera(),hillsideCamera);
    assert(await evaluate(`document.querySelector('#garden').classList.contains('is-hillside')`));
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await click(treeSelector);
    assert.equal(await level(),'people');
    assert(await evaluate(`document.querySelectorAll('.map-transition-snapshot').length===0`),'Reduced motion skips the transition');
    await settle(); await click('#overviewButton');
    assert.equal(await level(),'trees');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Navigation never changes family records');
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate({version:1,trees:[{id:'empty',name:'New family'}],people:[],links:[]})));location.reload()`);
    await pause(1200);
    await click('.orchard-tree[data-value="empty"]');
    assert.equal(await level(),'people','An empty family still opens in the map');
    await click('#overviewButton');
    assert.equal(await level(),'trees','An empty family can return immediately');
    console.log('Continuous map: four widths, fixed viewport, click/wheel/pinch in and out, rapid back, fit, person viewpoint, camera/focus restoration, hillside, reduced motion and unchanged records passed.');
  } finally {
    await send('Emulation.setEmulatedMedia',{features:[]});
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);
    await pause(1200);
  }
}
