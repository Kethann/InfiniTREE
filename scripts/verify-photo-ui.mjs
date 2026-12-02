import assert from 'node:assert/strict';

export async function verifyPhotoUI({evaluate,viewport,pause,capture}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const stored = () => evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const open = () => click('[data-reader-person="p2"] [data-reader-action="photo"]');
  const upload = async (color,wait=true) => {
    await evaluate(`(async()=>{const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const context=canvas.getContext('2d');context.fillStyle=${JSON.stringify(color)};context.fillRect(0,0,640,480);context.fillStyle='#fff';context.fillRect(160,120,320,240);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));const transfer=new DataTransfer();transfer.items.add(new File([blob],'test-portrait.png',{type:'image/png'}));const input=document.querySelector('#personPhotoInput');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    if (wait) { for (let attempt=0;attempt<40 && await evaluate(`document.querySelector('#personPhotoDialog').getAttribute('aria-busy')==='true'`);attempt++) await pause(50); }
  };
  const cancel = () => click('#personPhotoDialog .dialog-actions [data-close]');
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample())));location.reload()`); await pause(1200);
    const before = await stored();
    await click('.family-entry'); await open();
    assert(await evaluate(`document.querySelector('#personPhotoDialog').open && document.querySelector('#savePersonPhoto').disabled`));
    await upload('#915349');
    assert(await evaluate(`!document.querySelector('#savePersonPhoto').disabled && GardenData.validPhoto(document.querySelector('#personPhotoPreview').src)`));
    assert.equal(await stored(),before,'Preview does not save');
    await cancel(); await pause(60); assert.equal(await stored(),before,'Cancel does not save');
    await open(); await upload('#32644c'); await click('#savePersonPhoto'); await pause(60);
    const saved = await stored(), parsed = JSON.parse(saved), photo = parsed.people.find(person=>person.id==='p2').photo;
    assert(photo.startsWith('data:image/jpeg;base64,') && photo.length<=65536);
    delete parsed.people.find(person=>person.id==='p2').photo;
    assert.deepEqual(parsed,JSON.parse(before),'Only the selected photo changes');
    assert(await evaluate(`document.querySelector('[data-reader-person="p2"] .person-photo').naturalWidth===256 && document.querySelector('[data-reader-person="p2"] .person-photo').naturalHeight===256`),'Photo is a resized square');
    assert(await evaluate(`document.querySelector('[data-reader-person="p2"] [data-reader-action="photo"]').getAttribute('aria-label')==='Change photo for Raman Reddy'`));
    await open(); await upload('#425c91'); await cancel(); await pause(60); assert.equal(await stored(),saved,'Cancelled replacement keeps old photo');
    await open(); await upload('#425c91'); await click('#savePersonPhoto'); await pause(60);
    assert.notEqual(JSON.parse(await stored()).people.find(person=>person.id==='p2').photo,photo,'Replacement saves the new picture');
    await click('#undoButton'); assert.equal(JSON.parse(await stored()).people.find(person=>person.id==='p2').photo,photo,'Undo restores the previous picture');
    await evaluate(`window.photoOriginalBitmap=createImageBitmap;window.createImageBitmap=(...args)=>new Promise(resolve=>{window.photoReleaseDecode=()=>resolve(window.photoOriginalBitmap(...args));});`);
    await open(); await upload('#915349',false); await cancel(); await pause(60); await open();
    await evaluate(`window.photoReleaseDecode();window.createImageBitmap=window.photoOriginalBitmap;delete window.photoOriginalBitmap;delete window.photoReleaseDecode;`); await pause(150);
    assert(await evaluate(`document.querySelector('#savePersonPhoto').disabled`),'A cancelled decode cannot change the reopened editor');
    await cancel(); await pause(60); assert.equal(await stored(),saved);
    await viewport(1440,1000); await pause(250); await capture('photo-cards');
    for (const width of [1440,768,390,320]) {
      await viewport(width,1000); await pause(250); await open();
      assert(await evaluate(`(()=>{const dialog=document.querySelector('#personPhotoDialog'),bounds=dialog.getBoundingClientRect();return bounds.left>=0 && bounds.right<=innerWidth && dialog.scrollWidth<=dialog.clientWidth+1 && document.querySelector('#personPhotoInput').getBoundingClientRect().width<=bounds.width;})()`),'Photo editor fits '+width);
      await capture('photo-editor-'+width); await cancel(); await pause(60);
    }
    await open();
    for (const [type,body] of [['image/svg+xml','<svg/>'],['image/jpeg','not an image']]) {
      await evaluate(`(()=>{const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(body)}],'bad-picture',{type:${JSON.stringify(type)}}));const input=document.querySelector('#personPhotoInput');input.files=transfer.files;input.dispatchEvent(new Event('change'));})()`); await pause(100);
      assert(await evaluate(`document.querySelector('#savePersonPhoto').disabled && /Choose|could not/.test(document.querySelector('#personPhotoStatus').textContent)`));
      assert.equal(await stored(),saved);
    }
    await upload('#425c91');
    await evaluate(`window.photoOriginalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='infinitree-garden-v1')throw new DOMException('full','QuotaExceededError');return window.photoOriginalSetItem.call(this,key,value);}`);
    await click('#savePersonPhoto');
    assert(await evaluate(`document.querySelector('#personPhotoDialog').open && document.querySelector('#personPhotoStatus').textContent.includes('could not save')`),'Storage failure keeps the editor open');
    assert.equal(await stored(),saved,'Storage failure keeps the old photo');
    await evaluate(`Storage.prototype.setItem=window.photoOriginalSetItem;delete window.photoOriginalSetItem`);await cancel();await pause(60);
    await open();await click('#removePersonPhoto');await click('#savePersonPhoto');await pause(60);
    assert(!JSON.parse(await stored()).people.find(person=>person.id==='p2').photo);
    await click('#undoButton'); assert.equal(JSON.parse(await stored()).people.find(person=>person.id==='p2').photo,photo);
    await evaluate(`location.reload()`);await pause(1200);await click('.family-entry');
    assert(await evaluate(`!!document.querySelector('[data-reader-person="p2"] .person-photo')`),'Photo survives reload');
    assert.equal(await evaluate(`GardenData.validate(JSON.parse(localStorage.getItem('infinitree-garden-v1'))).people.find(person=>person.id==='p2').photo`),photo,'Photo survives backup validation');
    await click('[data-action="family-view"][data-value="tree"]');
    assert(await evaluate(`document.querySelector('.person-card[data-value="p2"] .person-photo').src===${JSON.stringify(photo)}`),'Photo appears in the map');
    await click('.person-card[data-value="p2"]');
    await click('[data-action="profile"][data-value="p2"]');
    await click('#profileContent [data-action="person-photo"]'); await cancel(); await pause(80);
    assert(await evaluate(`document.querySelector('#profileDialog').open && !!document.querySelector('#profileContent .person-photo')`),'Returns to the updated profile');
    console.log('Photos UI: add/replace/cancel/remove/Undo, JPEG compression, map/profile rendering, reload/backup, invalid images, storage failure and four widths passed.');
  } finally {
    await evaluate(`if(window.photoOriginalBitmap){window.createImageBitmap=window.photoOriginalBitmap;delete window.photoOriginalBitmap;}if(window.photoOriginalSetItem){Storage.prototype.setItem=window.photoOriginalSetItem;delete window.photoOriginalSetItem;}localStorage.${original===null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"};location.reload()`);await pause(1200);
  }
}
