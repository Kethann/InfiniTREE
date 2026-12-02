import assert from 'node:assert/strict';

export async function verifySimpleUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample()))); location.reload()`);
    await pause(700);
    await viewport(1280,800);
    await evaluate(`window.scrollTo(0,0)`);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,850,390,320]) {
      await viewport(width,900);
      assert(await evaluate(`document.querySelectorAll('input[type="search"]').length>0 && [...document.querySelectorAll('input[type="search"]')].filter(input=>input.getClientRects().length).length===1`),'One visible garden search at '+width);
      assert(await evaluate(`document.querySelector('.page-heading #searchInput') && !document.querySelector('#workspaceExplanation').getClientRects().length && !document.querySelector('#pageDescription').getClientRects().length`),'Search in heading, no storage subtitle');
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('#searchButton').getBoundingClientRect().right<=innerWidth`),'Search fits '+width);
      if (width>850) assert(await evaluate(`(()=>{const title=document.querySelector('#pageTitle').getBoundingClientRect(),search=document.querySelector('.search-wrap').getBoundingClientRect();return search.left>=title.right && search.top<=title.bottom && search.bottom>=title.top;})()`),'Desktop search sits beside the section title');
      await capture('single-search-'+width);
    }
    await viewport(1280,800);
    assert(await evaluate(`document.querySelector('#garden').getBoundingClientRect().top < 350`),'Garden visible higher on the first screen');
    await capture('simple-garden-desktop');
    const picker = await evaluate(`(() => {
      const $ = selector=>document.querySelector(selector);
      $('#familySelectPicker').click();
      const opened = $('#pickerDialog').open && document.activeElement.id === 'pickerSearch';
      $('#pickerSearch').value='Naidu'; $('#pickerSearch').dispatchEvent(new Event('input'));
      const filtered = document.querySelectorAll('#pickerOptions button').length===1;
      $('#pickerOptions button').click();
      return opened && filtered && !$('#pickerDialog').open && $('#sceneTitle').textContent==='Naidu family' && $('#familySelect').hidden && document.activeElement.id==='familySelectPicker';
    })()`);
    assert.equal(picker,true);
    const search = await evaluate(`(() => {
      const $=selector=>document.querySelector(selector);
      $('#searchInput').value='Reddy'; $('#searchButton').click();
      const familyResult=$('#searchResults [data-action="open-tree"]');
      if (!familyResult) return false;
      familyResult.click();
      $('#searchInput').value='Meera'; $('#searchButton').click();
      $('#searchResults button').click();
      const profile=!$('#profileDialog').open && $('.reader-heading h2').textContent.includes('Meera');
      $('#searchInput').value=''; $('#searchButton').click();
      const browse=!$('#searchResults').hidden && !!$('#searchResults button');
      $('#searchInput').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return profile && browse && $('#searchResults').hidden;
    })()`);
    assert.equal(search,true);
    assert(await evaluate(`!document.querySelector('#relationshipReader .reader-search') && [...document.querySelectorAll('input[type="search"]')].filter(input=>input.getClientRects().length).length===1`),'Reader uses the same heading search');
    await viewport(390,850);
    await evaluate(`document.querySelector('#relationshipFocusPicker').click(); document.querySelector('#pickerSearch').value='Suresh'; document.querySelector('#pickerSearch').dispatchEvent(new Event('input'))`);
    await capture('simple-person-picker-phone');
    await evaluate(`document.querySelector('#pickerOptions button').click()`);
    const colors = await evaluate(`(() => {
      const $=selector=>document.querySelector(selector);
      const parent=getComputedStyle($('.wire.parent')).stroke;
      const partner=getComputedStyle($('.wire.partner')).stroke;
      const legend=getComputedStyle($('.parent-key')).borderTopColor;
      const partnerLegend=getComputedStyle($('.partner-key')).borderTopColor;
      return parent===legend && partner===partnerLegend && parent!==partner && getComputedStyle($('.relationship-filters')).display!=='none' && getComputedStyle($('.mobile-relationship-filter')).display==='none';
    })()`);
    assert.equal(colors,true,'Relationship colors match their labels and do not change on highlight');
    await evaluate(`document.querySelector('[data-action="filter-relatives"][data-value="child"]').click(); document.querySelector('#garden').scrollIntoView({block:'center'})`);
    await capture('simple-family-phone');
    await viewport(320,740);
    await evaluate(`document.querySelector('#familySelectPicker').click(); document.querySelector('#pickerSearch').value='No family matches'; document.querySelector('#pickerSearch').dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate(`document.querySelector('#pickerOptions').textContent.includes('No matches') && document.documentElement.scrollWidth<=innerWidth && document.querySelector('#pickerDialog').scrollWidth<=document.querySelector('#pickerDialog').clientWidth`),true);
    await evaluate(`document.querySelector('#pickerDialog [data-close]').click()`);
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Simplified UI: higher first-screen garden, searchable pickers, keyboard focus, Search button, family/person results, empty states, mobile chips and consistent relationship colors passed.');
  } finally {
    await evaluate(`localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(original) + ")"}; location.reload()`);
    await pause(700);
  }
}
