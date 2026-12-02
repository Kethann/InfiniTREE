import assert from 'node:assert/strict';
import {spouseFixture} from './spouse-fixture.mjs';

export async function verifyInteractionUI({evaluate,viewport,pause,capture,send}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const language = await evaluate(`RelationshipLanguage.current`);
  const click = async (selector,touch=false) => {
    const point = await evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw new Error('Missing '+${JSON.stringify(selector)});element.scrollIntoView({block:'center'});const bounds=element.getBoundingClientRect();const clientX=bounds.x+bounds.width/2,clientY=bounds.y+bounds.height/2;if(!element.contains(document.elementFromPoint(clientX,clientY)))throw new Error('Covered '+${JSON.stringify(selector)});return {x:clientX,y:clientY};})()`);
    if (touch) {
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:0}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    } else {
      await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
    }
    await pause(450);
  };
  const labels = person => evaluate(`document.querySelector('.person-card[data-value="${person}"] .relationship-badge')?.textContent || ''`);
  const scale = () => evaluate(`new DOMMatrix(getComputedStyle(document.querySelector('#treeCanvas')).transform).a`);
  try {
    const fixture = structuredClone(spouseFixture);
    fixture.people.forEach(person=>delete person.kinshipTerms);
    fixture.links.forEach(link=>delete link.union);
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(fixture)})));RelationshipLanguage.select('en');location.reload()`);
    await pause(1200);await viewport(1440,1000);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('.orchard-tree[data-value="aries-family"]');
    await click('.person-card[data-value="aries"]');
    await click('#mapReadingControls [data-relationship-choice="te-Latn"]');
    assert.equal(await evaluate(`RelationshipLanguage.current`),'te-Latn');
    assert.equal(await labels('father'),'Parent','Missing terms are not guessed from names');
    await click('#mapReadingControls [data-action="relationship-words"]');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);
      assert(await evaluate(`document.querySelector('#editorDialog').scrollWidth<=document.querySelector('#editorDialog').clientWidth+1`),'Word editor fits '+width);
    }
    await click('#editorDialog .dialog-actions [data-close]');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Cancel never changes records');
    await viewport(1440,1000);await click('#mapReadingControls [data-action="relationship-words"]');
    for (const [index,person] of spouseFixture.people.entries()) {
      if (person.kinshipTerms==='neutral') continue;
      await click('#editorForm [name="words-'+index+'"][value="'+person.kinshipTerms+'"]');
    }
    await click('.relationship-marriages summary');
    await evaluate(`const union=document.querySelector('[name="union-0"]');union.value='married';union.dispatchEvent(new Event('change',{bubbles:true}))`);
    await click('#editorSave');
    assert.equal(await labels('wife'),'Bharya (Wife)');
    assert.equal(await labels('son'),'Koduku (Son)','Shared child has one actual label, not an extra spouse-child role');
    const saved = JSON.parse(await evaluate(`localStorage.getItem('infinitree-garden-v1')`));
    const expected = JSON.parse(before);
    expected.people.forEach(person=>{const terms=spouseFixture.people.find(entry=>entry.id===person.id).kinshipTerms;if(terms!=='neutral')person.kinshipTerms=terms;});
    expected.links.find(link=>link.type==='partner').union='married';
    assert.deepEqual(saved,expected,'Only explicitly selected words and marriage status are saved');
    await evaluate(`window.sameLanguageCard=document.querySelector('.kinship-focus')`);
    await click('#mapReadingControls [data-relationship-choice="te-Latn"]');
    assert(await evaluate(`sameLanguageCard.isConnected`),'Selecting the active language does not rebuild the map');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);await click('#resetView');
      const beforeScale = await scale();
      await click('.person-card[data-value="wife"]',width<600);
      assert.equal(await evaluate(`document.querySelector('.kinship-focus').dataset.value`),'wife','Real person input changes viewpoint at '+width);
      assert.equal(await scale(),beforeScale,'Selection preserves zoom');
      assert.equal(await labels('aries'),'Bhartha (Husband)');
      assert((await labels('father')).includes('Mamayya (Father-in-law)'));
      assert.equal(await labels('son'),'Koduku (Son)');
      await click('#mapReadingControls [data-relationship-choice="en"]');
      assert.equal(await labels('aries'),'Husband');
      await click('#mapReadingControls [data-relationship-choice="te-Latn"]');
      await click('.person-card[data-value="son"]',width<600);
      assert.equal(await labels('aries'),'Nanna (Father)');
      assert.equal(await labels('wife'),'Amma (Mother)');
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'No page overflow '+width);
      assert(await evaluate(`document.querySelector('#gardenViewport').scrollTop===0 && document.querySelector('#gardenViewport').scrollLeft===0`),'Native focus scrolling cannot offset the camera');
      await capture('interaction-refinement-'+width);
    }
    await viewport(1440,1000);
    await click('#familyPanel [data-action="profile"]');
    await click('#profileContent [data-action="edit-person"]');
    await click('#editorSave');
    assert(await evaluate(`document.querySelector('[data-mode="walk"]').hidden`),'Saving a profile does not enter editing mode');
    await click('#resetView');await click('.person-card[data-value="wife"]');
    assert.equal(await labels('aries'),'Bhartha (Husband)','Selection still works after saving a person');
    await click('#familyPanel [data-action="profile"]');await click('#profileContent [data-action="relative"][data-value="child:wife"]');
    await evaluate(`const form=document.querySelector('#editorForm');form.elements.name.value='Test child';form.querySelector('[name="kinshipTerms"][value="feminine"]').checked=true`);
    await click('#editorSave');
    assert(await evaluate(`document.querySelector('[data-mode="walk"]').hidden && document.querySelector('.kinship-focus strong').textContent==='Test child'`),'Adding a relative returns to readable relationships');
    await click('#resetView');await click('.person-card[data-value="wife"]');
    assert.equal(await evaluate(`document.querySelector('.kinship-focus').dataset.value`),'wife');
    await click('#undoButton');
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('infinitree-garden-v1')).people.length`),spouseFixture.people.length);
    await click('#gardenButton');await click('.family-entry[data-value="aries-family"]');
    await click('#relationshipReader [data-reader-person="wife"] .reader-name');
    await click('#relationshipReader [data-relationship-choice="en"]');
    assert(await evaluate(`document.querySelector('[data-reader-person="aries"] .reader-roles').textContent==='Husband'`),'Reader changes language by actual click');
    await click('#relationshipReader [data-relationship-choice="te-Latn"]');
    assert(await evaluate(`document.querySelector('[data-reader-person="aries"] .reader-roles').textContent==='Bhartha (Husband)'`));
    const navigationSnapshot = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('[data-reader-person="aries"] .reader-role');
    assert.equal(await evaluate(`document.querySelector('#relationshipReader').dataset.readerFocus`),'aries','Clicking a relationship badge selects its person');
    assert.equal(await evaluate(`document.querySelector('[data-reader-person="wife"] .reader-roles').textContent`),'Bharya (Wife)');
    await viewport(390,1000);
    await click('[data-reader-person="son"] .reader-role',true);
    assert.equal(await evaluate(`document.querySelector('#relationshipReader').dataset.readerFocus`),'son','Touching a card badge updates the viewpoint');
    assert.equal(await evaluate(`document.querySelector('[data-reader-person="wife"] .reader-roles').textContent`),'Amma (Mother)');
    await click('[data-reader-person="wife"] .reader-evidence summary',true);
    assert.equal(await evaluate(`document.querySelector('#relationshipReader').dataset.readerFocus`),'son','Details do not change viewpoint');
    await viewport(1440,1000);
    await click('#gardenButton');
    const searchFor = async name => {
      await evaluate(`(()=>{const input=document.querySelector('#searchInput');input.value=${JSON.stringify(name)};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await click('#searchResults [data-action="jump-person"]');
    };
    await searchFor('Aries');
    assert.equal(await evaluate(`document.querySelector('#relationshipReader').dataset.readerFocus`),'aries','Overview search selects the actual person, not the first family member');
    assert(await evaluate(`!document.querySelector('dialog[open]')`),'Search needs no profile opening to update relations');
    await click('[data-action="family-view"][data-value="tree"]');
    const searchScale = await scale();
    await searchFor('Anu');
    assert.equal(await evaluate(`document.querySelector('.kinship-focus').dataset.value`),'wife','Diagram search updates the selected person');
    assert.equal(await labels('aries'),'Bhartha (Husband)');
    assert.equal(await scale(),searchScale,'Diagram search preserves zoom');
    await click('[data-mode="grow"]');
    await click('.person-card[data-value="son"]');
    assert.equal(await evaluate(`document.querySelector('.kinship-focus').dataset.value`),'son','Add-relatives selection updates relationship labels too');
    assert.equal(await labels('wife'),'Amma (Mother)');
    assert(await evaluate(`document.querySelector('[data-mode="grow"]').getAttribute('aria-pressed')==='true' && document.querySelector('[data-action="relative"][data-value="parent:son"]')`),'Updating viewpoint keeps the selected add-relative anchor');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),navigationSnapshot,'Selecting viewpoints does not modify family records');
    console.log('Real mouse/touch: viewpoint, Telugu switches, legacy word setup, explicit marriage, save/add mode recovery, cancellation, Undo and four responsive widths passed.');
  } finally {
    await evaluate(`delete window.sameLanguageCard;RelationshipLanguage.select(${JSON.stringify(language)});localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(1200);
  }
}
