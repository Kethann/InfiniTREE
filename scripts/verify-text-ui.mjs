import assert from 'node:assert/strict';

export async function verifyTextUI({evaluate,viewport,pause,capture}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`);
    await pause(1200);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000); await pause(250);
      for (const [section,title] of [['garden','Family garden'],['updates','Memories'],['gatherings','Occasions'],['inbox','Drafts'],['circle','Family circles']]) {
        await click('[data-section="'+section+'"]'); await pause(80);
        assert.equal(await evaluate(`document.querySelector('#pageTitle').textContent`),title);
        assert(await evaluate(`!document.querySelector('#pageEyebrow').getClientRects().length`),'No duplicated uppercase section title');
        assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Screen fits at '+width);
        assert(await evaluate(`(()=>{const title=document.querySelector('#pageTitle').getBoundingClientRect(),action=document.querySelector('#addTreeButton');if(action.hidden)return true;const bounds=action.getBoundingClientRect();return Math.min(title.right,bounds.right)<=Math.max(title.left,bounds.left)+1 || Math.min(title.bottom,bounds.bottom)<=Math.max(title.top,bounds.top)+1;})()`),'Title and action stay separate');
      }
      await click('[data-section="garden"]');
      assert(await evaluate(`[...document.querySelectorAll('.family-entry small')].some(element=>element.textContent==='1 person')`),'Singular family counts read naturally');
      await evaluate(`scrollTo(0,0)`); await capture('refined-type-garden-'+width);
      const position = await evaluate(`document.querySelector('#gardenViewport').getBoundingClientRect().top`);
      await click('.orchard-tree'); await pause(400);
      assert.equal(await evaluate(`document.querySelector('#gardenViewport').getBoundingClientRect().top`),position,'Name-first heading does not move map');
      assert(await evaluate(`document.querySelector('#sceneTitle').textContent===document.querySelector('.kinship-focus strong').textContent && document.querySelector('#sceneLabel').textContent==='Relationships'`),'Person name and relationship context are separate');
      assert(await evaluate(`!getComputedStyle(document.querySelector('.panel-header h2')).fontFamily.includes('Georgia')`));
      await click('#familyPanel [data-action="family-view"][data-value="read"]');
      assert(await evaluate(`document.querySelector('.reader-context').textContent==='Relatives of' && !document.querySelector('.reader-intro')`));
      assert(await evaluate(`[...document.querySelectorAll('.family-view-switch button')].every(button=>button.scrollWidth<=button.clientWidth+1 && getComputedStyle(button).whiteSpace==='nowrap')`),'View labels stay whole, not broken across lines');
      assert(await evaluate(`document.querySelector('.reader-method').textContent.includes('Select a name') && document.querySelector('.reader-method').textContent.includes('uncertain')`),'Guidance and uncertainty explanation are still available');
      if (width===390) await capture('refined-type-reader-390');
      await click('#gardenButton');
    }
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Text hierarchy: five sections at four widths, concise titles, no overlapping heading actions, name-first map, stable viewport, reader guidance and unchanged records passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);
    await pause(1200);
  }
}
