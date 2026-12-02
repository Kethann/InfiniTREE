import assert from 'node:assert/strict';

export async function verifyJointUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`(() => {
      const state = GardenData.validate(GardenData.sample());
      state.trees.push({id:'neighbor-tree',name:'Neighbors',x:1200,y:40});
      state.people.push({id:'neighbor-person',treeId:'neighbor-tree',name:'Family friend'});
      state.links.push({id:'neighbor-link',type:'custom',from:'p6',to:'neighbor-person',label:'Friend'});
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state))); location.reload();
    })()`);
    await pause(700);
    const checks = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => $(selector).click();
      const stored = () => JSON.parse(localStorage.getItem('infinitree-garden-v1'));
      const before = stored();
      const checks = {notInferred:!$('.joint-family')};
      click('[data-action="add-joint"]');
      const form = $('#editorForm');
      form.elements.name.value = 'Reddy & Naidu joint family';
      form.elements.secondTree.value = form.elements.firstTree.value; form.requestSubmit();
      checks.sameTreeRejected = $('#editorDialog').open && !stored().jointFamilies.length;
      form.elements.secondTree.value = before.trees[1].id; form.requestSubmit();
      checks.attached = !$('#editorDialog').open && document.querySelectorAll('.joint-family').length === 1 && document.querySelectorAll('.joint-family .orchard-tree').length === 2;
      checks.sharedRoots = !!$('.joint-roots') && document.querySelectorAll('.orchard-group').length === 2;
      checks.externalSignals = document.querySelectorAll('.orchard-signals path').length === 1;
      checks.peopleKept = JSON.stringify(stored().people) === JSON.stringify(before.people) && JSON.stringify(stored().links) === JSON.stringify(before.links);
      checks.differentGrowth = GardenData.treeGrowth(stored(),before.trees[0].id).scale > GardenData.treeGrowth(stored(),before.trees[1].id).scale;
      const joint = stored().jointFamilies[0];
      click('.joint-family .orchard-tree');
      checks.openFirstTree = $('#familySelect').value === joint.treeIds[0] && !!$('#familyPanel [data-action="edit-joint"]');
      click('#gardenButton'); click('.joint-family .orchard-tree[data-value="' + joint.treeIds[1] + '"]');
      checks.openSecondTree = $('#familySelect').value === joint.treeIds[1];
      click('#gardenButton'); click('[data-action="edit-joint"]'); click('[data-action="detach-joint"]'); click('#editorDialog [data-close]');
      checks.cancelSeparation = stored().jointFamilies.length === 1;
      click('[data-action="edit-joint"]'); click('[data-action="detach-joint"]'); $('#editorForm').requestSubmit();
      checks.separated = stored().jointFamilies.length === 0 && document.querySelectorAll('.orchard-group').length === 3;
      click('#undoButton');
      checks.undo = stored().jointFamilies.length === 1 && !!$('.joint-roots');
      click('[data-action="add-joint"]'); $('#editorForm').elements.name.value = 'Invalid overlapping pair'; $('#editorForm').requestSubmit();
      checks.doublePairRejected = $('#editorDialog').open && stored().jointFamilies.length === 1;
      click('#editorDialog [data-close]');
      return checks;
    })()`);
    for (const [name,passed] of Object.entries(checks)) assert(passed,name);
    await evaluate('location.reload()'); await pause(700);
    assert(await evaluate(`!!document.querySelector('.joint-family')`),'Joint family survives reload');
    for (const width of [1440,820,390,320]) {
      await viewport(width,1100);
      await evaluate(`document.querySelector('#resetView').click(); document.querySelector('#garden').scrollIntoView({block:'start'})`);
      const result = await evaluate(`(() => {
        const group = document.querySelector('.joint-family');
        const plots = [...group.querySelectorAll('.neighborhood-plot')].map(node=>node.getBoundingClientRect());
        return document.documentElement.scrollWidth <= innerWidth && plots[0].right <= plots[1].left && group.scrollWidth <= group.clientWidth + 1;
      })()`);
      assert(result,width+' attached trees stay separate and in bounds');
      if (width === 390) assert(await evaluate(`(()=>{const bounds=document.querySelector('#gardenViewport').getBoundingClientRect();return document.querySelector('#zoomOut').disabled && [...document.querySelectorAll('.orchard-tree')].every(tree=>{const rect=tree.getBoundingClientRect();return rect.left>=bounds.left-1 && rect.right<=bounds.right+1 && rect.top>=bounds.top-1 && rect.bottom<=bounds.bottom+1;});})()`),'Fit includes the whole joint garden and stops further zooming out');
      await capture('joint-family-'+width);
    }
    await evaluate(`(() => {
      const state = JSON.parse(localStorage.getItem('infinitree-garden-v1'));
      state.jointFamilies[0].name = 'LongJointFamilyName'.repeat(7);
      state.trees[0].name = 'LongFirstFamily'.repeat(10);
      state.trees[1].name = 'LongSecondFamily'.repeat(10);
      state.houses = state.trees.slice(0,2).map((tree,index)=>({id:'joint-home-'+index,treeId:tree.id,name:'LongHouseholdName'.repeat(8),location:'City'.repeat(40)}));
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state))); location.reload();
    })()`);
    await pause(700);
    for (const width of [1440,390,320]) {
      await viewport(width,1100);
      assert(await evaluate(`(() => {
        const group = document.querySelector('.joint-family');
        return group.scrollWidth <= group.clientWidth + 1 && [...group.querySelectorAll('.neighborhood-plot,.orchard-tree,.house-marker')].every(node=>node.scrollWidth <= node.clientWidth + 1);
      })()`),width+' long names and houses fit their joint-family columns');
    }
    console.log('Joint family UI',checks,'reload, four device widths, and long-name/home checks passed.');
  } finally {
    await evaluate(`localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(original) + ")"}; location.reload()`);
    await pause(700);
  }
}
