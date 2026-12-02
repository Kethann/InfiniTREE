import assert from 'node:assert/strict';

export async function verifyTimelineUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`(() => {
      const state = GardenData.validate(GardenData.sample());
      state.people[0].birthYear='about 1943'; state.people[1].birthYear='1948';
      state.people[3].birthYear='2005';
      state.people[5].birthYear='';
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(state)); location.reload();
    })()`);
    await pause(700);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    const checks = await evaluate(`(() => {
      const $=selector=>document.querySelector(selector);
      const click=selector=>$(selector).click();
      click('[data-garden-view="timeline"]');
      click('[data-action="timeline-content"][data-value="people"]');
      const checks = {terrain:!!$('.timeline-terrain'),people:document.querySelectorAll('.timeline-person').length===6};
      checks.sameDecade = $('.timeline-person[data-value="p1"]').style.top === $('.timeline-person[data-value="p2"]').style.top;
      checks.approximate = $('.timeline-person[data-value="p1"]').textContent.includes('Approximate');
      checks.unknown = $('.undated-terrace').textContent.includes('Not placed in time');
      checks.dateReview = $('.timeline-warning').textContent.includes('Records have not been changed');
      const start = $('#treeCanvas').style.transform;
      $('#timelineBand').value='1990'; $('#timelineBand').dispatchEvent(new Event('change'));
      checks.jump = $('#treeCanvas').style.transform !== start;
      click('[data-action="timeline-latest"]'); checks.latestSkipsUnknown = $('#timelineBand').value==='2000';
      $('#timelinePerson').value='p3'; $('#timelinePerson').dispatchEvent(new Event('change'));
      checks.selectedConnections = !!$('.timeline-selected') && document.querySelectorAll('.timeline-parent-link').length===3;
      click('[data-action="timeline-person"][data-value="p3"]'); checks.profile = $('#profileDialog').open && $('#profileContent').textContent.includes('Suresh');
      click('#profileDialog [data-close]');
      $('#timelineGrouping').value='generation'; $('#timelineGrouping').dispatchEvent(new Event('change'));
      checks.generations = !!$('.timeline-terrace[data-band="3"]') && !$('.undated-terrace');
      const state = JSON.parse(localStorage.getItem('infinitree-garden-v1'));
      $('#familySelect').value=state.trees[0].id; $('#familySelect').dispatchEvent(new Event('change'));
      checks.familyFilter = document.querySelectorAll('.timeline-person').length===5 && !$('#timelineTools').hidden;
      $('#familySelect').value=''; $('#familySelect').dispatchEvent(new Event('change'));
      $('#timelineGrouping').value='decade'; $('#timelineGrouping').dispatchEvent(new Event('change'));
      return checks;
    })()`);
    for (const [name,passed] of Object.entries(checks)) assert(passed,name);
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Timeline exploration is read-only');
    for (const width of [1440,820,390,320]) {
      await viewport(width,1100);
      await evaluate(`document.querySelector('[data-action="timeline-top"]').click(); document.querySelector('#garden').scrollIntoView({block:'start'})`);
      assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('#timelineTools').scrollWidth <= document.querySelector('#timelineTools').clientWidth+1`),width+' timeline page bounds');
      await capture('hillside-'+width);
      await evaluate(`document.querySelector('#timelineBand').value='1940'; document.querySelector('#timelineBand').dispatchEvent(new Event('change'))`);
      await capture('hillside-terrace-'+width);
      assert(await evaluate(`(() => {
        const cards=[...document.querySelectorAll('.timeline-person')];
        return cards.every(card=>card.scrollHeight <= card.clientHeight+1 && card.scrollWidth <= card.clientWidth+1) && cards.every((card,index)=>cards.slice(index+1).every(other=>{
          const first=card.getBoundingClientRect(), second=other.getBoundingClientRect();
          return first.right<=second.left || second.right<=first.left || first.bottom<=second.top || second.bottom<=first.top;
        }));
      })()`),width+' non-overlapping readable cards');
    }
    const added = await evaluate(`(() => {
      const $=selector=>document.querySelector(selector);
      $('[data-action="timeline-person"][data-value="p5"]').click(); $('[data-action="relative"][data-value="child:p5"]').click();
      const form=$('#editorForm'); form.elements.name.value='Next generation'; form.elements.birthYear.value='2026'; form.requestSubmit();
      return !$('#editorDialog').open && !!document.querySelector('.timeline-terrace[data-band="2020"]') && document.querySelectorAll('.timeline-person').length===6;
    })()`);
    assert(added,'Adding a dated child extends the timeline and retains the chosen family scope');
    await evaluate(`document.querySelector('#undoButton').click()`);
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Undo restores the pre-growth garden');
    await evaluate(`document.querySelector('[data-garden-view="garden"]').click(); document.querySelector('#gardenButton').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('.orchard-tree').length`),2,'Returning to the illustrated garden');
    console.log('Hillside UI',checks,'four viewport widths, same-height terraces, no card overlap, profile actions, extension and Undo passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"}; location.reload()`);
    await pause(700);
  }
}
