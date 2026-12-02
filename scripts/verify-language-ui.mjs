import assert from 'node:assert/strict';

export async function verifyLanguageUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const preference=await evaluate(`localStorage.getItem('infinitree-relationship-language')`);
  try {
    await evaluate(`(() => {
      const state=GardenData.validate(GardenData.sample());
      state.people.find(person=>person.id==='p1').kinshipTerms='feminine';
      state.people.find(person=>person.id==='p2').kinshipTerms='masculine';
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(state));
      localStorage.removeItem('infinitree-relationship-language'); location.reload();
    })()`);
    await pause(700);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    const navigation=await evaluate(`document.querySelector('.app-nav').textContent`);
    await evaluate(`document.querySelector('#relationshipLanguageButton').click(); document.querySelector('[data-relationship-language="te-Latn"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#relationshipLanguageDialog').open && document.querySelector('[data-relationship-language="te-Latn"]').getAttribute('aria-pressed')==='true' && document.querySelector('#relationshipLanguageButton').textContent==='TE'`),true);
    assert.equal(await evaluate(`document.querySelector('#relationshipLanguageTitle').textContent`),'Relationship names');
    assert(await evaluate(`document.querySelector('#relationshipLanguageDialog').textContent.includes('Person names and app menus stay unchanged.')`));
    assert.equal(await evaluate(`document.querySelector('.app-nav').textContent`),navigation,'Language choice does not translate app menus');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);
      assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('#relationshipLanguageDialog').scrollWidth<=document.querySelector('#relationshipLanguageDialog').clientWidth+1`),true,'Language dialog width '+width);
      await capture('language-'+width);
    }
    await evaluate(`document.querySelector('#relationshipLanguageDialog [data-close]').click(); document.querySelector('[data-action="relationship-map"]').click(); document.querySelector('[data-map-action="focus"][data-value="p3"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.map-person[data-value="p1"]').textContent.includes('Amma (Mother)') && document.querySelector('.map-person[data-value="p2"]').textContent.includes('Nanna (Father)')`),true);
    assert.equal(await evaluate(`document.querySelector('.map-person[data-value="p1"] strong').textContent`),'Lakshmi Reddy');
    assert.equal(await evaluate(`document.querySelector('#localRelationshipMap .relationship-language-switch>span').textContent`),'Relationship names');
    await capture('telugu-relationships');
    await evaluate(`RelationshipLanguage.select('en')`);
    assert.equal(await evaluate(`document.querySelector('.map-person[data-value="p1"] small').textContent`),'Mother / Parent’s partner');
    await evaluate(`RelationshipLanguage.select('te-Latn'); location.reload()`); await pause(700);
    assert.equal(await evaluate(`document.querySelector('#relationshipLanguageButton').textContent`),'TE');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000);
      assert.equal(await evaluate(`(() => {const brand=document.querySelector('.brand').getBoundingClientRect(), actions=document.querySelector('.header-actions').getBoundingClientRect(); return actions.left>=brand.right && actions.right<=innerWidth && document.documentElement.scrollWidth<=innerWidth;})()`),true,'Header does not overlap '+width);
    }
    await evaluate(`document.querySelector('[data-action="open-tree"]').click()`);
    assert(await evaluate(`document.querySelector('[data-reader-person="p3"] .reader-role').textContent==='Child'`),'Missing terms do not invent gender or display Bidda');
    await evaluate(`document.querySelector('[data-reader-person="p3"] .reader-evidence summary').click();document.querySelector('[data-reader-action="terms"][data-value="p3"]').click()`);
    assert(await evaluate(`document.querySelector('#editorDialog').open && !document.querySelector('#editorForm [name="kinshipTerms"]').closest('details')`),'Relationship word choices are available without another disclosure');
    for (const width of [1440,390,320]) {
      await viewport(width,1000);
      assert(await evaluate(`document.querySelector('#editorDialog').scrollWidth<=document.querySelector('#editorDialog').clientWidth+1`),'Relationship word editor fits '+width);
      await capture('relationship-words-'+width);
    }
    await evaluate(`document.querySelector('#editorForm [name="kinshipTerms"][value="masculine"]').checked=true;document.querySelector('#editorForm').requestSubmit()`);
    assert(await evaluate(`!document.querySelector('#editorDialog').open && document.querySelector('[data-reader-person="p3"] .reader-role').textContent==='Koduku (Son)'`),'Saving the word choice immediately updates the visible relationship');
    const after=JSON.parse(await evaluate(`localStorage.getItem('infinitree-garden-v1')`));
    const expected=JSON.parse(before);
    expected.people.find(person=>person.id==='p3').kinshipTerms='masculine';
    assert.deepEqual(after,expected,'Editing relationship words preserves all family links and other details');
    await evaluate(`location.reload()`);await pause(700);
    await evaluate(`document.querySelector('[data-action="open-tree"]').click()`);
    assert(await evaluate(`document.querySelector('[data-reader-person="p3"] .reader-role').textContent==='Koduku (Son)'`),'Specific Telugu words persist after reload');
    console.log('Language UI: selection, persistence, live map translation, direct terminology editing, neutral fallback, saved Koduku label and responsive widths passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"}; localStorage.${preference===null ? "removeItem('infinitree-relationship-language')" : "setItem('infinitree-relationship-language',"+JSON.stringify(preference)+")"}; location.reload()`);
    await pause(700);
  }
}
