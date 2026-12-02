import assert from 'node:assert/strict';
import {relationshipFixture} from './relationship-fixture.mjs';

export async function verifyPerspectiveUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const preference=await evaluate(`localStorage.getItem('infinitree-relationship-language')`);
  const fixture=structuredClone(relationshipFixture);
  Object.assign(fixture.people.find(person=>person.id==='focus'),{kinshipTerms:'masculine',birthYear:'1990'});
  Object.assign(fixture.people.find(person=>person.id==='sibling'),{kinshipTerms:'masculine',birthYear:'1995'});
  Object.assign(fixture.people.find(person=>person.id==='mother'),{kinshipTerms:'feminine',birthYear:'1960'});
  fixture.people.push({id:'father',name:'Father record',treeId:'family-a',kinshipTerms:'masculine',birthYear:'1958'});
  fixture.links.push({id:'father-focus',from:'father',to:'focus',type:'parent',kind:'birth'});
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const checkLabels=async root=>{
    const result=await evaluate(`(()=>{
      const root=document.querySelector(${JSON.stringify(root)});
      const labels=[...root.querySelectorAll('.diagram-edge-label rect')].map(element=>element.getBoundingClientRect());
      const cards=[...root.querySelectorAll('.person-card,.map-person')].map(element=>element.getBoundingClientRect());
      const intersects=(first,second)=>first.left<second.right-1 && first.right>second.left+1 && first.top<second.bottom-1 && first.bottom>second.top+1;
      return {count:labels.length,overlap:labels.some((label,index)=>[...cards,...labels.slice(index+1)].some(other=>intersects(label,other)))};
    })()`);
    assert(result.count>0,'Visible names on connection lines');
    assert.equal(result.overlap,false,'Connection labels avoid people and other labels');
  };
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(fixture)})));location.reload()`);await pause(700);
    await evaluate(`RelationshipLanguage.select('en')`);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('[data-action="open-tree"][data-value="family-a"]');
    await click('[data-reader-person="focus"] .reader-name');
    assert(await evaluate(`document.querySelector('[data-reader-person="father"] .reader-roles').textContent.includes('Father') && document.querySelector('[data-reader-person="sibling"] .reader-roles').textContent.includes('Brother')`));
    await click('#relationshipReader [data-relationship-choice="te-Latn"]');
    assert(await evaluate(`document.querySelector('[data-reader-person="father"] .reader-roles').textContent.includes('Nanna (Father)') && document.querySelector('[data-reader-person="mother"] .reader-roles').textContent.includes('Amma (Mother)') && document.querySelector('[data-reader-person="sibling"] .reader-roles').textContent.includes('Thammudu (Brother)')`));
    assert(await evaluate(`!document.querySelector('dialog[open]') && document.activeElement.dataset.relationshipChoice==='te-Latn'`));
    await click('[data-action="family-view"][data-value="tree"]');
    assert(await evaluate(`!document.querySelector('.kinship-focus .relationship-badge') && document.querySelector('.kinship-focus').getAttribute('aria-pressed')==='true'`),'Selected person has no focus label but retains accessible selection');
    await click('[data-action="family-view"][data-value="list"]');
    assert(await evaluate(`!document.querySelector('[data-person-id="focus"] .directory-role') && document.querySelector('[data-person-id="father"] .directory-role').textContent.includes('Nanna')`),'People list omits the focus label and keeps actual relationships');
    await click('[data-action="family-view"][data-value="tree"]');
    assert(await evaluate(`document.querySelector('#treeCanvas .diagram-edge-label').textContent.length>0 && document.querySelector('#treeCanvas').textContent.includes('Nanna (Father)')`));
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);await checkLabels('#treeCanvas');
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
    }
    await viewport(1440,1000);
    await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);await capture('perspective-telugu');
    await click('.person-card[data-value="mother"]');
    assert(await evaluate(`document.querySelector('.kinship-focus').dataset.value==='mother' && document.querySelector('.person-card[data-value="focus"] .relationship-badge').textContent.includes('Koduku (Son)') && !document.querySelector('dialog[open]')`),'A click reverses viewpoint without opening a profile');
    await click('#mapReadingControls [data-relationship-choice="en"]');
    assert(await evaluate(`document.querySelector('.person-card[data-value="focus"] .relationship-badge').textContent.includes('Son') && !document.querySelector('.person-card[data-value="focus"] .relationship-badge').textContent.includes('Koduku')`));
    await click('[data-action="relationship-map"]');
    await click('[data-map-action="focus"][data-value="focus"]');
    await checkLabels('#localRelationshipMap');
    await click('#localRelationshipMap [data-relationship-choice="te-Latn"]');
    await checkLabels('#localRelationshipMap');
    await click('[data-map-action="focus"][data-value="mother"]');
    assert(await evaluate(`!document.querySelector('.map-focus small') && document.querySelector('.map-focus').getAttribute('aria-pressed')==='true'`),'Map selection has no focus label');
    assert(await evaluate(`document.querySelector('.map-person[data-value="focus"] small').textContent.includes('Koduku (Son)')`));
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Perspective UI: name-to-focus, father/brother/son, Telugu in Latin letters, live line labels, four widths, no label collisions and unchanged records passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};localStorage.${preference===null ? "removeItem('infinitree-relationship-language')" : "setItem('infinitree-relationship-language',"+JSON.stringify(preference)+")"};location.reload()`);await pause(700);
  }
}
