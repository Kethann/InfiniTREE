import assert from 'node:assert/strict';

export async function verifyScrollStabilityUI({evaluate,viewport,pause,send,capture}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`);
    await pause(700);
    const saved=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const width of [1440,768,390,320]) {
      await viewport(width,900);
      assert(await evaluate(`document.documentElement.clientWidth===innerWidth && getComputedStyle(document.documentElement).scrollbarWidth==='none'`),'No page scrollbar gutter at '+width);
      await evaluate(`scrollTo(0,0)`);
      await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:10,y:400,deltaX:0,deltaY:350});
      await pause(200);
      assert(await evaluate(`scrollY>0`),'Wheel scrolling remains available at '+width);
      await evaluate(`document.querySelector('[data-action="open-tree"]:not([data-value=""])').click();document.querySelector('.reader-evidence summary').click();window.scrollTestEvidence=document.querySelector('.reader-evidence');window.scrollTestSearch=document.querySelector('#searchInput');scrollTestSearch.value='Reddy';scrollTestSearch.dispatchEvent(new Event('input',{bubbles:true}));scrollTestSearch.focus({preventScroll:true})`);
      await viewport(width,600);
      await viewport(width,900);
      assert(await evaluate(`scrollTestEvidence.isConnected && scrollTestEvidence.open && scrollTestSearch===document.activeElement && scrollTestSearch.value==='Reddy'`),'Height changes preserve reader details, query and focus at '+width);
      await viewport(width===320 ? 360 : width-20,900);
      assert(await evaluate(`scrollTestEvidence.isConnected && scrollTestEvidence.open && scrollTestSearch===document.activeElement`),'Width changes use CSS without replacing the reader at '+width);
      await evaluate(`document.querySelector('[data-action="family-view"][data-value="tree"]').click();document.querySelector('#zoomIn').click();window.scrollTestCard=document.querySelector('.person-card');window.scrollTestTransform=document.querySelector('#treeCanvas').style.transform`);
      await evaluate(`dispatchEvent(new Event('resize'))`);await pause(200);
      assert(await evaluate(`scrollTestCard.isConnected && document.querySelector('#treeCanvas').style.transform===scrollTestTransform`),'Repeated resize does not redraw or reset zoom at '+width);
      await viewport(width===320 ? 360 : width-20,700);
      assert(await evaluate(`scrollTestCard.isConnected`),'Height-only resize retains map nodes at '+width);
      await evaluate(`document.querySelector('#settingsButton').click();window.scrollTestBodyWidth=document.body.clientWidth`);
      assert(await evaluate(`getComputedStyle(document.querySelector('dialog[open]')).scrollbarWidth==='none'`),'Dialog scrollbar hidden');
      await evaluate(`document.querySelector('dialog[open]').scrollTop=99999`);
      await capture('scroll-stability-'+width);
      await evaluate(`document.querySelector('dialog[open] [data-close]').click()`);
      assert(await evaluate(`document.body.clientWidth===scrollTestBodyWidth`),'Closing dialog does not shift page width');
      await evaluate(`document.querySelector('#gardenButton').click()`);
    }
    await send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
    assert(await evaluate(`getComputedStyle(document.documentElement).scrollbarWidth==='auto'`),'High contrast retains native scrollbars');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),saved);
    console.log('Scroll stability: hidden gutters, wheel scrolling, preserved reader focus/details/search, no height-only redraw or zoom reset, stable dialog width, high-contrast fallback and four screen widths passed.');
  } finally {
    await send('Emulation.setEmulatedMedia',{features:[]});
    await evaluate(`delete window.scrollTestEvidence;delete window.scrollTestSearch;delete window.scrollTestCard;delete window.scrollTestTransform;delete window.scrollTestBodyWidth;localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);
    await pause(700);
  }
}
