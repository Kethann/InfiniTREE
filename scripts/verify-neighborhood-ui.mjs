import assert from 'node:assert/strict';

export async function verifyNeighborhoodUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1', JSON.stringify(GardenData.validate(GardenData.sample()))); location.reload()`);
    await pause(700);
    const result = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => { const node = $(selector); if (!node) throw new Error('Missing control: ' + selector); node.click(); };
      const fill = (name,value) => { $('#editorForm').elements[name].value = value; };
      const save = () => { $('#editorForm').requestSubmit(); if ($('#editorDialog').open) throw new Error($('#editorError').textContent || 'Editor did not save'); };
      const stored = () => JSON.parse(localStorage.getItem('infinitree-garden-v1'));
      click('[data-action="add-house"]');
      fill('name', 'Aunt Meera’s home'); fill('relationship', 'Relatives'); fill('location', 'Hyderabad'); save();
      const created = stored().houses[0];
      const checks = {created:created.name === 'Aunt Meera’s home', marker:$('.house-marker').textContent.includes('Hyderabad')};
      click('.house-marker'); fill('name','Meera & family'); save();
      checks.edited = stored().houses[0].name === 'Meera & family';
      click('.house-marker'); click('[data-action="remove-house"]');
      checks.confirmation = $('#editorTitle').textContent.includes('Remove');
      click('#editorDialog [data-close]'); checks.cancelKept = stored().houses.length === 1;
      click('.house-marker'); click('[data-action="remove-house"]'); save(); checks.removed = stored().houses.length === 0;
      click('#undoButton'); checks.undo = stored().houses.length === 1;
      click('[data-action="open-tree"][data-value="' + created.treeId + '"]');
      if (document.querySelector('[data-reader-person="p1"] .reader-evidence')) click('[data-reader-person="p1"] .reader-evidence summary'); click('[data-reader-action="profile"][data-value="p1"]'); click('[data-action="edit-person"]');
      fill('currentLocation','Chennai, Tamil Nadu'); save();
      checks.location = stored().people.find(person => person.id === 'p1').currentLocation === 'Chennai, Tamil Nadu';
      click('[data-action="profile"]'); checks.profile = $('#profileContent').textContent.includes('Chennai, Tamil Nadu');
      click('#profileDialog [data-close]'); $('#searchInput').value = 'Chennai'; $('#searchInput').dispatchEvent(new Event('input'));
      checks.search = $('#searchResults').textContent.includes('Lakshmi');
      $('#searchInput').value = ''; $('#searchInput').dispatchEvent(new Event('input'));
      click('#gardenButton');
      checks.treeArt = document.querySelectorAll('.family-tree-art').length === stored().trees.length;
      return checks;
    })()`);
    Object.entries(result).forEach(([name,passed]) => assert.equal(passed,true,name));
    await evaluate('location.reload()'); await pause(700);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('infinitree-garden-v1')).people[0].currentLocation`),'Chennai, Tamil Nadu');
    for (const width of [1440,390,320]) {
      await viewport(width,1100);
      assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`),true);
      assert.equal(await evaluate(`[...document.querySelectorAll('.house-marker img')].every(image => image.complete && image.naturalWidth > 0)`),true);
      await capture('neighborhood-' + width);
      await evaluate(`document.querySelector('.house-marker').click()`);
      assert.equal(await evaluate(`document.querySelector('#editorDialog').scrollWidth <= document.querySelector('#editorDialog').clientWidth`),true);
      await evaluate(`document.querySelector('#editorDialog [data-close]').click()`);
    }
    console.log('Neighborhood UI', result, 'reload and three viewport checks passed');
  } finally {
    await evaluate(`localStorage.setItem('infinitree-garden-v1', ${JSON.stringify(original)}); location.reload()`);
    await pause(700);
  }
}
