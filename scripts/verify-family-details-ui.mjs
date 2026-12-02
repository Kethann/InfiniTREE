import assert from 'node:assert/strict';
import {relationshipFixture} from './relationship-fixture.mjs';

export async function verifyFamilyDetailsUI({evaluate,viewport,pause,capture}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const language = await evaluate(`RelationshipLanguage.current`);
  const fixture = structuredClone(relationshipFixture);
  Object.assign(fixture.people.find(person=>person.id==='cousin'),{currentLocation:'Private location',story:'A family memory <img src=x>',kinshipTerms:'feminine'});
  fixture.people.find(person=>person.id==='mother').kinshipTerms='feminine';
  fixture.people.find(person=>person.id==='grandma').kinshipTerms='feminine';
  fixture.links.push({id:'second-relationship',type:'partner',from:'focus',to:'cousin',union:'married',description:'Family record <img src=x>'});
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(fixture)})));location.reload()`); await pause(1200);
    await evaluate(`RelationshipLanguage.select('en')`);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('.family-entry');
    assert(await evaluate(`document.querySelector('.family-member-heading').textContent.includes('Lakshmi')`),'Sidebar matches the initial reader viewpoint');
    await click('#familyPanel [data-value="focus"]');
    assert(await evaluate(`document.querySelector('.family-member-heading').textContent.includes('Kethan') && document.querySelector('#familyPanel [data-value="mother"] small').textContent.startsWith('Mother / ')`),'Sidebar explains relationships to the named person');
    assert.equal(await evaluate(`document.querySelectorAll('#familyPanel .connection-entry[data-action="open-tree"][data-value="family-b"]').length`),1,'Connected family is grouped once');
    assert.equal(await evaluate(`document.querySelectorAll('#familyPanel .connection-entry[data-value="family-b"] small').length`),2,'Both cross-family connections remain visible');
    assert(await evaluate(`!document.querySelector('[data-reader-person="cousin"]').innerText.includes('Private location')`),'Personal details stay collapsed');
    await click('[data-reader-person="cousin"] .reader-evidence summary');
    assert(await evaluate(`(()=>{const card=document.querySelector('[data-reader-person="cousin"]');return [...card.querySelectorAll('.reader-detail-section>h4')].map(heading=>heading.textContent).join('|')==='How they’re connected|About Anu|Relationship notes' && card.innerText.includes('Story & memories') && card.innerText.includes('Private location') && card.innerText.includes('A family memory <img src=x>') && !card.querySelector('img') && !card.querySelector('.reader-evidence details');})()`),'One expansion groups connections, personal information and safe notes');
    assert(await evaluate(`(()=>{const routes=[...document.querySelectorAll('[data-reader-person="cousin"] .reader-route')];return routes.length>2 && routes.some(route=>{const row=route.firstElementChild;return row.querySelector('span').textContent==='Kethan' && row.querySelector('small').textContent==='Child of' && row.querySelector('span:last-child').textContent==='Meera';});})()`),'Routes explicitly name both people and their relationship direction');
    assert.equal(await evaluate(`document.querySelectorAll('[data-reader-person="cousin"] .reader-explanation>h5').length`),2,'Multiple ancestor routes are grouped under two actual roles');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000); await pause(100);
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.reader-detail-section,.reader-route,.family-member-heading')].every(node=>node.scrollWidth<=node.clientWidth+1)`),'Details fit '+width);
      await evaluate(`document.querySelector('[data-reader-person="cousin"]').scrollIntoView({block:'start'})`);
      await capture('family-details-'+width);
    }
    await click('#relationshipReader [data-relationship-choice="te-Latn"]');
    assert(await evaluate(`document.querySelector('.reader-evidence[open]') && document.querySelector('#familyPanel [data-value="mother"] small').textContent.includes('Amma') && [...document.querySelectorAll('[data-reader-person="cousin"] .reader-route small')].some(node=>node.textContent.includes('Amma'))`),'Telugu relationship words update both details and sidebar');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Reading does not change saved family records');
    console.log('Family details: explicit connection direction, grouped multiple routes/families, one-level personal details, safe notes, viewpoint updates, Telugu names and four widths passed.');
  } finally {
    await evaluate(`RelationshipLanguage.select(${JSON.stringify(language)});localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`); await pause(1200);
  }
}
