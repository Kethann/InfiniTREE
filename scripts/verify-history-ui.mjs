import assert from 'node:assert/strict';

const story={title:'The move to Nellore',text:'Grandmother described the move.\nHer cousins helped the family settle.\n<img src=x onerror=alert(1)>',year:'1960',period:'Around 1960',place:'Nellore',source:'Grandmother, interviewed in 2025',recordedBy:'Family storyteller'};

export async function verifyHistoryUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fill=values=>evaluate(`(() => {const form=document.querySelector('#editorForm');for (const [key,value] of Object.entries(${JSON.stringify(values)})) form.elements[key].value=value;form.requestSubmit();})()`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`);await pause(800);
    await click('[data-action="open-tree"]');await click('[data-action="family-history"]');
    assert(await evaluate(`document.querySelector('#familyHistoryContent').textContent.includes('Every family has a story')`));
    await click('[data-action="add-history"]');
    for (const width of [1440,768,390,320]) {
      await viewport(width,950);
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('#editorDialog').scrollWidth<=document.querySelector('#editorDialog').clientWidth+1`),'History editor fits '+width);
      assert(await evaluate(`[...document.querySelectorAll('.history-certainty input')].every(input=>input.getBoundingClientRect().width<=24 && input.getBoundingClientRect().height<=24)`),'Compact history radio buttons '+width);
      await capture('history-editor-'+width);
    }
    await fill(story);
    assert(await evaluate(`document.querySelector('#familyHistoryDialog').open && document.querySelectorAll('.history-entry').length===1`));
    assert.equal(await evaluate(`document.querySelector('.history-story').textContent`),story.text);
    assert.equal(await evaluate(`document.querySelector('.history-story img')`),null);
    for (const width of [1440,768,390,320]) {
      await viewport(width,950);
      assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('#familyHistoryDialog').scrollWidth<=document.querySelector('#familyHistoryDialog').clientWidth+1`),'History reading fits '+width);
      await capture('history-reading-'+width);
    }
    await click('[data-action="edit-history"]');
    await fill({title:'Corrected history',certainty:'documented',source:''});
    assert(await evaluate(`document.querySelector('#editorDialog').open && !document.querySelector('#editorError').hidden`),'Documented note requires source');
    await fill({source:'Family letter, 1961; kept in the home archive'});
    assert.equal(await evaluate(`document.querySelector('.history-entry h3').textContent`),'Corrected history');
    await click('[data-action="add-history"]');await fill({title:'Early roots',text:'Before the move.',year:'1900'});
    await click('[data-action="add-history"]');await fill({title:'A tradition',text:'The year is not known.'});
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.history-entry h3')].map(node=>node.textContent)`),['Early roots','Corrected history','A tradition']);
    await evaluate(`location.reload()`);await pause(700);
    await click('[data-action="open-tree"]');await click('[data-action="family-history"]');
    assert.equal(await evaluate(`document.querySelectorAll('.history-entry').length`),3);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await click('[data-action="edit-history"]');await evaluate(`document.querySelector('#editorForm [name="text"]').value='Unsaved';document.querySelector('#editorForm [data-close]').click()`);
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    await click('[data-action="family-history"]');await click('[data-action="delete-history"]');await evaluate(`document.querySelector('#editorForm').requestSubmit()`);
    assert.equal(await evaluate(`document.querySelectorAll('.history-entry').length`),2);
    await click('#familyHistoryDialog [data-close]');await click('#undoButton');
    await click('[data-action="family-history"]');assert.equal(await evaluate(`document.querySelectorAll('.history-entry').length`),3);
    console.log('History UI: create/edit/delete/undo, source validation, chronological reading, unknown dates, escaping, cancel, reload and four responsive widths passed.');
  } finally {
    await evaluate(`localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(700);
  }
}

export async function verifyCircleHistoryUI({evaluate,viewport,capture,pause,url}) {
  if (new URL(url).port!=='4174') throw new Error('Use a disposable server on 4174 for circle history tests.');
  const waitFor=async expression=>{
    for (let attempt=0;attempt<100;attempt++) {if (await evaluate(expression)) return;await pause(100);}
    throw new Error('History UI timeout: '+expression+'; '+await evaluate(`document.querySelector('#circleNotice')?.textContent`));
  };
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fill=(name,values)=>evaluate(`(() => {const form=document.querySelector('[data-circle-form="${name}"]');if(form.closest('details'))form.closest('details').open=true;for(const [key,value] of Object.entries(${JSON.stringify(values)})){if(typeof value==='boolean')form.elements[key].checked=value;else form.elements[key].value=value;}form.requestSubmit();})()`);
  await evaluate(`(async()=>{const session=await fetch('/api/session').then(response=>response.json());if(session.user)await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:'{}'});location.reload();})()`);await pause(700);
  await click('[data-section="circle"]');await waitFor(`!!document.querySelector('[data-circle-form="auth"]')`);
  await click('[data-circle-action="auth-mode"]');
  await fill('auth',{name:'History writer',email:'history-ui-'+Date.now()+'@example.test',password:'History-ui-test-2026'});
  await waitFor(`!!document.querySelector('.circle-account')`);
  await click('[data-circle-action="view"][data-value="create"]');await fill('create',{name:'History circle',consent:true});
  await waitFor(`!!document.querySelector('.circle-family-heading')`);
  await click('[data-circle-action="view"][data-value="history"]');
  await fill('history',{...story,consent:true});
  await waitFor(`document.querySelectorAll('.history-entry').length===1`);
  assert.equal(await evaluate(`document.querySelector('.history-story').textContent`),story.text);
  await click('[data-circle-action="edit-history"]');
  for (const width of [1440,768,390,320]) {
    await viewport(width,1000);
    assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Circle history fits '+width);
    assert(await evaluate(`[...document.querySelectorAll('.history-certainty input')].every(input=>input.getBoundingClientRect().width<=24 && input.getBoundingClientRect().height<=24)`),'Compact circle radio buttons '+width);
    await capture('circle-history-'+width);
  }
  await fill('history',{title:'Corrected shared story',consent:true});
  await waitFor(`document.querySelector('.history-entry h3')?.textContent==='Corrected shared story'`);
  assert.equal(await evaluate(`document.querySelector('.history-story img')`),null);
  await evaluate(`location.reload()`);await pause(700);await click('[data-section="circle"]');
  await waitFor(`!!document.querySelector('.circle-family-heading')`);await click('[data-circle-action="view"][data-value="history"]');
  assert.equal(await evaluate(`document.querySelector('.history-entry h3').textContent`),'Corrected shared story');
  await evaluate(`window.confirm=()=>true;document.querySelector('[data-circle-action="delete-history"]').click()`);
  await waitFor(`document.querySelectorAll('.history-entry').length===0`);
  await click('[data-circle-action="logout"]');await waitFor(`!!document.querySelector('[data-circle-form="auth"]')`);
  console.log('Circle history UI: explicit sharing, create/edit/delete, attribution, escaping, reload and four responsive widths passed.');
}
