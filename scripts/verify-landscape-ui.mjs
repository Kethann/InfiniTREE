import assert from 'node:assert/strict';

export async function verifyLandscapeUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample()))); location.reload()`);
    await pause(700);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    const anchored = `(() => {
      const terrain=document.querySelector('.world-terrain');
      if (!terrain || terrain.parentElement.id!=='treeCanvas') return false;
      return [...document.querySelectorAll('.terrain-plot')].every(plot=>{
        const node=[...document.querySelectorAll('.orchard-group')].find(group=>group.dataset.group===plot.dataset.terrainGroup);
        const art=[...node.querySelectorAll('.family-tree-art')];
        return [...plot.querySelectorAll('.terrain-root-shadow')].every((shadow,index)=>{
          const rect=art[index].getBoundingClientRect();
          const point=new DOMPoint(Number(shadow.getAttribute('cx')),Number(shadow.getAttribute('cy'))).matrixTransform(shadow.getScreenCTM());
          const zoom=Number(document.querySelector('#zoomLevel').textContent.replace('%',''))/100;
          const scale=Math.min(rect.width/360,rect.height/390);
          const root=rect.top+(rect.height-390*scale)/2+338*scale+5*zoom;
          return Math.abs(point.x-(rect.left+rect.width/2))<1 && Math.abs(point.y-root)<1;
        });
      });
    })()`;
    for (const width of [1440,390,320]) {
      await viewport(width,1000);
      await evaluate(`document.querySelector('#resetView').click()`);
      assert.equal(await evaluate(anchored),true,'Roots anchored at '+width);
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#garden')).backgroundImage==='none' && document.querySelectorAll('.terrain-plot').length===2`),true);
      await evaluate(`document.querySelector('#zoomIn').click()`);
      assert.equal(await evaluate(`document.querySelector('#garden').dataset.mapLevel`),'trees','Terrain check stays below the tree-entry zoom threshold');
      assert.equal(await evaluate(anchored),true,'Ground zooms with trees');
      await evaluate(`document.querySelector('#garden').focus(); document.querySelector('#garden').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})); document.querySelector('#garden').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));`);
      assert.equal(await evaluate(anchored),true,'Ground pans with trees');
      await evaluate(`document.querySelector('#resetView').click(); document.querySelector('#garden').scrollIntoView({block:'center'})`);
      await capture('living-landscape-'+width);
    }
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    await viewport(1440,1000);
    await evaluate(`document.querySelector('[data-garden-view="timeline"]').click()`);
    assert.equal(await evaluate(anchored),true);
    assert.equal(await evaluate(`document.querySelectorAll('.terrain-hill').length===1 && document.querySelectorAll('.terrain-terrace').length===document.querySelectorAll('.hillside-era').length && getComputedStyle(document.querySelector('#garden')).backgroundImage==='none'`),true);
    await capture('living-hillside');
    assert.equal(await evaluate(`(() => {const hill=document.querySelector('.terrain-hill');return [...document.querySelectorAll('.terrain-root-shadow')].every(root=>hill.isPointInFill(new DOMPoint(Number(root.getAttribute('cx')),Number(root.getAttribute('cy')))));})()`),true,'All hillside roots stand on the continuous ground');
    await evaluate(`(() => {const state=GardenData.validate({version:1,trees:Array.from({length:12},(_,index)=>({id:'grove-'+index,name:'Family '+index})),people:Array.from({length:12},(_,index)=>({id:'member-'+index,treeId:'grove-'+index,name:'Root '+index,birthYear:'1900'})),links:[]});localStorage.setItem('infinitree-garden-v1',JSON.stringify(state));location.reload();})()`);
    await pause(700);
    await evaluate(`document.querySelector('[data-garden-view="timeline"]').click()`);
    assert.equal(await evaluate(`(() => {const hill=document.querySelector('.terrain-hill');return document.querySelectorAll('.hillside-grove').length===12 && [...document.querySelectorAll('.terrain-root-shadow')].every(root=>hill.isPointInFill(new DOMPoint(Number(root.getAttribute('cx')),Number(root.getAttribute('cy')))));})()`),true,'Crowded crest and lower rows have ground beneath every tree');
    await capture('crowded-hillside');
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`);
    await pause(700);
    await evaluate(`(() => { const state=JSON.parse(localStorage.getItem('infinitree-garden-v1')); state.jointFamilies=[{id:'joined',name:'Shared roots',treeIds:state.trees.map(tree=>tree.id)}]; state.houses=[{id:'home',treeId:state.trees[0].id,name:'Family home',relationship:'Relatives',location:''}]; localStorage.setItem('infinitree-garden-v1',JSON.stringify(state)); location.reload(); })()`);
    await pause(700);
    assert.equal(await evaluate(`document.querySelectorAll('.terrain-plot').length===1 && document.querySelectorAll('.terrain-root-shadow').length===2`),true);
    assert.equal(await evaluate(anchored),true);
    console.log('Landscape UI: root anchoring, shared pan/zoom, three widths, one continuous hill, crowded terraces with every root on the ground, joint roots and homes passed.');
  } finally {
    await evaluate(`localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(original) + ")"}; location.reload()`);
    await pause(700);
  }
}
