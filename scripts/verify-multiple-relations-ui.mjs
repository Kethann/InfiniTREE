import assert from 'node:assert/strict';
import {relationshipFixture} from './relationship-fixture.mjs';

export async function verifyMultipleRelationsUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    const fixture=structuredClone(relationshipFixture);
    fixture.links.push({id:'cousin-marriage',type:'partner',from:'focus',to:'cousin',union:'married',description:'Wedding in 2024. <img src=x onerror="window.noteExecuted=true"> Source: family register.'});
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(fixture)})));location.reload()`);await pause(700);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await click('[data-action="relationship-map"]');await click('[data-map-action="focus"][data-value="focus"]');
    assert.equal(await evaluate(`document.querySelector('.map-person[data-value="cousin"]').classList.contains('map-multiple-roles')`),true);
    await click('[data-map-action="paths"][data-value="cousin"]');
    assert.equal(await evaluate(`document.querySelectorAll('.map-proof article').length`),3);
    assert.equal(await evaluate(`document.querySelector('.map-role-badges').textContent.includes('Spouse') && document.querySelector('.map-role-badges').textContent.includes('First cousin')`),true);
    assert.equal(await evaluate(`document.querySelector('.map-proof').textContent.includes('Shared ancestor:') && document.querySelector('.map-proof').textContent.includes('Reddy family') && document.querySelector('.map-proof').textContent.includes('Cousins’ family') && document.querySelector('.map-proof').textContent.includes('Wedding in 2024.') && !window.noteExecuted && !document.querySelector('.map-proof img')`),true);
    for (const width of [1440,390,320]) {
      await viewport(width,1050);
      assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('.map-proof').scrollWidth<=document.querySelector('.map-proof').clientWidth+1`),true,'Proof fits '+width);
      assert.equal(await evaluate(`(() => {const dialog=document.querySelector('#relationshipMapDialog'),close=dialog.querySelector('[data-close]').getBoundingClientRect(),bounds=dialog.getBoundingClientRect();return close.top>=bounds.top && close.bottom<=bounds.bottom;})()`),true,'Close stays available while reading paths');
      await capture('multiple-relations-'+width);
    }
    await click('[data-map-action="families"]');
    const bridge=await evaluate(`[...document.querySelectorAll('[data-map-action="bridge"]')].find(button=>button.textContent.includes('Recorded marriage')).dataset.value`);
    await evaluate(`document.querySelector('[data-map-action="bridge"][data-value='+CSS.escape(${JSON.stringify(bridge)})+']').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('.map-proof article').length`),3);
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    await click('#relationshipMapDialog [data-close]');
    await click('[data-action="open-tree"][data-value="family-a"]');await evaluate(`(()=>{const details=document.querySelector('[data-reader-person="focus"] .reader-evidence');if(details && !details.open)details.querySelector('summary').click();})()`);await click('[data-reader-action="profile"][data-value="focus"]');
    await click('[data-action="describe-link"][data-value="cousin-marriage"]');
    await evaluate(`document.querySelector('#editorForm [name="description"]').value='Cancelled note'`);await click('#editorDialog [data-close]');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    await click('.person-card[data-value="focus"]');await click('[data-action="describe-link"][data-value="cousin-marriage"]');
    await evaluate(`const form=document.querySelector('#editorForm');form.elements.description.value='Family account: details still being checked.';form.elements.union.value='partner';form.requestSubmit()`);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('infinitree-garden-v1')).links.find(link=>link.id==='cousin-marriage').description`),'Family account: details still being checked.');
    await evaluate(`location.reload()`);await pause(700);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('infinitree-garden-v1')).links.find(link=>link.id==='cousin-marriage').union`),'partner');
    await click('[data-action="relationship-map"]');await click('[data-map-action="focus"][data-value="focus"]');await click('[data-map-action="paths"][data-value="cousin"]');
    assert.equal(await evaluate(`document.querySelector('.map-role-badges').textContent.includes('Partner') && !document.querySelector('.map-role-badges').textContent.includes('Spouse') && document.querySelectorAll('.map-proof article').length===3`),true);
    await evaluate(`(() => {
      const state=JSON.parse(localStorage.getItem('infinitree-garden-v1'));
      state.trees.push({id:'other-roots',name:'Other ancestral family'});
      for (const id of ['grand3','grand4','father','other-parent']) state.people.push({id,name:id,treeId:'other-roots'});
      const add=(from,to)=>state.links.push({id:from+'-'+to,type:'parent',from,to,kind:'birth'});
      for (const ancestor of ['grand3','grand4']) for (const parent of ['father','other-parent']) add(ancestor,parent);
      add('father','focus');add('other-parent','cousin');
      for (let index=0;index<12;index++) {const id='additional-ancestor-'+index;state.people.push({id,name:'Additional ancestor '+index,treeId:'family-a'});add(id,'mother');add(id,'uncle');}
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state)));location.reload();
    })()`);await pause(700);
    await click('[data-action="relationship-map"]');await click('[data-map-action="focus"][data-value="focus"]');await click('[data-map-action="paths"][data-value="cousin"]');
    assert.equal(await evaluate(`document.querySelector('.map-branch-summary').textContent.startsWith('2 recorded parental branches')`),true);
    assert.equal(await evaluate(`document.querySelectorAll('.map-proof article').length`),12);
    await click('[data-map-action="more-paths"]');
    assert.equal(await evaluate(`document.querySelectorAll('.map-proof article').length`),17);
    assert.equal(await evaluate(`document.querySelector('.map-proof').textContent.includes('Other ancestral family')`),true);
    console.log('Multiple relationship UI: spouse + cousin, family/person bridges, two parental branches, 17 expandable paths, evidence, safe descriptions, cancellation, persistence, status correction, sticky close and three widths passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(700);
  }
}
