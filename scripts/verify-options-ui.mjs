import assert from 'node:assert/strict';

export async function verifyOptionsUI({evaluate,viewport,pause,capture}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`);
    await pause(1200);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000); await pause(250);
      assert(await evaluate(`document.querySelectorAll('.garden-view-tabs button').length===2 && document.querySelector('[data-mode="walk"]').hidden && !document.querySelector('#gardenTools').open`));
      const initial = await evaluate(`document.querySelector('#garden').getBoundingClientRect().top`);
      await click('#gardenTools summary');
      assert(await evaluate(`(()=>{const panel=document.querySelector('.garden-tools-panel').getBoundingClientRect();return panel.left>=0 && panel.right<=innerWidth && [...document.querySelectorAll('.garden-tools-panel button')].every(button=>button.getBoundingClientRect().height>=44);})()`),'Tools fit and have large touch targets');
      assert.equal(await evaluate(`document.querySelector('#garden').getBoundingClientRect().top`),initial,'Tools do not move the map');
      await capture('simple-options-'+width);
      await evaluate(`document.querySelector('#gardenTools summary').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
      assert(await evaluate(`!document.querySelector('#gardenTools').open && document.activeElement.matches('#gardenTools summary')`));
      await click('#gardenTools summary'); await click('[data-mode="connect"]');
      assert(await evaluate(`!document.querySelector('#gardenTools').open && !document.querySelector('[data-mode="walk"]').hidden && document.querySelector('[data-mode="connect"]').getAttribute('aria-pressed')==='true'`));
      await click('[data-mode="walk"]');
      await click('#gardenTools summary'); await click('#pageTitle');
      assert(await evaluate(`!document.querySelector('#gardenTools').open`),'Outside click dismisses tools');
      await click('.orchard-tree'); await pause(400);
      if (width === 390) {
        await evaluate(`document.querySelector('#familyPanel').scrollIntoView({block:'start'})`);
        await capture('simple-family-options-390');
      }
      assert(await evaluate(`document.querySelector('#familyPanel .family-quick-actions [data-action="family-circle"]') && !document.querySelector('.family-more-options').open && document.querySelector('.family-more-options [data-action="rename-tree"]') && document.querySelector('.family-more-options [data-action="add-house"]')`));
      await click('.family-more-options summary');
      assert(await evaluate(`document.querySelector('[data-action="rename-tree"]').getBoundingClientRect().height>=44`));
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
      await click('#gardenButton');
    }
    await click('#gardenTools summary'); await click('#gardenTools [data-action="relationship-map"]');
    assert(await evaluate(`document.querySelector('#relationshipMapDialog').open && !document.querySelector('#gardenTools').open`));
    await click('#relationshipMapDialog [data-close]');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Simplified options: four widths, grouped actions, keyboard/outside dismissal, editing status, touch targets, family settings, map access and unchanged data passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);
    await pause(1200);
  }
}
