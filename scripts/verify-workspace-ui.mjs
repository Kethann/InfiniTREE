import assert from 'node:assert/strict';

export async function verifyWorkspaceUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`(() => {
      const state = GardenData.validate(GardenData.sample());
      const today = new Date();
      const date = today.getFullYear() + '-' + String(today.getMonth()+1).padStart(2,'0') + '-' + String(today.getDate()).padStart(2,'0');
      state.community.gatherings = [
        {id:'past',title:'A family memory',date:'2000-01-01'},
        {id:'future',title:'Family reunion',date:'2099-05-16'},
        {id:'cancelled',title:'Cancelled lunch',date:'2099-06-01',status:'cancelled'},
        {id:'today',title:'Today together',date},
        {id:'other',title:'Another family occasion',date:'2099-07-01',treeId:state.trees[1].id}
      ].map(event => ({treeId:state.trees[0].id,...event,rsvp:''}));
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state))); location.reload();
    })()`);
    await pause(700);
    await viewport(390,1100);
    const checks = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => $(selector).click();
      const checks = {};
      click('#sharingGuideButton');
      checks.sharingGuide = $('#sharingGuideDialog').open && $('#sharingGuideDialog').textContent.includes('Anyone using this browser profile');
      click('#sharingGuideDialog [data-close]');
      checks.guideCloses = !$('#sharingGuideDialog').open;
      checks.realTotals = $('.garden-stats').textContent.includes('6People7Connections0Homes');
      click('[data-section="updates"]'); click('#addTreeButton');
      checks.memoryAction = document.activeElement.id === 'postText';
      click('[data-section="inbox"]'); click('#addTreeButton');
      checks.draftAction = $('#editorDialog').open && !!$('#editorForm').elements.personId;
      click('#editorDialog [data-close]');
      click('[data-section="gatherings"]'); click('#addTreeButton');
      checks.occasionAction = $('#editorDialog').open && !!$('#editorForm').elements.date;
      click('#editorDialog [data-close]');
      checks.mobileActionLabel = getComputedStyle($('#addTreeButton')).fontSize !== '0px' && $('#addTreeButton').textContent.includes('New occasion');
      checks.initialOrder = [...document.querySelectorAll('.occasion-card h2')].map(node=>node.textContent).join('|') === 'Today together|Family reunion|Another family occasion|A family memory|Cancelled lunch';
      click('[data-action="filter-occasions"][data-value="past"]');
      checks.pastFilter = document.querySelectorAll('.occasion-card').length === 1 && $('.occasion-card h2').textContent === 'A family memory';
      checks.filterFocus = document.activeElement.dataset.value === 'past';
      click('[data-action="filter-occasions"][data-value="cancelled"]');
      checks.cancelledFilter = document.querySelectorAll('.occasion-card').length === 1 && [...document.querySelectorAll('[data-action="rsvp"]')].every(button => button.disabled);
      const state = JSON.parse(localStorage.getItem('infinitree-garden-v1'));
      $('#familySelect').value = state.trees[1].id; $('#familySelect').dispatchEvent(new Event('change'));
      checks.filteredEmptyState = document.querySelectorAll('.occasion-card').length === 0 && $('#communityPanel').textContent.includes('No cancelled occasions');
      click('[data-action="filter-occasions"][data-value="upcoming"]');
      checks.familyScope = document.querySelectorAll('.occasion-card').length === 1 && $('.occasion-card h2').textContent === 'Another family occasion';
      click('[data-action="filter-occasions"][data-value="past"]');
      click('#addTreeButton');
      const form = $('#editorForm'); form.elements.title.value = 'A new occasion'; form.elements.date.value = '2099-08-01'; form.requestSubmit();
      checks.savedVisible = !$('#editorDialog').open && $('[data-action="filter-occasions"][data-value="all"]').getAttribute('aria-pressed') === 'true' && [...document.querySelectorAll('.occasion-card h2')].some(node=>node.textContent === 'A new occasion');
      $('#familySelect').value = ''; $('#familySelect').dispatchEvent(new Event('change'));
      window.scrollTo(0,0);
      return checks;
    })()`);
    for (const [name,passed] of Object.entries(checks)) assert(passed,name);
    await capture('professional-occasions-mobile');
    await viewport(1440,1100);
    await capture('professional-occasions');
    await evaluate(`document.querySelector('#sharingGuideButton').click()`);
    await viewport(390,1100);
    await capture('professional-sharing');
    await evaluate(`document.querySelector('#sharingGuideDialog [data-close]').click()`);
    console.log('Workspace UI: ' + Object.keys(checks).length + ' checks passed.');
  } finally {
    await evaluate(`localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(original) + ")"}; location.reload()`);
    await pause(700);
  }
}
