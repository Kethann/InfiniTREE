import assert from 'node:assert/strict';

export async function verifyHillsideUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`(() => {
      const state = GardenData.validate(GardenData.sample());
      state.trees = [{id:'a',name:'Our family'},{id:'b',name:'Related family'},{id:'c',name:'Roots to discover'}];
      state.people = Array.from({length:14},(_,index)=>({id:'h'+index,treeId:index<12?'a':index===12?'b':'c',name:['Raman','Leela','Arun','Maya','Dev','Anu','Asha','Kiran','Neha','Ravi','Isha','Rohan','Related root','Unknown root'][index],birthYear:index<2?'1905':index<6?'1935':index<12?'1965':index===12?'1940':''}));
      state.links = [];
      const link = (type,from,to)=>state.links.push({id:'link'+state.links.length,type,from:'h'+from,to:'h'+to});
      link('partner',0,1); link('partner',2,3); link('partner',4,5);
      for (const child of [2,4]) { link('parent',0,child); link('parent',1,child); }
      for (let child=6; child<12; child++) { const parent=child<9?2:4; link('parent',parent,child); link('parent',parent+1,child); }
      link('custom',4,12); state.links.at(-1).label='Related families';
      state.jointFamilies=[]; state.houses=[];
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state))); location.reload();
    })()`);
    await pause(700);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await viewport(1440,1100);
    await evaluate(`document.querySelector('[data-garden-view="timeline"]').click(); document.querySelector('#garden').scrollIntoView({block:'center'})`);
    assert.equal(await evaluate(`document.querySelectorAll('.hillside-grove').length === 3 && document.querySelectorAll('.timeline-person').length === 0 && !!document.querySelector('.hillside-terrain')`),true);
    assert.equal(await evaluate(`parseFloat(document.querySelector('[data-group="a"]').style.top) < parseFloat(document.querySelector('[data-group="b"]').style.top) && document.querySelector('.hillside-era[data-band="unknown"]').textContent.includes('discover')`),true);
    await capture('family-hillside-desktop');
    await evaluate(`document.querySelector('.hillside-grove [data-value="a"]').click()`);
    await pause(400);
    const compact = await evaluate(`(() => {
      const bounds = document.querySelector('#gardenViewport').getBoundingClientRect();
      const cards = [...document.querySelectorAll('.compact-family .person-card')];
      const visible = cards.filter(card=>{ const rect=card.getBoundingClientRect(); return rect.left>=bounds.left && rect.right<=bounds.right && rect.top>=bounds.top && rect.bottom<=bounds.bottom; });
      return {total:cards.length,visible:visible.length,aligned:cards.every(card=>card.scrollHeight<=card.clientHeight+1),back:document.querySelector('#overviewButton').textContent.includes('hillside')};
    })()`);
    assert.equal(compact.total,12); assert.equal(compact.visible,12); assert.equal(compact.aligned,true); assert.equal(compact.back,true);
    await capture('compact-family-desktop');
    await evaluate(`document.querySelector('.person-card[data-value="h7"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.kinship-focus').dataset.value==='h7' && !document.querySelector('dialog[open]')`),true);
    await evaluate(`document.querySelector('[data-action="profile"][data-value="h7"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#profileDialog').open && document.querySelector('#profileContent').textContent.includes('Kiran')`),true);
    await evaluate(`document.querySelector('#profileDialog [data-close]').click()`);
    for (const width of [390,320]) {
      await viewport(width,950);
      await evaluate(`document.querySelector('#garden').scrollIntoView({block:'center'})`);
      assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
      await capture('compact-family-'+width);
    }
    await evaluate(`document.querySelector('#overviewButton').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('.hillside-grove').length===3`),true);
    await capture('family-hillside-phone');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    await evaluate(`(() => { const state=JSON.parse(localStorage.getItem('infinitree-garden-v1')); state.jointFamilies=[{id:'joint',name:'Two connected families',treeIds:['a','b']}]; localStorage.setItem('infinitree-garden-v1',JSON.stringify(state)); location.reload(); })()`);
    await pause(700);
    await evaluate(`document.querySelector('[data-garden-view="timeline"]').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('.hillside-grove').length===2 && document.querySelectorAll('.hillside-grove.joint-family .orchard-tree').length===2 && !!document.querySelector('.joint-roots')`),true);
    await evaluate(`document.querySelector('.hillside-grove [data-value="b"]').click()`);
    await pause(400);
    assert.equal(await evaluate(`document.querySelectorAll('.person-card').length===1 && document.querySelector('#sceneTitle').textContent==='Related root' && document.querySelector('#sceneLabel').textContent==='Relationships'`),true);
    console.log('Family hillside UI: whole trees on slopes, older roots above, unknown area, joint trees, individual opening, return navigation, profiles and 12 relatives visible together passed.');
  } finally {
    await evaluate(`localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(original) + ")"}; location.reload()`);
    await pause(700);
  }
}
