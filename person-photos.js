(() => {
  'use strict';
  const dialog = document.querySelector('#personPhotoDialog');
  const form = document.querySelector('#personPhotoForm');
  const input = document.querySelector('#personPhotoInput');
  const preview = document.querySelector('#personPhotoPreview');
  const fallback = document.querySelector('#personPhotoPlaceholder');
  const save = document.querySelector('#savePersonPhoto');
  const remove = document.querySelector('#removePersonPhoto');
  const status = document.querySelector('#personPhotoStatus');
  let current = null;
  let generation = 0;
  async function prepare(file) {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP picture.');
    if (!file.size || file.size > 10*1024*1024) throw new Error('Choose a picture smaller than 10 MB.');
    let bitmap;
    try { bitmap = await createImageBitmap(file,{imageOrientation:'from-image'}); }
    catch { throw new Error('This picture could not be opened. Try a different JPG, PNG or WebP.'); }
    try {
      if (!bitmap.width || !bitmap.height || bitmap.width*bitmap.height > 50000000) throw new Error('This picture is too large. Choose one below 50 megapixels.');
      const canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 256;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Picture editing is unavailable in this browser.');
      context.fillStyle = '#fffefa'; context.fillRect(0,0,256,256);
      const side = Math.min(bitmap.width,bitmap.height);
      context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);
      for (const quality of [.86,.7,.5,.35]) {
        const photo = canvas.toDataURL('image/jpeg',quality);
        if (window.GardenData.validPhoto(photo)) return photo;
      }
      throw new Error('This picture could not be compressed enough. Try another picture.');
    } finally { bitmap.close(); }
  }
  function render() {
    if (!current) return;
    preview.hidden = !current.photo;
    fallback.hidden = !!current.photo;
    if (current.photo) preview.src = current.photo;
    else preview.removeAttribute('src');
    remove.disabled = !current.photo && !current.busy;
    save.disabled = current.busy || current.photo === current.original;
    dialog.setAttribute('aria-busy',String(current.busy));
  }
  input.addEventListener('change',async () => {
    const file = input.files[0];
    input.value = '';
    if (!file || !current) return;
    const revision = ++generation;
    current.busy = true; status.textContent = 'Preparing preview…'; render();
    try {
      const photo = await prepare(file);
      if (generation !== revision || !current) return;
      current.photo = photo; status.textContent = 'Square preview · Save when you’re ready.';
    } catch (error) {
      if (generation === revision && current) status.textContent = error.message;
    } finally {
      if (generation === revision && current) { current.busy = false; render(); }
    }
  });
  remove.addEventListener('click',() => {
    if (!current) return;
    generation++; current.photo = ''; current.busy = false;
    status.textContent = 'Save to remove the photo.'; render();
  });
  form.addEventListener('submit',event => {
    event.preventDefault();
    if (!current || current.busy || current.photo === current.original) return;
    try {
      current.onSave(current.photo);
      dialog.close();
    } catch (error) { status.textContent = error.message; }
  });
  dialog.addEventListener('close',() => {
    generation++;
    const onClose = current?.onClose;
    current = null; preview.removeAttribute('src'); input.value = '';
    onClose?.();
  });
  function open(person,onSave,onClose) {
    generation++;
    const photo = window.GardenData.validPhoto(person.photo) ? person.photo : '';
    current = {original:photo,photo,busy:false,onSave,onClose};
    document.querySelector('#personPhotoName').textContent = person.name;
    fallback.textContent = person.unknown ? '?' : person.name.trim().split(/\s+/).slice(0,2).map(part=>[...part][0]).join('').toLocaleUpperCase();
    input.value = ''; status.textContent = 'JPG, PNG or WebP · Up to 10 MB.';
    render(); dialog.showModal(); input.focus();
  }
  document.addEventListener('error',event => {
    if (event.target instanceof HTMLImageElement && event.target.classList.contains('person-photo')) event.target.remove();
  },true);
  window.PersonPhotos = {open,prepare};
})();
