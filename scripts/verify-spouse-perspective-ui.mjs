import assert from 'node:assert/strict';
import {spouseFixture} from './spouse-fixture.mjs';

export async function verifySpousePerspectiveUI({evaluate,viewport,pause,capture}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const language=await evaluate(`RelationshipLanguage.current`);
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const labels=person=>evaluate(`document.querySelector('[data-reader-person="${person}"] .reader-roles').textContent`);
  const focus=person=>click('[data-reader-person="'+person+'"] .reader-name');
  const openAries=async()=>{await click('#gardenButton');await click('.family-entry[data-value="aries-family"]');};
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(spouseFixture)})));location.reload()`);await pause(1200);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);await openAries();await evaluate(`RelationshipLanguage.select('en')`);
      assert((await labels('wife')).includes('Wife'));
      assert((await labels('son')).includes('Son') && (await labels('daughter')).includes('Daughter'));
      await focus('wife');
      assert(await evaluate(`document.querySelector('.reader-heading h2').textContent==='Anu' && !document.querySelector('dialog[open]')`));
      assert((await labels('aries')).includes('Husband') && (await labels('father')).includes('Father-in-law') && (await labels('mother')).includes('Mother-in-law'));
      assert((await labels('son')).includes('Son') && (await labels('daughter')).includes('Daughter') && (await labels('uncle')).includes('Uncle') && (await labels('aunt')).includes('Aunt'));
      await evaluate(`RelationshipLanguage.select('te-Latn')`);
      for (const [person,term] of [['aries','Bhartha (Husband)'],['father','Mamayya (Father-in-law)'],['mother','Attayya (Mother-in-law)'],['son','Koduku (Son)'],['daughter','Kuthuru (Daughter)'],['uncle','Mamayya (Uncle)'],['aunt','Attayya (Aunt)']]) assert((await labels(person)).includes(term),person+' in Telugu');
      await focus('son');assert((await labels('aries')).includes('Nanna (Father)') && (await labels('wife')).includes('Amma (Mother)'));
      await focus('aries');assert((await labels('wife')).includes('Bharya (Wife)'));
      await click('[data-action="family-view"][data-value="tree"]');await click('.person-card[data-value="wife"]');
      assert(await evaluate(`document.querySelector('.kinship-focus').dataset.value==='wife' && document.querySelector('.person-card[data-value="aries"] .relationship-badge').textContent.includes('Bhartha') && document.querySelector('.person-card[data-value="father"] .relationship-badge').textContent.includes('Mamayya') && document.querySelector('.person-card[data-value="son"] .relationship-badge').textContent.includes('Koduku')`),'Diagram changes to wife’s viewpoint');
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Fits '+width);
      await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);await capture('spouse-perspective-'+width);
      await click('[data-action="relationship-map"]');
      await click('[data-map-action="focus"][data-value="aries"]');
      assert(await evaluate(`document.querySelector('.map-person[data-value="wife"] small').textContent.includes('Bharya')`));
      await click('[data-map-action="focus"][data-value="wife"]');
      assert(await evaluate(`document.querySelector('.map-person[data-value="aries"] small').textContent.includes('Bhartha') && document.querySelector('.map-person[data-value="father"] small').textContent.includes('Mamayya')`));
      await click('#relationshipMapDialog .close');
    }
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Viewpoint changes never rewrite family records');
    await openAries();await click('.reader-focus-actions [data-reader-action="profile"]');
    await click('#profileContent [data-action="relative"][data-value="child:aries"]');
    assert(await evaluate(`document.querySelector('[name="otherParent"]').value==='' && document.querySelector('#otherParentKindField').hidden`),'Other parent is never preselected');
    await evaluate(`(()=>{const form=document.querySelector('#editorForm');form.elements.name.value='New child';form.querySelector('[name="kinshipTerms"][value="feminine"]').checked=true;form.elements.otherParent.value='wife';form.elements.otherParent.dispatchEvent(new Event('change'));form.elements.otherParentKind.value='adoptive';})()`);
    assert(await evaluate(`!document.querySelector('#otherParentKindField').hidden`));
    await click('#editorSave');
    assert(await evaluate(`(()=>{const state=JSON.parse(localStorage.getItem('infinitree-garden-v1')),child=state.people.find(person=>person.name==='New child');return !!child && state.links.some(link=>link.from==='aries' && link.to===child.id && link.kind==='birth') && state.links.some(link=>link.from==='wife' && link.to===child.id && link.kind==='adoptive');})()`),'Explicitly chosen parents save separately with their relationship types');
    await click('#undoButton');assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    await openAries();await click('.reader-focus-actions [data-reader-action="profile"]');await click('#profileContent [data-action="relative"][data-value="partner:aries"]');
    assert(await evaluate(`document.querySelector('[name="union"]').value==='partner'`),'Marriage is not preselected');
    await evaluate(`(()=>{const form=document.querySelector('#editorForm');form.elements.name.value='New spouse';form.querySelector('[name="kinshipTerms"][value="feminine"]').checked=true;form.elements.union.value='married';})()`);await click('#editorSave');
    assert(await evaluate(`(()=>{const state=JSON.parse(localStorage.getItem('infinitree-garden-v1')),spouse=state.people.find(person=>person.name==='New spouse');return state.links.some(link=>link.from==='aries' && link.to===spouse.id && link.union==='married') && RelationshipLanguage.translate(GardenData.kinship(state,'aries'),state).get(spouse.id).some(record=>record.label==='Bharya (Wife)');})()`),'Marriage and selected terminology save correctly');
    await click('#undoButton');assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Spouse viewpoint UI: Aries/wife/child switching, reciprocal Telugu and English terms, cross-family reader/diagram/map, four widths, explicit marriage/co-parent forms and Undo passed.');
  } finally {
    await evaluate(`RelationshipLanguage.select(${JSON.stringify(language)});localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(1200);
  }
}
