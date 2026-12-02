import assert from 'node:assert/strict';
import {relationshipFixture} from './relationship-fixture.mjs';

export async function verifyReaderUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const language=await evaluate(`RelationshipLanguage.current`);
  const fixture=structuredClone(relationshipFixture);
  Object.assign(fixture.people.find(person=>person.id==='cousin'),{currentLocation:'Vijayawada, Andhra Pradesh',place:'Family village',story:'Family memory <img src=x onerror=alert(1)>'});
  fixture.links.push({id:'cousin-marriage',type:'partner',from:'focus',to:'cousin',union:'married',description:'Private source <img src=x onerror=alert(1)>'});
  fixture.trees.push({id:'empty-family',name:'Empty family',x:1500,y:40});
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const choose=async name=>{
    await evaluate(`(()=>{const input=document.querySelector('#searchInput');input.value=${JSON.stringify(name)};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click('#searchResults [data-action="jump-person"]');
  };
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(fixture)})));location.reload()`);await pause(700);
    await evaluate(`RelationshipLanguage.select('en')`);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('[data-action="open-tree"][data-value="family-a"]');
    assert(await evaluate(`!document.querySelector('#relationshipReader').hidden && document.querySelector('#garden').hidden && !document.querySelector('dialog[open]')`),'Opening a family immediately shows relationships without a dialog');
    assert.equal(await evaluate(`document.querySelector('.reader-heading h2').textContent`),'Lakshmi');
    await choose('Kethan');
    assert.equal(await evaluate(`document.querySelector('.reader-heading h2').textContent`),'Kethan');
    const summary=await evaluate(`document.querySelector('[data-reader-person="cousin"]').innerText`);
    assert(summary.includes('Spouse') && summary.includes('First cousin') && summary.includes('/'),'Actual relationships are visible together with a slash');
    assert(!summary.includes('Vijayawada') && !summary.includes('Family village') && !summary.includes('Family memory') && !summary.includes('Shared ancestors'),'Personal details and route explanations are collapsed initially');
    assert(await evaluate(`(()=>{const card=document.querySelector('[data-reader-person="cousin"]');return card.querySelector('.reader-avatar').textContent==='A' && card.querySelector('.reader-avatar').getAttribute('aria-hidden')==='true' && card.querySelector('.reader-person-name').textContent==='Anu' && card.querySelector('.reader-name').getAttribute('aria-label')==='View relationships for Anu';})()`),'Initials are decorative; the full name and action stay accessible');
    assert(await evaluate(`document.querySelector('[data-reader-person="unknown"] .reader-avatar').textContent==='?'`),'Unknown people are not given guessed identities');
    assert(await evaluate(`!document.querySelector('.reader-filter-options').open && !document.querySelector('[data-reader-person="cousin"] [data-reader-action="focus"]').textContent.includes('View their relatives')`),'No duplicate focus action or expanded filter wall');
    await click('[data-reader-person="cousin"] .reader-evidence summary');
    const cousin=await evaluate(`document.querySelector('[data-reader-person="cousin"]').innerText`);
    assert(cousin.includes('Vijayawada') && cousin.includes('Family village') && cousin.includes('Family memory'),'One inline opening shows saved locations and story');
    assert(cousin.includes('Meera') && cousin.includes('Suresh') && cousin.includes('Lakshmi') && cousin.includes('Raman'),'Parents and both shared grandparents visible');
    assert(cousin.includes('Cousins’ family'),'Other family named');
    assert.equal(await evaluate(`document.querySelectorAll('[data-reader-person="cousin"] .reader-evidence details').length`),0,'No nested openings for evidence');
    await click('[data-reader-person="cousin"] .reader-evidence summary');
    assert(await evaluate(`document.querySelector('[data-reader-person="sibling"] .reader-roles').innerText.includes('adoptive')`),'Typed parent links remain visible');
    assert(await evaluate(`document.querySelector('[data-reader-person="possible"] .reader-roles').innerText.includes('unconfirmed')`),'Uncertainty remains visible');
    assert(await evaluate(`document.querySelector('[data-reader-person="outsider"]').innerText.includes('Relationship not known')`),'Custom cousin nickname does not create kinship');
    for (const width of [1440,1024,768,600,390,320]) {
      await viewport(width,1000);
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.reader-person')].every(card=>card.scrollWidth<=card.clientWidth+1)`),'Reader fits '+width);
      assert(await evaluate(`[...document.querySelectorAll('.reader-name,.reader-evidence>summary')].every(control=>control.getBoundingClientRect().height>=44)`),'Name and Details have touch-sized targets');
      assert(await evaluate(`(()=>{const name=document.querySelector('.reader-person-name'),saved=name.textContent;name.textContent='VeryLongFamilyMemberName'.repeat(8);const card=name.closest('.reader-person'),bounds=card.getBoundingClientRect(),text=name.getBoundingClientRect();const fits=card.scrollWidth<=card.clientWidth+1 && text.right<=bounds.right && text.bottom<=bounds.bottom;name.textContent=saved;return fits;})()`),'Long names wrap inside the card at '+width);
      await evaluate(`document.querySelector('#relationshipReader').scrollIntoView({block:'start'})`);await capture('reader-'+width);
    }
    await click('.reader-filter-options>summary');
    await click('[data-reader-action="filter"][data-value="multiple"]');
    assert(await evaluate(`!!document.querySelector('[data-reader-person="cousin"]') && !document.querySelector('dialog[open]')`));
    await click('[data-reader-person="cousin"] .reader-evidence summary');
    assert(await evaluate(`document.querySelector('[data-reader-person="cousin"] .reader-evidence').open && !document.querySelector('dialog[open]')`));
    assert.equal(await evaluate(`document.querySelector('[data-reader-person="cousin"] img')`),null,'Notes escaped');
    await click('#relationshipReader [data-relationship-choice="te-Latn"]');
    assert(await evaluate(`document.querySelector('[data-reader-person="cousin"] .reader-evidence').open && document.querySelector('.reader-filter-options').open && document.querySelector('[data-reader-action="filter"][data-value="multiple"]').getAttribute('aria-pressed')==='true'`),'Switching relationship names preserves open details and the selected filter');
    await click('#relationshipReader [data-relationship-choice="en"]');
    await click('[data-reader-person="cousin"] [data-reader-action="focus"]');
    assert.equal(await evaluate(`document.querySelector('.reader-heading h2').textContent`),'Anu');
    assert(await evaluate(`!document.querySelector('.reader-evidence[open]') && !document.querySelector('.reader-filter-options').open`),'Choosing another person starts a clean view');
    assert(await evaluate(`!document.querySelector('dialog[open]') && document.querySelector('[data-reader-person="focus"]').textContent.includes('Spouse')`),'One-click recenter stays inline');
    await click('[data-action="family-view"][data-value="tree"]');
    assert(await evaluate(`!document.querySelector('#garden').hidden && document.querySelector('#relationshipReader').hidden`));
    await click('[data-action="family-view"][data-value="read"]');
    assert.equal(await evaluate(`document.querySelector('.reader-heading h2').textContent`),'Anu');
    await evaluate(`RelationshipLanguage.select('te-Latn')`);
    assert(await evaluate(`document.querySelector('[data-reader-person="focus"]').textContent.includes('Bandhuvu')`));
    await evaluate(`RelationshipLanguage.select('en')`);
    await choose('Neighbor');
    assert(await evaluate(`document.querySelector('[data-reader-person="focus"]').textContent.includes('No family relationship established')`));
    await click('[data-reader-person="focus"] .reader-evidence summary');
    await click('[data-reader-person="focus"] [data-reader-action="profile"]');
    assert(await evaluate(`document.querySelector('#profileDialog').open`),'Editing remains an explicit separate action');
    await click('#profileDialog [data-close]');
    await evaluate(`document.querySelector('[data-action="open-tree"][data-value=""]').click()`);
    await click('[data-action="open-tree"][data-value="empty-family"]');
    assert(await evaluate(`document.querySelector('#relationshipReader').textContent.includes('Add a person') && !document.querySelector('#relationshipReader .reader-person')`),'Empty family does not fall back to another family');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Reader does not change records');
    await evaluate(`(()=>{const state=GardenData.validate(GardenData.sample());state.people=Array.from({length:66},(_,index)=>({id:'large-'+index,name:'Person '+String(index).padStart(2,'0'),treeId:state.trees[0].id}));state.links=state.people.slice(1).map(person=>({id:'link-'+person.id,type:'parent',kind:'birth',from:'large-0',to:person.id}));localStorage.setItem('infinitree-garden-v1',JSON.stringify(state));location.reload();})()`);await pause(700);
    await click('[data-action="open-tree"]');
    const large=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    assert.equal(await evaluate(`document.querySelectorAll('#relationshipReader .reader-person').length`),60);
    await click('[data-reader-action="more"]');
    assert.equal(await evaluate(`document.querySelectorAll('#relationshipReader .reader-person').length`),65);
    assert(await evaluate(`document.activeElement.tagName==='H3' && !!document.activeElement.closest('.reader-person')`),'Show more retains a meaningful reading focus');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),large);
    console.log('Simplified reader: slash-separated actual relationships, locations/stories hidden until opened, one-level details, complete ancestry, adoption/uncertainty, safe notes, name-to-focus, optional filters, explicit editing, empty families and six widths passed.');
  } finally {
    await evaluate(`RelationshipLanguage.select(${JSON.stringify(language)});localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(700);
  }
}
