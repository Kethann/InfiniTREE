import assert from 'node:assert/strict';

export async function verifyDeviceUI({evaluate,viewport,pause,capture,send}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fits = label => evaluate(`(()=>{const dialog=document.querySelector('dialog[open]'),bounds=dialog?.getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth+1 && (!dialog || (dialog.scrollWidth<=dialog.clientWidth+1 && bounds.left>=-1 && bounds.right<=innerWidth+1 && bounds.top>=-1 && bounds.bottom<=innerHeight+1));})()`).then(result=>assert(result,label));
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`); await pause(1200);
    const before = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
    for (const [width,height] of [[320,568],[360,640],[390,844],[430,932],[600,960],[768,1024],[820,1180],[1024,768],[1280,800],[1440,900],[1920,1080],[2560,1440],[568,320],[844,390],[932,430]]) {
      await send('Emulation.setTouchEmulationEnabled',{enabled:width<=1024,maxTouchPoints:5});
      await viewport(width,height); await pause(180);
      for (const section of ['garden','updates','gatherings','inbox','circle']) {
        await click('[data-section="'+section+'"]'); await pause(60);
        await fits(section+' '+width+'×'+height);
      }
      await click('[data-section="garden"]'); await click('#gardenButton');
      if (height<=520) assert(await evaluate(`document.querySelector('#garden').getBoundingClientRect().height<=420 && document.querySelector('#gardenViewport').clientHeight>=120`),'Landscape map has usable height');
      if (width<=1024) assert(await evaluate(`parseFloat(getComputedStyle(document.querySelector('#searchInput')).fontSize)>=16`),'Touch search keeps readable input sizing');
      await click('#settingsButton'); await fits('Settings '+width+'×'+height);
      await evaluate(`document.querySelector('#settingsDialog').scrollTop=99999`);
      assert(await evaluate(`(()=>{const button=document.querySelector('#settingsDialog .close'),bounds=button.getBoundingClientRect();return bounds.top>=0 && bounds.bottom<=innerHeight && button===document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2);})()`),'Close stays reachable after scrolling');
      await click('#settingsDialog .close');
      await click('#addTreeButton'); await fits('Family editor '+width+'×'+height);
      if (width<=1024) assert(await evaluate(`[...document.querySelectorAll('#editorDialog input:not([type=radio]):not([type=checkbox]),#editorDialog textarea')].every(input=>parseFloat(getComputedStyle(input).fontSize)>=16)`),'Touch form inputs keep readable sizing');
      await click('#editorDialog .close');
    }
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await viewport(390,844); await click('.family-entry');
    await click('.reader-evidence summary');
    await evaluate(`window.deviceOpenDetails=document.querySelector('.reader-evidence');`);
    await viewport(844,390); await viewport(390,844);
    assert(await evaluate(`deviceOpenDetails.isConnected && deviceOpenDetails.open`),'Rotation preserves expanded relationship details');
    await click('[data-reader-action="photo"]'); await viewport(844,390); await fits('Landscape photo editor');
    assert(await evaluate(`document.querySelector('.photo-preview').getBoundingClientRect().height===128`),'Landscape photo preview is compact');
    await capture('device-landscape-photo'); await click('#personPhotoDialog .close');
    await viewport(390,844); await click('#addTreeButton');
    await evaluate(`window.deviceNameInput=document.querySelector('#editorDialog input[name="name"]');deviceNameInput.value='Unsaved family name';deviceNameInput.focus();`);
    await viewport(390,320); await fits('Keyboard-sized editor');
    assert(await evaluate(`deviceNameInput===document.activeElement && deviceNameInput.value==='Unsaved family name'`),'Keyboard-sized resizing preserves typing and focus');
    await evaluate(`document.querySelector('#editorSave').scrollIntoView({block:'nearest'})`);
    assert(await evaluate(`(()=>{const bounds=document.querySelector('#editorSave').getBoundingClientRect();return bounds.top>=0 && bounds.bottom<=innerHeight;})()`),'Save can be scrolled above a keyboard-sized viewport');
    await capture('device-keyboard-editor'); await click('#editorDialog .close');
    await viewport(844,390);
    await evaluate(`for(const [edge,value] of Object.entries({left:44,right:20,top:0,bottom:21}))document.documentElement.style.setProperty('--safe-'+edge,value+'px');`);
    await click('#settingsButton'); await fits('Notched landscape dialog');
    assert(await evaluate(`(()=>{const bounds=document.querySelector('#settingsDialog').getBoundingClientRect();return bounds.left>=44 && bounds.right<=innerWidth-20 && bounds.bottom<=innerHeight-21;})()`),'Dialog stays inside simulated safe areas');
    await click('#settingsDialog .close');
    assert(await evaluate(`document.querySelector('.app-header').getBoundingClientRect().left>=44 && document.querySelector('.app-header').getBoundingClientRect().right<=innerWidth-20`),'Header stays inside simulated safe areas');
    await capture('device-safe-area');
    await evaluate(`for(const edge of ['left','right','top','bottom'])document.documentElement.style.removeProperty('--safe-'+edge);`);
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await viewport(640,450); await fits('Desktop 200% zoom-equivalent reflow');
    assert(await evaluate(`!/(user-scalable\s*=\s*no|maximum-scale\s*=\s*1)/i.test(document.querySelector('meta[name="viewport"]').content)`),'Browser zoom is not disabled');
    assert(await evaluate(`(async()=>{await navigator.serviceWorker.ready;const names=(await caches.keys()).filter(name=>name.startsWith('infinitree-v'));for(const name of names){if(await (await caches.open(name)).match('./device.css'))return true;}return false;})()`),'Device styles are available offline');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),before,'Device checks do not change saved family data');
    console.log('Device UI: 15 portrait/landscape sizes (320–2560px), five sections, touch inputs, scrollable dialogs, rotation, keyboard-sized viewport, simulated safe areas, zoom reflow and unchanged records passed.');
  } finally {
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await evaluate(`for(const edge of ['left','right','top','bottom'])document.documentElement.style.removeProperty('--safe-'+edge);delete window.deviceOpenDetails;delete window.deviceNameInput;localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`); await pause(1200);
  }
}
