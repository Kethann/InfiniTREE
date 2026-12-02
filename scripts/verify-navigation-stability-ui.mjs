import assert from 'node:assert/strict';
import {spouseFixture} from './spouse-fixture.mjs';

export async function verifyNavigationStabilityUI({evaluate,viewport,pause,capture,send}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const scale=()=>evaluate(`new DOMMatrix(getComputedStyle(document.querySelector('#treeCanvas')).transform).a`);
  const level=()=>evaluate(`document.querySelector('#garden').dataset.mapLevel`);
  const settle=()=>pause(450);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(spouseFixture)})));location.reload()`);await pause(1200);
    const saved=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);await click('#gardenButton');await click('.orchard-tree[data-value="aries-family"]');await settle();
      for (let attempt=0;attempt<20 && await scale()<1;attempt++) await click('#zoomIn');
      const before=await scale();
      await click('.person-card[data-value="wife"]');
      assert.equal(await scale(),before,'Person selection preserves zoom at '+width);
      assert(await evaluate(`document.querySelector('#treeCanvas .kinship-focus').dataset.value==='wife' && !document.querySelector('dialog[open]')`),JSON.stringify(await evaluate(`({focus:document.querySelector('#treeCanvas .kinship-focus')?.dataset.value,busy:document.querySelector('#garden').getAttribute('aria-busy'),dialog:document.querySelector('dialog[open]')?.id})`)));
      await evaluate(`window.stablePerson=document.querySelector('.kinship-focus')`);await click('.kinship-focus');
      assert(await evaluate(`stablePerson.isConnected`),'Repeated selection does not rebuild the map');
      await click('[data-section="garden"]');await click('[data-garden-view="garden"]');
      assert(await evaluate(`stablePerson.isConnected`),'Active navigation does not reset the map');
      await click('[data-section="updates"]');await click('[data-section="garden"]');
      assert.equal(await scale(),before,'Returning from another section preserves zoom');
      assert.equal(await level(),'people','Returning keeps the selected family map');
      await viewport(width+30,800);await pause(180);
      assert.equal(await scale(),before,'Width changes do not fit/zoom out');
      await viewport(width,1000);await pause(180);
      assert.equal(await scale(),before,'Rotation back preserves zoom');
      await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);
      const point=await evaluate(`(()=>{const bounds=document.querySelector('#gardenViewport').getBoundingClientRect();return {x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};})()`);
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x-35,y:point.y-20,button:'left',buttons:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x-35,y:point.y-20,button:'left',clickCount:1});
      await evaluate(`document.querySelector('.person-card[data-value="aries"]').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}))`);
      assert(await evaluate(`document.querySelector('.kinship-focus').dataset.value==='wife'`),'A drag cannot produce a delayed person click');
      await pause(450);
      await evaluate(`(()=>{const viewport=document.querySelector('#gardenViewport'),bounds=viewport.getBoundingClientRect();for(let index=0;index<20;index++)viewport.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:200,clientX:bounds.x+bounds.width/2,clientY:bounds.y+bounds.height/2}));})()`);
      assert.equal(await level(),'people','One continuous zoom-out gesture stops at the family fit');
      await capture('navigation-stability-'+width);
      await pause(220);
      await evaluate(`(()=>{const viewport=document.querySelector('#gardenViewport'),bounds=viewport.getBoundingClientRect();viewport.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:200,clientX:bounds.x+bounds.width/2,clientY:bounds.y+bounds.height/2}));})()`);await settle();
      assert.equal(await level(),'trees','A fresh outward gesture at fit intentionally returns to trees');
    }
    await viewport(768,1000);await click('.orchard-tree[data-value="aries-family"]');await settle();
    for (let attempt=0;attempt<20 && await scale()<1;attempt++) await click('#zoomIn');
    await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);
    const point=await evaluate(`(()=>{const bounds=document.querySelector('#gardenViewport').getBoundingClientRect();return {x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};})()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x-100,y:point.y,id:0},{x:point.x+100,y:point.y,id:1}]});
    for (const distance of [40,10,2]) await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x-distance,y:point.y,id:0},{x:point.x+distance,y:point.y,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();
    assert.equal(await level(),'people','A continuous pinch from a zoomed-in view stops at fit');
    const keyboardScale=await scale();
    await evaluate(`document.querySelector('#garden').dispatchEvent(new KeyboardEvent('keydown',{key:'=',ctrlKey:true,bubbles:true,cancelable:true}))`);
    assert.equal(await scale(),keyboardScale,'Browser zoom shortcuts do not also change map zoom');
    await evaluate(`(()=>{const garden=document.querySelector('#garden');for(let index=0;index<10;index++)garden.dispatchEvent(new KeyboardEvent('keydown',{key:'-',repeat:true,bubbles:true,cancelable:true}));})()`);
    assert.equal(await level(),'people','Holding the minus key cannot accidentally leave the family');
    await click('[data-action="relationship-map"]');
    for(let index=0;index<5;index++) await click('[data-map-action="zoom-in"]');
    const mapScale=await evaluate(`document.querySelector('.map-zoom-level').textContent`);
    await click('.map-person[data-value="wife"]');
    assert.equal(await evaluate(`document.querySelector('.map-zoom-level').textContent`),mapScale,'Relationship-map selection preserves manual zoom');
    await viewport(740,900);await pause(180);
    assert.equal(await evaluate(`document.querySelector('.map-zoom-level').textContent`),mapScale,'Relationship-map resize preserves manual zoom');
    await click('#relationshipMapDialog .close');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),saved,'Navigation never changes records');
    console.log('Navigation stability: retained person/resize/section camera, active-tab no-op, drag click suppression, wheel/pinch floor guards, intentional tree return and four widths passed.');
  } finally {
    await evaluate(`delete window.stablePerson;localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(1200);
  }
}
