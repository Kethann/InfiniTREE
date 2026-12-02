import assert from 'node:assert/strict';

export async function verifySearchUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const key=async (selector,value)=>evaluate(`${selector.endsWith(':focus') ? 'document.activeElement' : 'document.querySelector('+JSON.stringify(selector)+')'}.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(value)},bubbles:true,cancelable:true}))`);
  const type=async value=>evaluate(`document.querySelector('#searchInput').value=${JSON.stringify(value)};document.querySelector('#searchInput').dispatchEvent(new Event('input',{bubbles:true}))`);
  try {
    await evaluate(`(()=>{const state=GardenData.validate(GardenData.sample());state.people.push(...Array.from({length:25},(_,index)=>({id:'extra-'+index,name:'Extra person '+index,treeId:state.trees[0].id})));localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state)));location.reload();})()`);
    await pause(1000);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await type('Reddy');
    assert(await evaluate(`document.querySelector('[aria-label="People"] .search-result') && document.querySelector('[aria-label="Families"] .search-result') && document.querySelector('.search-result-count').textContent.includes('matches')`),'Results distinguish people from families');
    await key('#searchInput','ArrowDown');
    assert(await evaluate(`document.activeElement===document.querySelector('#searchResults button')`));
    await key('#searchResults button:focus','End');
    assert(await evaluate(`document.activeElement===[...document.querySelectorAll('#searchResults button')].at(-1)`));
    await key('#searchResults button:focus','Home');
    await key('#searchResults button:focus','ArrowDown');
    assert(await evaluate(`document.activeElement===document.querySelectorAll('#searchResults button')[1]`));
    await key('#searchResults button:focus','ArrowUp');
    await key('#searchResults button:focus','Escape');
    assert(await evaluate(`document.activeElement.id==='searchInput' && document.querySelector('#searchResults').hidden && !document.querySelector('#searchResults button')`),'Dismissal removes stale clickable results');
    await key('#searchInput','Escape');
    await key('#searchInput','Enter');
    assert(await evaluate(`!document.querySelector('dialog[open]') && document.querySelector('.search-result-count').textContent.includes('20 of 31')`),'Enter after clearing shows current results instead of opening a stale person');
    await type('Extra');
    assert(await evaluate(`document.querySelector('.search-result-count').textContent.includes('20 of 25')`),'Truncation is explained');
    for (const width of [1440,850,390,320]) {
      await viewport(width,900);
      await evaluate(`scrollTo(0,0)`);
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('#clearSearchButton').getBoundingClientRect().width>=44 && document.querySelector('#searchButton').getBoundingClientRect().right<=innerWidth`),'Search controls fit and retain touch targets at '+width);
      await capture('refined-search-'+width);
    }
    await evaluate(`document.querySelector('#clearSearchButton').click()`);
    assert(await evaluate(`document.querySelector('#searchInput').value==='' && document.querySelector('#clearSearchButton').hidden && document.querySelector('#searchResults').hidden && document.activeElement.id==='searchInput'`));
    await type('No such person');
    assert(await evaluate(`!document.querySelector('#searchResults button') && document.querySelector('.search-result-count').textContent.includes('No matches')`));
    await key('#searchInput','Enter');
    assert(await evaluate(`!document.querySelector('dialog[open]')`),'Empty results never navigate');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Search UX: grouped results, clear action, keyboard traversal, dismissed-result safety, empty states, truncation, four widths and unchanged data passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);
    await pause(1000);
  }
}
