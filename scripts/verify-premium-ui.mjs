import assert from 'node:assert/strict';

export async function verifyPremiumUI({evaluate,viewport,capture,pause,send}) {
  const saved=await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const contrast=(first,second)=>{
    const luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(Number).map(value=>value/255).map(value=>value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4).reduce((total,value,index)=>total+value*[.2126,.7152,.0722][index],0);
    const bright=luminance(first),dark=luminance(second);
    return (Math.max(bright,dark)+.05)/(Math.min(bright,dark)+.05);
  };
  try {
    await evaluate(`document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());document.querySelector('#gardenButton').click();window.scrollTo(0,0)`);
    for (const width of [320,360,390,550,600,700,701,768,820,900,901,960,1024,1050,1051,1100,1280,1440]) {
      await viewport(width,900);
      const result=await evaluate(`(() => {
        const header=document.querySelector('.app-header');
        const brand=document.querySelector('.brand').getBoundingClientRect();
        const actions=document.querySelector('.header-actions').getBoundingClientRect();
        const nav=document.querySelector('.app-nav').getBoundingClientRect();
        const overlap=(first,second)=>Math.min(first.right,second.right)>Math.max(first.left,second.left)+1 && Math.min(first.bottom,second.bottom)>Math.max(first.top,second.top)+1;
        return {fits:document.documentElement.scrollWidth<=innerWidth,header:!overlap(brand,actions)&&!overlap(nav,brand)&&!overlap(nav,actions),buttons:[...header.querySelectorAll('button')].filter(button=>!button.classList.contains('brand')).every(button=>{const rect=button.getBoundingClientRect();return rect.width>=44 && rect.height>=44;}),labels:[...document.querySelectorAll('.app-nav button')].every(button=>{const icon=button.querySelector('svg'),label=button.querySelector('span');return icon.getAttribute('aria-hidden')==='true' && label.textContent.trim() && (!icon.getClientRects().length || !overlap(icon.getBoundingClientRect(),label.getBoundingClientRect()));})};
      })()`);
      assert.deepEqual(result,{fits:true,header:true,buttons:true,labels:true},'Premium header at '+width);
      if ([390,1440].includes(width)) await capture('premium-garden-'+width);
    }
    const colors=await evaluate(`(()=>{const root=getComputedStyle(document.documentElement),active=getComputedStyle(document.querySelector('.app-nav [aria-current=page]'));return {active:[active.color,active.backgroundColor],body:[root.getPropertyValue('--ink'),root.getPropertyValue('--cream')],muted:[root.getPropertyValue('--muted'),root.getPropertyValue('--paper')]};})()`);
    const rgb=color=>color.trim().startsWith('#') ? 'rgb('+[1,3,5].map(start=>parseInt(color.trim().slice(start,start+2),16)).join(',')+')' : color;
    for (const [name,pair] of Object.entries(colors)) assert(contrast(...pair.map(rgb))>=4.5,name+' text contrast');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert(await evaluate(`getComputedStyle(document.querySelector('#addTreeButton')).transitionDuration.split(',').every(duration=>parseFloat(duration)===0)`),'Reduced motion respected');
    await send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
    assert(await evaluate(`getComputedStyle(document.querySelector('.app-nav [aria-current=page]')).outlineStyle==='solid'`),'High contrast selection remains visible');
    await send('Emulation.setEmulatedMedia',{features:[]});
    await evaluate(`document.querySelector('#relationshipLanguageButton').focus()`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    assert(await evaluate(`document.activeElement.id==='settingsButton' && getComputedStyle(document.activeElement).outlineStyle!=='none'`),'Keyboard focus visible');
    const assets=await evaluate(`(async()=>{await navigator.serviceWorker.ready;const cacheName=(await caches.keys()).find(name=>name.startsWith('infinitree-v'));const cache=await caches.open(cacheName);return {style:!!await cache.match('./premium.css'),brand:!!await cache.match('./assets/brand-mark.svg'),image:document.querySelector('.brand img').complete && document.querySelector('.brand img').naturalWidth>0};})()`);
    assert.deepEqual(assets,{style:true,brand:true,image:true},'Premium assets available offline');
    assert.equal(await evaluate(`localStorage.getItem('infinitree-garden-v1')`),saved,'Visual changes do not alter family data');
    console.log('Premium UI: 18 header widths, 44px targets, icon/label separation, core text contrast, keyboard focus, reduced motion, high contrast, offline assets and unchanged records passed.');
  } finally {
    await send('Emulation.setEmulatedMedia',{features:[]});
    await pause(100);
  }
}
