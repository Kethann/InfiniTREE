import assert from 'node:assert/strict';
import { relationshipFixture } from './relationship-fixture.mjs';

export async function verifyRelationshipsUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(relationshipFixture)}))); location.reload()`);
    await pause(700);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await viewport(1440,1200);
    const checks = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => { if (!$(selector)) throw new Error('Missing ' + selector); $(selector).click(); };
      click('[data-action="open-tree"][data-value="family-a"]');
      $('#relationshipFocus').value = 'focus'; $('#relationshipFocus').dispatchEvent(new Event('change'));
      const checks = {focus:!!$('.kinship-focus'), cousinAcrossTrees:!!$('.person-card[data-value="cousin"]')};
      click('[data-action="filter-relatives"][data-value="cousin"]');
      checks.cousinFilter = document.querySelectorAll('.relative-chip').length === 1 && $('.relative-chip').textContent.includes('First cousin');
      click('[data-action="trace-relative"][data-value="cousin"]');
      checks.proof = $('.relationship-proof').textContent.includes('Lakshmi') && $('.relationship-proof').textContent.includes('Suresh') && document.querySelectorAll('.proof-path').length === 2;
      checks.highlight = document.querySelectorAll('.kinship-wire').length > 0;
      checks.sameGeneration = $('.person-card[data-value="cousin"]').style.top === $('.person-card[data-value="focus"]').style.top;
      click('[data-action="filter-relatives"][data-value="sibling"]');
      checks.siblings = document.querySelectorAll('.relative-chip').length === 2;
      click('[data-action="trace-relative"][data-value="possible"]');
      checks.uncertain = $('.relationship-proof').textContent.includes('unconfirmed');
      click('[data-action="trace-relative"][data-value="sibling"]');
      checks.adoptive = $('.relationship-proof').textContent.includes('adoptive parent of');
      click('[data-action="filter-relatives"][data-value="child"]');
      checks.empty = $('#relationshipDetails').textContent.includes('No matching relationship');
      click('[data-action="filter-relatives"][data-value="cousin"]');
      click('[data-action="trace-relative"][data-value="cousin"]');
      return checks;
    })()`);
    Object.entries(checks).forEach(([name,passed]) => assert.equal(passed,true,name));
    for (const width of [1440,820,600,390,320]) {
      await viewport(width,1200);
      const failures = await evaluate(`(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth) issues.push('Page overflow');
        for (const selector of ['#relationshipTools','#relationshipDetails','.person-card']) for (const element of document.querySelectorAll(selector)) {
          if (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1) issues.push(selector + ' content overflow');
        }
        return issues;
      })()`);
      assert.deepEqual(failures,[],width+' relationships layout');
      await evaluate(`document.querySelector('#resetView').click()`);
      await capture('relationships-'+width);
      await evaluate(`document.querySelector('#relationshipDetails').scrollIntoView({block:'start'})`);
      await capture('relationship-path-'+width);
      await evaluate(`document.querySelector('[data-action="family-view"][data-value="list"]').click(); document.querySelector('#familyPeopleList').scrollIntoView({block:'start'})`);
      const listChecks = await evaluate(`(() => {
        const directory = document.querySelector('#familyPeopleList');
        return {
          visible:!directory.hidden && document.querySelector('#garden').hidden,
          filtered:directory.querySelectorAll('.directory-person').length === 2,
          crossFamily:directory.textContent.includes('Anu') && directory.textContent.includes('First cousin of Kethan'),
          noOverflow:document.documentElement.scrollWidth <= innerWidth && [...directory.querySelectorAll('.directory-person')].every(card=>card.scrollWidth <= card.clientWidth + 1)
        };
      })()`);
      for (const [name,passed] of Object.entries(listChecks)) assert(passed,width+' list '+name);
      await capture('relationship-list-'+width);
      await evaluate(`document.querySelector('[data-action="family-view"][data-value="tree"]').click()`);
    }
    const usability = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => $(selector).click();
      click('[data-action="family-view"][data-value="list"]');
      click('[data-action="explain-relative"][data-value="cousin"]');
      const checks = {plainExplanation:$('.relationship-sentence').textContent.includes('Anu is Kethan’s first cousin'),proofFocused:document.activeElement.classList.contains('relationship-proof')};
      click('[data-action="filter-relatives"][data-value="grandparent"]');
      checks.mobileFilter = $('#familyPeopleList').querySelectorAll('.directory-person').length === 3 && document.activeElement.dataset.value === 'grandparent';
      click('[data-action="profile"][data-value="focus"]');
      click('[data-action="relative"][data-value="child:focus"]');
      checks.simpleForm = !$('.person-extra').open && $('#editorForm').elements.name.required && !!$('#editorForm').elements.kind;
      $('.person-extra').open = true;
      checks.optionalFields = !!$('#editorForm').elements.currentLocation;
      click('#editorDialog [data-close]');
      click('[data-action="center-focus"]');
      checks.returnToDiagram = !$('#garden').hidden && $('#familyPeopleList').hidden && document.activeElement.id === 'garden';
      return checks;
    })()`);
    for (const [name,passed] of Object.entries(usability)) assert(passed,name);
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Relationship exploration is read-only');
    await evaluate(`document.querySelector('[data-action="clear-relatives"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#relationshipDetails').hidden`),true);
    const existingLink = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => $(selector).click();
      click('[data-mode="connect"]');
      click('[data-action="person"][data-value="mother"]'); click('[data-action="person"][data-value="cousin"]');
      click('[data-action="link-editor"]');
      const form = $('#editorForm'); form.elements.kind.value = 'step'; form.elements.kind.dispatchEvent(new Event('input',{bubbles:true}));
      const preview = $('#linkPreview').textContent.includes('step parent of');
      form.requestSubmit();
      const saved = JSON.parse(localStorage.getItem('infinitree-garden-v1')).links.some(link=>link.from === 'mother' && link.to === 'cousin' && link.kind === 'step');
      click('#undoButton');
      return preview && saved && !$('#editorDialog').open;
    })()`);
    assert(existingLink,'Existing-person step-parent preview and save');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Undo restores the original relationships');
    console.log('Relationship UI',checks,usability,'and diagram/list checks at five responsive widths passed');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"}; location.reload()`);
    await pause(700);
  }
}
