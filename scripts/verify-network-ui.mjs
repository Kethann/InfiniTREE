import assert from 'node:assert/strict';
import { relationshipFixture } from './relationship-fixture.mjs';

export async function verifyLocalMapUI({evaluate,viewport,capture,pause}) {
  const original=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(${JSON.stringify(relationshipFixture)})));location.reload()`); await pause(700);
    const before=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    await viewport(1440,1100);
    await evaluate(`document.querySelector('[data-action="relationship-map"]').click();document.querySelector('[data-map-action="focus"][data-value="focus"]').click();document.querySelector('[data-map-action="paths"][data-value="cousin"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#relationshipMapDialog').open && document.querySelectorAll('.map-proof article').length===2`),true);
    await capture('relationship-two-paths');
    await evaluate(`document.querySelector('[data-map-action="people"]').click();document.querySelector('.map-heading').scrollIntoView({block:'start'})`);
    for(const width of [1440,390,320]) {
      await viewport(width,1000);
      assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('#relationshipMapDialog').scrollWidth<=document.querySelector('#relationshipMapDialog').clientWidth+1`),true,'Map fits '+width);
      assert.equal(await evaluate(`(()=>{const cards=[...document.querySelectorAll('.map-person')].map(card=>card.getBoundingClientRect());return cards.every((first,index)=>cards.slice(index+1).every(second=>first.right<=second.left||second.right<=first.left||first.bottom<=second.top||second.bottom<=first.top));})()`),true,'No person overlap');
      await capture('relationship-formation-'+width);
    }
    const beforeFocus=await evaluate(`document.querySelector('[data-map-action="focus"][data-value="cousin"]').style.left`);
    await evaluate(`document.querySelector('[data-map-action="focus"][data-value="cousin"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.map-focus').dataset.value`),'cousin');
    assert.notEqual(await evaluate(`document.querySelector('.map-focus').style.left`),beforeFocus,'Formation reorders around the new focus');
    await evaluate(`document.querySelector('[data-map-action="families"]').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('.map-family').length===2 && document.querySelectorAll('.map-family-connection').length>0`),true);
    await capture('relationship-outer-families');
    await evaluate(`document.querySelector('[data-map-action="family"][data-value="family-b"]').click();const input=document.querySelector('.map-search');input.value='Kethan';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.map-search-results button').click()`);
    assert.equal(await evaluate(`document.querySelector('.map-focus').dataset.value`),'focus');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before);
    console.log('Local relationship map: person-centered formation, two cousin paths, family overview, search, no overlapping cards, three widths and unchanged records passed.');
  } finally { await evaluate(`localStorage.${original===null?"removeItem('infinitree-garden-v1')":"setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(700); }
}

export async function verifyNetworkUI({evaluate,viewport,capture,pause,url}) {
  const origin=url||'http://localhost:4174', suffix=Date.now(), password='Network-test-password-2026';
  const owner={name:'Network owner',email:'map-owner-'+suffix+'@example.test'}, viewer={name:'Network cousin',email:'map-cousin-'+suffix+'@example.test'};
  const request=async(account,route,body,method='POST')=>{
    const response=await fetch(origin+'/api/'+route,{method:body===undefined?'GET':method,headers:{Origin:origin,Cookie:account.cookie||'','Content-Type':'application/json','X-CSRF-Token':account.csrf||''},body:body===undefined?undefined:JSON.stringify(body)});
    const result=await response.json();assert(response.ok,JSON.stringify(result));if(response.headers.get('set-cookie'))account.cookie=response.headers.get('set-cookie').split(';')[0];if(result.csrf)account.csrf=result.csrf;return result;
  };
  for(const account of [owner,viewer])await request(account,'register',{...account,password});
  const people=relationshipFixture.people.filter(person=>!['unknown','possible','outsider','partner','aunt'].includes(person.id)).map(({id,name})=>({id,name}));
  const ids=new Set(people.map(person=>person.id));
  const links=relationshipFixture.links.filter(link=>ids.has(link.from)&&ids.has(link.to));
  const first=(await request(owner,'families',{name:'Shared ancestral tree',people,links,personId:'focus',consent:true})).id;
  const second=(await request(viewer,'families',{name:'Cousin household',people:[{id:'self',name:'Anu'}],links:[],personId:'self',consent:true})).id;
  const invite=await request(owner,'families/'+first+'/tree-shares',{email:viewer.email,scope:'family',futureConsent:true,recipientPersonId:'cousin',consent:true});
  await request(viewer,'tree-shares/accept',{token:new URLSearchParams(new URL(invite.url).hash.slice(1)).get('tree-share'),confirm:true,identityConfirm:true});
  await request(owner,'tree-shares/'+invite.id+'/approve',{confirm:true});
  const waitFor=async expression=>{for(let index=0;index<140;index++){if(await evaluate(expression))return;await pause(100);}throw new Error('Network UI timeout: '+expression+'; '+await evaluate(`document.querySelector('#circleNotice')?.textContent+' / '+document.querySelector('#networkStatus')?.textContent`));};
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fill=(name,values)=>evaluate(`(()=>{const form=document.querySelector('[data-circle-form="${name}"]');if(form.closest('details'))form.closest('details').open=true;for(const [key,value]of Object.entries(${JSON.stringify(values)})){if(typeof value==='boolean')form.elements[key].checked=value;else form.elements[key].value=value;}form.requestSubmit();})()`);
  const login=async account=>{await waitFor(`!!document.querySelector('[data-circle-form="auth"]')`);if(await evaluate(`!!document.querySelector('[data-circle-form="auth"] [name="name"]')`))await click('[data-circle-action="auth-mode"]');await fill('auth',{email:account.email,password});await waitFor(`!!document.querySelector('.circle-account')`);};
  await viewport(1440,1100);await login(viewer);await click('[data-circle-action="view"][data-value="network"]');
  await waitFor(`!!document.querySelector('#networkMap .map-focus')`);
  assert.equal(await evaluate(`document.querySelector('.map-focus strong').textContent`),'Anu');
  const target=await evaluate(`[...document.querySelectorAll('.map-relative-list>div')].find(row=>row.querySelector('strong').textContent==='Kethan').querySelector('button').dataset.value`);
  await click('[data-map-action="paths"][data-value='+JSON.stringify(target)+']');
  assert.equal(await evaluate(`document.querySelectorAll('.map-proof article').length`),2);
  await request(owner,'families/'+first+'/tree-records',{name:'New permitted child',personId:'focus',relation:'child',consent:true});
  await waitFor(`document.querySelector('#networkMap')?.textContent.includes('New permitted child')`);
  const link=(await request(owner,'families/'+first)).links.find(link=>link.from==='grandpa'&&link.to==='mother');
  await request(owner,'families/'+first+'/tree-links/'+link.id,{},'DELETE');
  await waitFor(`document.querySelectorAll('.map-proof article').length===1`);
  for(const width of [1440,390,320]) {await viewport(width,1000);assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.community-card')].every(card=>card.scrollWidth<=card.clientWidth+1)`),true);await capture('live-network-'+width);}
  await request(owner,'tree-shares/'+invite.id+'/revoke',{});
  await waitFor(`!document.querySelector('#networkMap')?.textContent.includes('New permitted child') && document.querySelectorAll('#networkMap .map-person').length===1`);
  await click('[data-circle-action="logout"]');await login(owner);await click('[data-circle-action="view"][data-value="tree"]');
  await fill('tree-record',{name:'Added through shared tree form',relation:'child',personId:'focus',kind:'adoptive',consent:true});
  await waitFor(`document.querySelector('#circleNotice')?.textContent.startsWith('Person added.')`);
  assert((await request(owner,'families/'+first)).people.some(person=>person.name==='Added through shared tree form'));
  const connection=(await request(owner,'families/'+first)).links.find(link=>link.from==='mother' && link.to==='focus');
  await click('[data-circle-action="edit-tree-link"][data-value="'+connection.id+'"]');
  await fill('tree-link-details',{description:'Circle-only source: family register page 4.',consent:true});
  await waitFor(`document.querySelector('#circleNotice')?.textContent.includes('Relationship details saved')`);
  assert.equal((await request(owner,'families/'+first)).links.find(link=>link.id===connection.id).description,'Circle-only source: family register page 4.');
  await click('[data-circle-action="view"][data-value="network"]');
  await waitFor(`!!document.querySelector('#networkMap .map-focus')`);
  assert.equal(await evaluate(`JSON.stringify(document.querySelector('#networkMap').textContent).includes('source: family register')`),false,'Notes are revealed in their proof, not dumped into the whole map');
  await click('[data-circle-action="view"][data-value="shares"]');
  assert.equal(await evaluate(`document.querySelector('[name="futureConsent"]').checked`),false);
  await evaluate(`const future=document.querySelector('[name="futureConsent"]');future.checked=true;future.dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelector('#treeShareCount').textContent.includes('future people included')`),true);
  await click('[data-circle-action="logout"]');
  await waitFor(`!!document.querySelector('[data-circle-form="auth"]')`);
  assert.equal(await evaluate(`!!document.querySelector('#networkMap')`),false);
  console.log('Live network UI: approved identity across trees, automatic new-child update, two paths reduced after correction, automatic revocation clearing, owner add form, opt-in future scope and three responsive widths passed.');
}
