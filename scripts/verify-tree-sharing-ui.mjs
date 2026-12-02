import assert from 'node:assert/strict';

export async function verifyTreeSharingUI({evaluate,viewport,capture,pause,send,url}) {
  const origin = url || 'http://localhost:4174';
  const suffix = Date.now();
  const password = 'Tree-sharing-preview-2026';
  const first = {name:'First cousin',email:'first-'+suffix+'@example.test'}, second = {name:'Second cousin',email:'second-'+suffix+'@example.test'};
  const localBefore = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const request = async (account,route,body) => {
    const response = await fetch(origin+'/api/'+route,{method:body === undefined ? 'GET' : 'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:account.cookie || '','X-CSRF-Token':account.csrf || ''},body:body === undefined ? undefined : JSON.stringify(body)});
    const result = await response.json();
    assert(response.ok,JSON.stringify(result));
    if (response.headers.get('set-cookie')) account.cookie = response.headers.get('set-cookie').split(';')[0];
    if (result.csrf) account.csrf = result.csrf;
    return result;
  };
  for (const account of [first,second]) {
    await request(account,'register',{name:account.name,email:account.email,password});
    account.familyId = (await request(account,'families',{name:account.name+' family',people:[{id:'parent',name:account.name},{id:'child',name:account.name+' child'},{id:'hidden',name:'Not shared '+account.name}],links:[{from:'parent',to:'child',type:'parent',kind:'step'},{from:'parent',to:'hidden',type:'partner'}],consent:true})).id;
  }
  const waitFor = async expression => {
    for (let attempt=0; attempt<50; attempt++) { if (await evaluate(expression)) return; await pause(100); }
    throw new Error('Tree sharing UI timeout: '+expression+'; '+await evaluate(`document.querySelector('#circleNotice')?.textContent`));
  };
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fill = (name,values) => evaluate(`(() => {const form=document.querySelector('[data-circle-form="${name}"]'); if(form.closest('details'))form.closest('details').open=true; for(const [key,value] of Object.entries(${JSON.stringify(values)})){if(typeof value==='boolean')form.elements[key].checked=value;else form.elements[key].value=value;} form.requestSubmit();})()`);
  const login = async account => {
    await waitFor(`!!document.querySelector('[data-circle-form="auth"]')`);
    if (await evaluate(`!!document.querySelector('[data-circle-form="auth"] [name="name"]')`)) await click('[data-circle-action="auth-mode"]');
    await fill('auth',{email:account.email,password});
    await waitFor(`!!document.querySelector('.circle-account')`);
  };
  const logout = async () => { await click('[data-circle-action="logout"]'); await waitFor(`!!document.querySelector('[data-circle-form="auth"]')`); };
  const select = async ids => evaluate(`(() => {for(const input of document.querySelectorAll('[name="person"]')){input.checked=${JSON.stringify(ids)}.includes(input.value);input.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  const shares = () => click('[data-circle-action="view"][data-value="shares"]');
  await viewport(1440,1100);
  await login(first);
  await click('[data-circle-action="view"][data-value="tree"]');
  await shares();
  assert.equal(await evaluate(`document.querySelectorAll('[name="person"]:checked').length`),0);
  await select(['parent','child']);
  assert.equal(await evaluate(`document.querySelector('#treeShareCount').textContent`),'2 people and 1 connections selected');
  await fill('tree-share-create',{email:second.email,relationship:'Cousins with separate families',consent:true});
  await waitFor(`!!document.querySelector('#treeShareLink')`);
  const invitation = await evaluate(`document.querySelector('#treeShareLink').value`);
  await capture('tree-share-invitation');
  const forward = (await request(first,'tree-shares')).outgoing[0];
  await logout();
  assert.equal(await evaluate(`!!document.querySelector('#treeShareLink')`),false);
  await send('Page.navigate',{url:invitation}); await pause(800);
  await login(second);
  await waitFor(`!!document.querySelector('[data-circle-form="tree-share-preview"]')`);
  await fill('tree-share-preview',{invitation});
  await waitFor(`!!document.querySelector('[data-circle-form="tree-share-accept"]')`);
  assert.equal(await evaluate(`document.querySelector('[data-circle-form="tree-share-accept"]').closest('.invite-preview').textContent.includes('First cousin child')`),false);
  await fill('tree-share-accept',{confirm:true});
  await waitFor(`document.querySelector('#circleNotice')?.textContent.startsWith('Request sent.')`);
  assert.equal(await evaluate(`!!document.querySelector('[data-circle-action="tree-share-open"]')`),false);
  await logout(); await login(first); await shares();
  await evaluate(`window.confirm=()=>true`);
  await click('[data-circle-action="tree-share-approve"]');
  await waitFor(`!!document.querySelector('.tree-share-row')?.textContent.includes('View access active')`);
  await logout(); await login(second); await shares();
  await click('[data-circle-action="tree-share-open"]');
  await waitFor(`!!document.querySelector('#sharedTreeDetail')`);
  assert.equal(await evaluate(`document.querySelectorAll('#sharedTreeDetail .circle-person').length`),2);
  assert.equal(await evaluate(`document.querySelector('#sharedTreeDetail').textContent.includes('Not shared')`),false);
  assert.equal(await evaluate(`document.querySelector('#sharedTreeDetail').textContent.includes('step parent')`),true);
  for (const width of [1440,390,320]) {
    await viewport(width,1000);
    assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.community-card')].every(card=>card.scrollWidth<=card.clientWidth+1)`),true,'Tree sharing fits '+width);
    await evaluate(`document.querySelector('#sharedTreeDetail').scrollIntoView({block:'start'})`);
    await capture('shared-cousin-tree-'+width);
  }
  await click('[data-circle-action="tree-share-back"]');
  assert.equal(await evaluate(`!!document.querySelector('[data-circle-form="tree-share-create"] [name="email"]')`),false);
  await select(['parent']);
  await fill('tree-share-create',{consent:true});
  await waitFor(`!!document.querySelector('#treeShareLink')`);
  const reverseLink = await evaluate(`document.querySelector('#treeShareLink').value`);
  const reverse = (await request(second,'tree-shares')).outgoing[0];
  await logout(); await login(first); await shares();
  await fill('tree-share-preview',{invitation:reverseLink});
  await waitFor(`!!document.querySelector('[data-circle-form="tree-share-accept"]')`);
  await fill('tree-share-accept',{confirm:true});
  await waitFor(`document.querySelector('#circleNotice')?.textContent.startsWith('Request sent.')`);
  await request(second,'tree-shares/'+reverse.id+'/approve',{confirm:true});
  await click('[data-circle-action="refresh"]');
  await waitFor(`!!document.querySelector('[data-circle-action="tree-share-open"]')`);
  await click('[data-circle-action="tree-share-open"]');
  await waitFor(`!!document.querySelector('#sharedTreeDetail')`);
  assert.equal(await evaluate(`document.querySelectorAll('#sharedTreeDetail .circle-person').length`),1);
  await click('[data-circle-action="tree-share-revoke"][data-value="'+forward.id+'"]');
  await waitFor(`document.querySelector('#circleNotice')?.textContent==='This sharing permission has ended.'`);
  assert.equal(await evaluate(`!!document.querySelector('[data-circle-action="tree-share-open"][data-value="${reverse.id}"]')`),true);
  await logout(); await login(second); await shares();
  assert.equal(await evaluate(`!!document.querySelector('[data-circle-action="tree-share-open"][data-value="${forward.id}"]')`),false);
  assert.equal(await evaluate(`!!document.querySelector('[data-circle-action="tree-share-revoke"][data-value="${reverse.id}"]')`),true);
  await logout();
  assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),localBefore);
  console.log('Cousin sharing UI: selected people, invitation preview, acceptance, owner approval, private read-only tree, reciprocal sharing, independent revocation, logout clearing, unchanged garden and 320/390/1440px layouts passed.');
}
