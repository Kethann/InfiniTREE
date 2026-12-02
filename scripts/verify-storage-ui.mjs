import assert from 'node:assert/strict';

export async function verifyStorageUI({evaluate,send,pause,viewport,capture,url}) {
  const saved = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  let targetId;
  let socket;
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`);
    await pause(1200);
    const controls = await evaluate(`(async () => {
      const key = 'infinitree-garden-v1';
      const original = localStorage.getItem(key);
      document.querySelector('#settingsButton').click();
      const toggle = document.querySelector('#simpleToggle');
      toggle.click(); toggle.click();
      document.querySelector('#settingsDialog').close();
      document.querySelector('#settingsButton').click();
      const button = document.querySelector('#recoveryButton');
      const originalCreate = URL.createObjectURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      let exported, filename;
      URL.createObjectURL = blob => { exported = blob; return originalCreate(blob); };
      HTMLAnchorElement.prototype.click = function() { filename = this.download; };
      try {
        button.click();
        const content = exported && JSON.parse(await exported.text());
        return {enabled:!button.disabled,exported:content?.app === 'InfiniTREE' && !!content.garden.people.length,filename:filename?.endsWith('-previous.json'),unchanged:localStorage.getItem(key) === original,health:document.querySelector('#storageHealth').textContent.includes('previous saved version')};
      } finally { URL.createObjectURL = originalCreate; HTMLAnchorElement.prototype.click = originalClick; }
    })()`);
    assert.ok(Object.values(controls).every(Boolean),JSON.stringify(controls));
    await viewport(320,740);
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('#settingsDialog').scrollWidth <= document.querySelector('#settingsDialog').clientWidth`),true);
    await capture('storage-phone');
    await evaluate(`document.querySelector('#settingsDialog').close()`);
    ({targetId} = await send('Target.createTarget',{url:'about:blank'}));
    const tabs = await fetch('http://127.0.0.1:9223/json').then(response => response.json());
    socket = new WebSocket(tabs.find(tab => tab.id === targetId).webSocketDebuggerUrl);
    await new Promise(resolve => socket.addEventListener('open',resolve,{once:true}));
    let sequence = 0;
    const pending = new Map();
    socket.addEventListener('message',event => {
      const message = JSON.parse(event.data);
      const request = pending.get(message.id);
      if (!request) return;
      clearTimeout(request.timer); pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result);
    });
    const second = (method,params) => new Promise((resolve,reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Second tab timed out')); },10000);
      pending.set(id,{resolve,reject,timer}); socket.send(JSON.stringify({id,method,params}));
    });
    await second('Page.navigate',{url});
    await pause(800);
    const result = await second('Runtime.evaluate',{expression:`(() => { const key='infinitree-garden-v1'; const latest=JSON.parse(localStorage.getItem(key)); latest.trees[0].name='Saved in another tab'; localStorage.setItem(key,JSON.stringify(latest)); return true; })()`,returnByValue:true});
    assert.equal(result.result.value,true);
    await pause(150);
    const conflict = await evaluate(`(() => {
      const warning = document.querySelector('#saveStatus').textContent.includes('Another tab');
      document.querySelector('[data-section="garden"]').click();
      document.querySelector('#addTreeButton').click();
      const form = document.querySelector('#editorForm');
      form.elements.treeName.value='Must not overwrite'; form.elements.name.value='Stale edit'; form.requestSubmit();
      const blocked = document.querySelector('#editorError').textContent.includes('Another tab');
      const intact = JSON.parse(localStorage.getItem('infinitree-garden-v1')).trees[0].name === 'Saved in another tab';
      document.querySelector('#editorDialog').close();
      return warning && blocked && intact;
    })()`);
    assert.equal(conflict,true);
    console.log('Storage UI: recovery export, unchanged current data, 320px settings and real two-tab stale-write protection passed.');
  } finally {
    if (targetId) await send('Target.closeTarget',{targetId});
    if (socket) socket.close();
    await evaluate(`localStorage.${saved === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(saved) + ")"}; location.reload()`);
    await pause(700);
  }
}
