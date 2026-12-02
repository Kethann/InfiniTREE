(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const data = window.GardenData;
  const storageKey = 'infinitree-garden-v1';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
  const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => [...part][0]).join('').toUpperCase();
  const storage = window.GardenStorage.open({getItem:key => localStorage.getItem(key),setItem:(key,value) => localStorage.setItem(key,value)},data.validate,data.sample);
  let state = storage.state;
  let loadError = storage.loadError;
  let storageConflict = false;
  let section = window.FamilyCircle?.hasInvite() ? 'circle' : 'garden';
  let familyId = null;
  let mode = 'walk';
  let selected = [];
  let relationshipFocus = null;
  let relationshipFilter = 'all';
  let relationshipTarget = null;
  let familyView = 'read';
  let gardenView = 'garden';
  let timelineGrouping = 'decade';
  let timelineContent = 'families';
  let cameFromHillside = false;
  let pickerState = null;
  let timelineFocus = null;
  let timelineBands = [];
  let relationships = new Map();
  let occasionFilter = 'all';
  let history = [];
  let editorHandler = null;
  let view = { x: 0, y: 0, scale: 1 };
  let worldBounds = { x: 0, y: 0, width: 800, height: 500 };
  let anchors = new Map();
  let noticeTimer;
  let suppressClick = false;
  let suppressClickUntil = 0;
  let lastViewport = null;
  let savedGardenCamera = null;
  let mapJourney = null;
  let mapAnimation = null;
  let lastMapTransition = 0;
  let lastMapWheel = 0;
  let blockMapWheel = false;
  let wheelMayLeave = false;
  const people = personId => state.people.find(person => person.id === personId);
  const family = treeId => state.trees.find(tree => tree.id === treeId);
  const members = treeId => state.people.filter(person => person.treeId === treeId);
  const avatar = (name,photo) => '<span class="initials person-avatar" aria-hidden="true">' + escape(initials(name)) + (data.validPhoto(photo) ? '<img class="person-photo" src="' + photo + '" alt="" decoding="async">' : '') + '</span>';
  const action = (name, label, value = '', style = 'secondary') => '<button type="button" class="' + style + '" data-action="' + name + '" data-value="' + escape(value) + '">' + escape(label) + '</button>';
  const field = (name, label, value = '', type = 'text', attributes = '') => '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + escape(value) + '" ' + attributes + '></label>';
  const textarea = (name, label, value = '', maximum = 2000) => '<label>' + label + '<textarea name="' + name + '" maxlength="' + maximum + '">' + escape(value) + '</textarea></label>';
  const options = (items, chosen) => items.map(item => '<option value="' + escape(item.id) + '"' + (item.id === chosen ? ' selected' : '') + '>' + escape(item.name) + '</option>').join('');
  const select = (name, label, items, chosen) => '<label>' + label + '<select name="' + name + '">' + options(items, chosen) + '</select></label>';
  const summary = link => {
    const first = people(link.from)?.name || 'Unknown', second = people(link.to)?.name || 'Unknown';
    if (link.type === 'parent') return first + ' is a ' + (link.kind && link.kind !== 'birth' ? link.kind + ' ' : '') + 'parent of ' + second + '.';
    if (link.type === 'partner') return first + ' and ' + second + (link.union === 'married' ? ' have a recorded marriage.' : ' are partners.');
    return first + ' → ' + second + ': ' + link.label + '.';
  };
  function notify(message) {
    $('#toast').textContent = message;
    $('#toast').classList.add('show');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => $('#toast').classList.remove('show'), 4200);
  }
  function persist(next) {
    storage.save(next);
  }
  function commit(change, message, allowReplace = false) {
    if (loadError && !allowReplace) throw new Error('The existing saved data could not be read. Export it from Settings before restoring a valid backup.');
    const next = data.copy(state);
    const replacement = change(next);
    const checked = data.validate(replacement || next);
    persist(checked);
    history.push(data.copy(state));
    if (history.length > 30) history.shift();
    state = checked;
    loadError = false;
    if (familyId && !family(familyId)) familyId = null;
    selected = selected.filter(personId => people(personId));
    render();
    $('#saveStatus').textContent = 'Saved on this device';
    if (message) notify(message);
  }
  function undo() {
    if (!history.length) return;
    const previous = history[history.length - 1];
    persist(previous);
    state = previous;
    history.pop();
    selected = [];
    if (!family(familyId)) familyId = null;
    $$('dialog[open]').forEach(dialog => dialog.close());
    render();
    fitView();
    notify('Last saved change undone.');
  }
  function openEditor(title, hint, fields, handler, saveLabel = 'Save', eyebrow = 'FAMILY GARDEN') {
    $$('dialog[open]').forEach(dialog => dialog.close());
    $('#editorForm').reset();
    $('#editorTitle').textContent = title;
    $('#editorHint').textContent = hint;
    $('#editorEyebrow').textContent = eyebrow;
    $('#editorFields').oninput = null;
    $('#editorFields').innerHTML = fields;
    $('#editorError').hidden = true;
    $('#editorSave').textContent = saveLabel;
    editorHandler = handler;
    $('#editorDialog').showModal();
    const firstInput = $('#editorFields').querySelector('input:not([type=checkbox]),textarea,select');
    firstInput?.focus();
  }
  function required(value, label) {
    const clean = String(value || '').trim();
    if (!clean) throw new Error('Enter ' + label + '.');
    return clean;
  }
  function makeTree() {
    openEditor('Plant a family tree', 'Begin with one person. You can add the other branches later.',
      field('treeName', 'Family name', '', 'text', 'required maxlength="100" placeholder="e.g. Reddy family"') +
      field('name', 'First person’s full name', '', 'text', 'required maxlength="150"')+window.RelationshipLanguage.termChoices(), form => {
        const treeId = data.id('tree');
        commit(next => {
          const left = next.trees.reduce((right,tree) => Math.max(right,tree.x + data.layout(next,tree.id).width + 130),40);
          next.trees.push({ id: treeId, name: required(form.get('treeName'), 'a family name'), x: left, y: 40 });
          next.people.push({ id: data.id('person'), treeId, name: required(form.get('name'), 'a name'), kinshipTerms:String(form.get('kinshipTerms') || 'neutral'), living: true });
        }, 'A new family tree has taken root.');
        openFamily(treeId);
      }, 'Plant tree');
  }
  function renameTree(treeId) {
    const tree = family(treeId);
    if (!tree) return;
    openEditor('Name your family tree', 'The people and connections stay together.',
      field('name', 'Family name', tree.name, 'text', 'required maxlength="100"'), form => {
        commit(next => { next.trees.find(item => item.id === treeId).name = required(form.get('name'), 'a family name'); }, 'Family tree renamed.');
      });
  }
  function showFamilyHistory(treeId) {
    const tree = family(treeId);
    if (!tree) return;
    $$('dialog[open]').forEach(dialog => dialog.close());
    $('#familyHistoryTitle').textContent = tree.name + ' · History';
    $('#familyHistoryContent').innerHTML = '<p class="hint">Stories for the next generation. Saved in this browser and your local backups—not automatically shared with circles.</p><div class="event-actions">'+action('add-history','+ Write a story',tree.id,'primary')+((tree.history || []).length ? action('export-history','Download stories',tree.id) : '')+'</div>'+window.FamilyHistory.cards(tree.history || [],entry=>'<div class="event-actions">'+action('edit-history','Edit story',JSON.stringify([tree.id,entry.id]))+action('delete-history','Delete story',JSON.stringify([tree.id,entry.id]))+'</div>');
    $('#familyHistoryDialog').showModal();
  }
  function editFamilyHistory(treeId, entryId) {
    const tree = family(treeId);
    const original = tree?.history?.find(entry=>entry.id===entryId);
    if (!tree || (entryId && !original)) return;
    openEditor(original ? 'Edit family story' : 'Write a family story','Keep memories and sources distinct. A story does not change recorded relationships.',window.FamilyHistory.fields(original),form=>{
      const now = new Date().toISOString();
      const entry = {...window.FamilyHistory.body(form),id:original?.id || data.id('history'),createdAt:original?.createdAt || now,updatedAt:now};
      window.FamilyHistory.validateEntries([entry]);
      commit(next=>{
        const target = next.trees.find(item=>item.id===treeId);
        target.history ||= [];
        if (original) target.history[target.history.findIndex(item=>item.id===entry.id)] = entry;
        else target.history.push(entry);
      },'Family story saved on this device.');
      showFamilyHistory(treeId);
    },'Save story','FAMILY HISTORY');
  }
  function deleteFamilyHistory(treeId,entryId) {
    if (!family(treeId)?.history?.some(entry=>entry.id===entryId)) return;
    openEditor('Delete this story?','This removes the local note. You can undo the change until you reload the page.','',()=>{
      commit(next=>{const tree=next.trees.find(item=>item.id===treeId);tree.history=tree.history.filter(entry=>entry.id!==entryId);},'Story deleted. Undo is available.');
      showFamilyHistory(treeId);
    },'Delete story','FAMILY HISTORY');
  }
  function exportFamilyHistory(treeId) {
    const tree = family(treeId);
    if (!tree) return;
    const url = URL.createObjectURL(new Blob([window.FamilyHistory.plainText(tree.name,tree.history || [])],{type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href=url;link.download='infinitree-family-history.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    notify('Stories downloaded. Keep the file private; copies can be forwarded.');
  }
  function addMember(treeId) {
    if (!family(treeId)) return;
    openEditor('Add someone to this family', 'Add their name first. You can connect relatives and fill in their story afterwards.',
      field('name','Full name','','text','required maxlength="150"')+window.RelationshipLanguage.termChoices(), form => {
        const personId = data.id('person');
        commit(next => { next.people.push({id:personId,treeId,name:required(form.get('name'),'a full name'),kinshipTerms:String(form.get('kinshipTerms') || 'neutral'),living:true}); },'Person added. Open their profile to add relatives, or use Link people for names already in the tree.');
        openFamily(treeId); selected = [personId]; renderSelection(); focusPerson(personId);
      },'Add person');
  }
  function personEditor(personId, relation = 'edit', preserveView = false) {
    const anchor = people(personId);
    if (!anchor) return;
    const editing = relation === 'edit';
    const camera = !$('#garden').hidden ? captureMapCamera() : null;
    const original = editing ? anchor : {};
    const sharedParents = state.links.filter(link => link.type === 'parent' && link.to === personId).map(link => people(link.from));
    const partners = state.links.filter(link => link.type === 'partner' && [link.from,link.to].includes(personId)).map(link => people(link.from === personId ? link.to : link.from));
    let fields = field('name', 'Full name', original.name, 'text', 'required maxlength="150"') + window.RelationshipLanguage.termChoices(original.kinshipTerms) +
      '<details class="person-extra"' + (editing ? ' open' : '') + '><summary>Optional details · dates, places & story</summary>' +
      field('nativeName', 'Name in another language · optional', original.nativeName, 'text', 'maxlength="150"') +
      '<div class="form-row">' + field('birthYear', 'Birth year · approximate is fine', original.birthYear, 'text', 'maxlength="30" placeholder="about 1940"') + field('deathYear', 'Death year · if known', original.deathYear, 'text', 'maxlength="30"') + '</div>' +
      field('place', 'Place', original.place, 'text', 'maxlength="150"') +
      field('currentLocation', 'Currently living in · optional', original.currentLocation, 'text', 'maxlength="300" placeholder="City or region, not an exact address"') +
      '<p class="hint">Record a location only with their permission. This stays in this browser and local backups; it is not live GPS or automatically shared with a circle.</p>' +
      textarea('story', 'A story to remember', original.story || '') +
      '<label class="check"><input type="checkbox" name="living"' + (!editing || original.living ? ' checked' : '') + '> Living</label></details>';
    if (editing) fields += select('treeId', 'Home family tree', state.trees, anchor.treeId);
    if (relation === 'parent' || relation === 'child') fields += select('kind', 'Parent relationship', [{id:'birth',name:'Birth'},{id:'adoptive',name:'Adoptive'},{id:'step',name:'Step'}], 'birth');
    if (relation === 'partner') fields += select('union','Relationship',[{id:'partner',name:'Partners · marriage not recorded'},{id:'married',name:'Married · husband / wife'}],'partner');
    if (relation === 'child' && partners.length) fields += select('otherParent','Also record a parent',[{id:'',name:'Only '+anchor.name},...partners], '')+'<div id="otherParentKindField" hidden>'+select('otherParentKind','Their parent relationship',[{id:'birth',name:'Birth'},{id:'adoptive',name:'Adoptive'},{id:'step',name:'Step'}],'birth')+'</div>';
    if (relation === 'sibling') {
      fields += '<div class="preview">Choose only the parents they share. If no parent is known, an unconfirmed shared-parent placeholder will be added.</div>';
      fields += sharedParents.map(parent => '<label class="check"><input type="checkbox" name="sharedParent" value="' + escape(parent.id) + '">' + escape(parent.name) + '</label>').join('');
    }
    fields += '<label class="check"><input type="checkbox" name="confirmDates"> I have checked any unusual dates or similar names.</label>';
    openEditor(editing ? 'Edit ' + anchor.name : 'Add a ' + relation,
      editing ? 'Correct a detail without losing their connections.' : 'A new ' + relation + ' for ' + anchor.name + '. Only the name is required. If they already exist in the tree, cancel and use Link people instead.',
      fields, form => {
        const name = required(form.get('name'), 'a full name');
        const birthYear = String(form.get('birthYear')).trim(), deathYear = String(form.get('deathYear')).trim();
        const birth = Number(birthYear.match(/\d{3,4}/)?.[0]), death = Number(deathYear.match(/\d{3,4}/)?.[0]);
        const similar = !editing && state.people.some(person => person.name.toLocaleLowerCase() === name.toLocaleLowerCase());
        const anchorYear = Number(anchor.birthYear.match(/\d{3,4}/)?.[0]);
        const gap = relation === 'parent' ? anchorYear - birth : birth - anchorYear;
        const unusual = birth > new Date().getFullYear() || (death && birth && death < birth) || ((relation === 'parent' || relation === 'child') && birth && anchorYear && (gap < 12 || gap > 80));
        if ((similar || unusual) && !form.has('confirmDates')) throw new Error(similar ? 'Someone already has this name. Check the details and confirm the checkbox to add a different person.' : 'These dates are unusual. Check them and confirm the checkbox if they are correct.');
        const newId = editing ? anchor.id : data.id('person');
        commit(next => {
          const details = { name, kinshipTerms: String(form.get('kinshipTerms') || 'neutral'), nativeName: String(form.get('nativeName')).trim(), birthYear, deathYear, place: String(form.get('place')).trim(), currentLocation: String(form.get('currentLocation')).trim(), story: String(form.get('story')).trim(), living: form.has('living') };
          if (details.living && deathYear) throw new Error('Clear the death year or uncheck Living.');
          if (editing) Object.assign(next.people.find(person => person.id === anchor.id), details, { treeId: form.get('treeId') });
          else {
            next.people.push({ id: newId, treeId: anchor.treeId, ...details });
            const addParent = (parent, child, kind = 'birth') => next.links.push({ id: data.id('link'), type: 'parent', from: parent, to: child, kind });
            if (relation === 'parent') addParent(newId, anchor.id, form.get('kind'));
            if (relation === 'child') {
              addParent(anchor.id, newId, form.get('kind'));
              const otherParent = form.get('otherParent');
              if (otherParent) {
                if (!partners.some(person=>person.id===otherParent)) throw new Error('Choose a recorded parent from the list.');
                addParent(otherParent,newId,form.get('otherParentKind'));
              }
            }
            if (relation === 'partner') next.links.push({ id: data.id('link'), type: 'partner', from: anchor.id, to: newId, union:form.get('union') });
            if (relation === 'sibling') {
              let parents = form.getAll('sharedParent');
              if (!parents.length) {
                const unknownId = data.id('person');
                next.people.push({ id: unknownId, treeId: anchor.treeId, name: 'Unknown shared parent', living: false, unknown: true, story: 'Shared parent unconfirmed. Full or half-sibling status has not been established.' });
                addParent(unknownId, anchor.id);
                parents = [unknownId];
              }
              parents.forEach(parent => addParent(parent, newId));
            }
          }
        }, editing ? 'Person details updated.' : 'Relative added. You can undo this change.');
        if (editing || preserveView) { if (camera) restoreMapCamera(camera); return; }
        familyId = people(newId).treeId;
        relationshipFocus = newId; relationshipTarget = null; relationshipFilter = 'all';
        selected = [];
        mode = 'walk';
        render(); focusPerson(newId);
      }, editing ? 'Save changes' : 'Add relative');
    const otherParent = $('#editorForm [name="otherParent"]');
    if (otherParent) otherParent.addEventListener('change',()=>{ $('#otherParentKindField').hidden = !otherParent.value; });
  }
  function relationshipWordsEditor() {
    const relevant = new Set([relationshipFocus,...relationships.keys()]);
    const entries = state.people.filter(person => !person.unknown && (!familyId || person.treeId === familyId || relevant.has(person.id)));
    if (!entries.length) return;
    const ids = new Set(entries.map(person => person.id));
    const unions = state.links.filter(link => link.type === 'partner' && ids.has(link.from) && ids.has(link.to));
    const camera = !$('#garden').hidden ? captureMapCamera() : null;
    const fields = '<div class="relationship-word-list">' + entries.map((person,index) => '<fieldset class="relationship-word-row"><legend>' + escape(person.name) + '</legend><div>' + [['neutral','Not specified'],['feminine','Amma / Kuthuru'],['masculine','Nanna / Koduku']].map(([value,label]) => '<label><input type="radio" name="words-' + index + '" value="' + value + '"' + ((person.kinshipTerms || 'neutral') === value ? ' checked' : '') + '><span>' + label + '</span></label>').join('') + '</div></fieldset>').join('') + '</div>' +
      (unions.length ? '<details class="relationship-marriages"><summary>Marriage records</summary><p class="hint">Choose Married only when confirmed. A partnership alone does not mean husband or wife.</p>' + unions.map((link,index) => select('union-' + index,escape(people(link.from).name + ' & ' + people(link.to).name),[{id:'partner',name:'Partnership · marriage not recorded'},{id:'married',name:'Married'}],link.union || 'partner')).join('') + '</details>' : '');
    openEditor('Relationship words','Choose each person’s words with their permission. Amma / Kuthuru uses mother, daughter and wife; Nanna / Koduku uses father, son and husband. This does not change family connections.',fields,form => {
      commit(next => {
        entries.forEach((person,index) => {
          const value = form.get('words-' + index);
          if (!['neutral','feminine','masculine'].includes(value)) throw new Error('Choose valid relationship words.');
          if (value !== (person.kinshipTerms || 'neutral')) next.people.find(entry => entry.id === person.id).kinshipTerms = value;
        });
        unions.forEach((link,index) => {
          const value = form.get('union-' + index);
          if (!['partner','married'].includes(value)) throw new Error('Choose a valid marriage record.');
          if (value !== (link.union || 'partner')) next.links.find(entry => entry.id === link.id).union = value;
        });
      },'Relationship names updated.');
      if (camera) restoreMapCamera(camera);
    },'Save relationship words');
  }
  function linkEditor() {
    if (selected.length !== 2) return;
    const [first, second] = selected;
    const preview = () => {
      const form = $('#editorForm');
      const type = form.elements.type.value;
      const reversed = form.elements.reverse.checked;
      const from = people(reversed ? second : first), to = people(reversed ? first : second);
      $('#linkPreview').textContent = type === 'parent' ? from.name + ' is a ' + (form.elements.kind.value !== 'birth' ? form.elements.kind.value + ' ' : '') + 'parent of ' + to.name + '.' : type === 'partner' ? from.name + ' and ' + to.name + ' are partners.' : from.name + ' → ' + to.name + ': ' + (form.elements.label.value || 'custom connection') + '.';
      $('#customField').hidden = type !== 'custom';
      $('#parentKindField').hidden = type !== 'parent';
      $('#partnerUnionField').hidden = type !== 'partner';
    };
    openEditor('Connect two people', 'Check the direction before saving. A partner is never automatically added as a parent.',
      select('type', 'Relationship', [{id:'parent',name:'Parent → child'},{id:'partner',name:'Partners'},{id:'custom',name:'Custom connection'}], 'parent') +
      '<div id="parentKindField">' + select('kind','Parent relationship',[{id:'birth',name:'Birth'},{id:'adoptive',name:'Adoptive'},{id:'step',name:'Step'}],'birth') + '</div>' +
      '<div id="partnerUnionField" hidden>' + select('union','Partnership record',[{id:'partner',name:'Partners · marriage not specified'},{id:'married',name:'Recorded marriage'}],'partner') + '</div>' +
      textarea('description','Relationship description · optional','') + '<p class="hint">Add context, dates or a source. Notes stay local and do not establish a relationship by themselves.</p>' +
      '<label class="check"><input name="reverse" type="checkbox"> Reverse direction</label>' +
      '<div id="customField" hidden>' + field('label', 'Connection name', '', 'text', 'maxlength="80" placeholder="e.g. guardian"') + '</div><div id="linkPreview" class="preview"></div>' +
      '<label class="check"><input type="checkbox" name="confirmed"> I have checked any unusual ages, extra parents, or close-family partnerships.</label>', form => {
        const from = form.has('reverse') ? second : first, to = form.has('reverse') ? first : second;
        const type = form.get('type');
        const link = {id:data.id('link'),from,to,type,label:type === 'custom' ? required(form.get('label'),'a connection name') : ''};
        if (type === 'parent') link.kind = form.get('kind');
        if (type === 'partner') link.union = form.get('union');
        link.description = String(form.get('description') || '').trim();
        const candidate = data.copy(state);
        candidate.links.push(link);
        data.validate(candidate);
        const fromYear = Number(people(from).birthYear.match(/\d{3,4}/)?.[0]), toYear = Number(people(to).birthYear.match(/\d{3,4}/)?.[0]);
        const parents = personId => state.links.filter(link => link.type === 'parent' && link.to === personId).map(link => link.from);
        const extra = type === 'parent' && parents(to).length >= 2;
        const unusual = type === 'parent' && fromYear && toYear && (toYear - fromYear < 12 || toYear - fromYear > 80);
        const close = type === 'partner' && (parents(from).includes(to) || parents(to).includes(from) || parents(from).some(parent => parents(to).includes(parent)));
        if ((extra || unusual || close) && !form.has('confirmed')) throw new Error('This is an unusual age, additional parent, or close-family partnership. Confirm the checkbox if the fact is correct.');
        commit(next => { next.links.push(link); }, 'Connection saved.');
        selected = []; render();
      }, 'Save connection', 'DIRECT FAMILY FACT');
    $('#editorFields').oninput = preview;
    preview();
  }
  function describeLink(linkId) {
    const link = state.links.find(item=>item.id===linkId);
    if (!link) return;
    openEditor('Relationship details','Notes explain this recorded connection. They do not create additional relatives.',
      '<p class="preview">'+escape(summary(link))+'</p>'+textarea('description','Description, dates or source',link.description || '')+
      (link.type==='partner' ? select('union','Partnership record',[{id:'partner',name:'Partners · marriage not specified'},{id:'married',name:'Recorded marriage'}],link.union || 'partner') : '')+
      '<p class="hint">Saved in this browser and local backups only. Not automatically published to circles or tree shares.</p>',form=>{
        commit(next=>{const entry=next.links.find(item=>item.id===linkId);entry.description=String(form.get('description') || '').trim();if(entry.type==='partner')entry.union=form.get('union');},'Relationship details saved.');
      },'Save details');
  }
  function removeLink(linkId) {
    const link = state.links.find(item => item.id === linkId);
    if (!link) return;
    openEditor('Remove this connection?', 'People will stay in the garden. Relationships calculated through this connection may change. Undo can restore it.',
      '<div class="preview">' + escape(summary(link)) + '</div>', () => {
        commit(next => { next.links = next.links.filter(item => item.id !== linkId); }, 'Connection removed. People kept.');
      }, 'Remove connection');
  }
  function showProfile(personId) {
    const person = people(personId);
    if (!person) return;
    selected = [person.id];
    renderSelection();
    const links = state.links.filter(link => link.from === person.id || link.to === person.id);
    $('#profileContent').innerHTML = '<button type="button" class="profile-photo-button" data-action="person-photo" data-value="' + escape(person.id) + '" aria-label="' + (person.photo ? 'Change photo for ' : 'Add photo for ') + escape(person.name) + '">' + avatar(person.name,person.photo) + '<span>' + (person.photo ? 'Change photo' : '+ Add photo') + '</span></button><p class="eyebrow">' + escape(family(person.treeId)?.name) + '</p><h2 id="profileTitle">' + escape(person.name) + '</h2>' +
      (person.nativeName ? '<p class="hint">' + escape(person.nativeName) + '</p>' : '') +
      '<dl class="profile-data">' + (person.birthYear ? '<dt>Born</dt><dd>' + escape(person.birthYear) + '</dd>' : '') + (person.deathYear ? '<dt>Passed away</dt><dd>' + escape(person.deathYear) + '</dd>' : '') + (person.place ? '<dt>Place</dt><dd>' + escape(person.place) + '</dd>' : '') + '<dt>Life</dt><dd>' + (person.unknown ? 'Not confirmed' : person.living ? 'Living' : 'Passed away') + '</dd></dl>' +
      (person.currentLocation ? '<div class="location-note"><strong>Currently living in</strong><p>' + escape(person.currentLocation) + '</p><small>Manually recorded · local only, not live location</small></div>' : '') +
      (person.story ? '<p class="profile-story">' + escape(person.story) + '</p>' : '<p class="hint">Every person has a story. Add a memory when you are ready.</p>') +
      '<div class="profile-actions">' + action('relationship-map', 'Map around this person', person.id, 'primary') + action('explore-relatives', 'Explore relationships', person.id) + action('edit-person', 'Edit details', person.id) + action('draft', 'Write a draft', person.id) + '</div>' +
      '<div class="panel-section"><h3>Add a relative</h3><div class="profile-actions">' + ['parent','child','partner','sibling'].map(relation => action('relative', '+ ' + relation[0].toUpperCase() + relation.slice(1), relation + ':' + person.id)).join('') + '</div></div>' +
      '<div class="panel-section"><h3>Direct relationships</h3>' + (links.map(link => '<div class="relationship-row"><div><p>' + escape(summary(link)) + '</p>'+(link.description ? '<p class="relationship-description">'+escape(link.description)+'</p>' : '')+'</div><div class="profile-actions">'+action('describe-link','Details',link.id)+ action('remove-link', 'Remove', link.id, '') + '</div></div>').join('') || '<p class="hint">No connections recorded yet.</p>') + '</div>';
    $('#profileDialog').showModal();
  }
  function openPersonPhoto(personId) {
    const person = people(personId);
    if (!person) return;
    const fromProfile = $('#profileDialog').open;
    if (fromProfile) $('#profileDialog').close();
    window.PersonPhotos.open(person,photo=>{
      commit(next=>{
        const target = next.people.find(entry=>entry.id === personId);
        if (!target) throw new Error('This person is no longer in the garden.');
        if (photo) target.photo = photo;
        else delete target.photo;
      },photo ? 'Photo saved on this device.' : 'Photo removed.');
    },()=>{
      if (fromProfile && people(personId)) showProfile(personId);
      const control = fromProfile ? $('#profileContent [data-action="person-photo"]') : $$('[data-reader-action="photo"]').find(button=>button.dataset.value === personId);
      control?.focus({preventScroll:true});
    });
  }
  function openFamily(treeId) {
    mapJourney = null; finishMapAnimation();
    if (treeId && gardenView === 'timeline') cameFromHillside = true;
    if (treeId) familyView = 'read';
    if (!treeId) cameFromHillside = false;
    gardenView = 'garden';
    relationshipFocus = null; relationshipTarget = null; relationshipFilter = 'all';
    familyId = family(treeId) ? treeId : null;
    section = 'garden'; mode = 'walk'; selected = [];
    render(); fitView();
  }
  function setMode(nextMode) {
    mapJourney = null; finishMapAnimation();
    gardenView = 'garden';
    mode = nextMode; selected = [];
    if (mode === 'connect' || mode === 'arrange') relationshipFocus = null;
    if (mode === 'grow' && !familyId) familyId = state.trees[0]?.id || null;
    render(); fitView();
    if (nextMode === 'walk') $('[data-mode="grow"]').focus({preventScroll:true});
  }
  function render() {
    $('#familySelect').innerHTML = '<option value="">All families</option>' + options(state.trees, familyId);
    $('#familySelect').value = familyId || '';
    enhancePicker($('#familySelect'),'Choose family');
    document.body.dataset.section = section;
    $('#undoButton').disabled = !history.length;
    document.body.classList.toggle('simple', state.settings.simple);
    document.body.classList.toggle('calm', state.settings.calm);
    $('#simpleToggle').checked = state.settings.simple;
    $('#motionToggle').checked = state.settings.calm;
    $$('.app-nav button').forEach(button => { if (button.dataset.section === section) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current'); });
    const headings = {
      garden:['YOUR FAMILY GARDEN','Family garden','Explore relationships. Bring generations closer.'],
      updates:['FAMILY MEMORIES','Memories','Family stories and milestones.'],
      gatherings:['FAMILY OCCASIONS','Occasions','Gatherings and invitations.'],
      inbox:['PERSONAL DRAFTS','Drafts','Messages saved here, not sent.'],
      circle:['PRIVATE FAMILY CIRCLES','Family circles','Private spaces for invited family.']
    };
    [$('#pageEyebrow'),$('#pageTitle'),$('#pageDescription')].forEach((element,index) => { element.textContent = headings[section][index]; });
    $('#gardenWorkspace').hidden = section !== 'garden';
    $('#communityPanel').hidden = section === 'garden';
    $('.workspace-bar').hidden = section === 'circle';
    $('.workspace-context').hidden = section === 'garden';
    if (section === 'garden') $('#undoButton').before($('#sharingGuideButton'));
    else $('.workspace-context').append($('#sharingGuideButton'));
    $('.search-wrap').hidden = section !== 'garden';
    if (section !== 'garden') { $('#searchInput').value = ''; search(''); }
    $('#addTreeButton').hidden = section === 'circle';
    const primaryLabels = {garden:'+ New family',updates:'+ Add memory',gatherings:'+ New occasion',inbox:'+ New draft'};
    $('#addTreeButton').textContent = primaryLabels[section] || '+ New family';
    $('#addTreeButton').setAttribute('aria-label',primaryLabels[section]?.slice(2) || 'New family');
    $('#saveStatus').textContent = storageConflict ? 'Another tab changed this garden' : loadError ? 'Saved data needs recovery' : section === 'circle' ? 'Account-based sharing' : 'Local workspace';
    $('#workspaceKind').textContent = section === 'circle' ? 'PRIVATE CIRCLES' : 'ON THIS DEVICE';
    $('#workspaceExplanation').textContent = section === 'circle' ? 'Approved family members only.' : section === 'gatherings' ? 'Saved here · Invitations shared when sent.' : section === 'inbox' ? 'Saved here · Drafts not sent.' : 'Saved on this device · Not shared';
    $('#sharingGuideButton').textContent = section === 'garden' ? 'Privacy' : 'Privacy & sharing';
    $('#sharingGuideButton').setAttribute('aria-label','Privacy and sharing');
    if (section === 'circle') window.FamilyCircle.mount($('#communityPanel'),{state:data.copy(state),familyId});
    else { window.FamilyCircle.unmount(); if (section === 'garden') renderGarden(); else renderCommunity(); }
  }
  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
    return element;
  }
  function renderGarden() {
    finishMapAnimation();
    const reader = $('#relationshipReader');
    const readView = !!familyId && familyView === 'read' && mode === 'walk' && gardenView !== 'timeline';
    reader.hidden = !readView;
    const mapControls = $('#mapReadingControls');
    mapControls.hidden = readView || !!familyId && familyView === 'list' && mode === 'walk';
    mapControls.innerHTML = window.RelationshipLanguage.controls() + action('relationship-words','Relationship words','','text-button');
    mapControls.querySelector('[data-action="relationship-words"]').disabled = !state.people.some(person=>!person.unknown);
    if (!readView) { reader.relationshipReader?.dispose(); reader.replaceChildren(); }
    const timeline = gardenView === 'timeline';
    $('#sceneLabel').hidden = timeline || !relationshipFocus;
    $$('.garden-view-tabs button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.gardenView === (mapJourney?.gardenView || gardenView))));
    const hillsideJourney = mapJourney?.gardenView === 'timeline';
    $('.garden-toolbar').hidden = false;
    $('[data-mode="walk"]').hidden = mode === 'walk';
    $$('.garden-navigation [data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode === mode)));
    $('#timelineTools').hidden = !timeline && !hillsideJourney;
    $('#garden').classList.toggle('map-navigable',mode === 'walk' && (!familyId || !!mapJourney));
    $('#garden').dataset.mapLevel = mapJourney ? 'people' : 'trees';
    $('#sceneCaption').textContent = mapJourney ? 'Zoom out to return to trees' : 'Drag to explore · Zoom into a tree';
    $('#garden').classList.toggle('is-timeline',timeline);
    $('#garden').classList.toggle('is-hillside',timeline && timelineContent === 'families');
    if (timeline) {
      $('#garden').hidden = false; $('#familyPeopleList').hidden = true; $('#familyPeopleList').replaceChildren();
      $('#relationshipTools').hidden = true; $('#relationshipDetails').hidden = true; $('#selectionBar').hidden = true;
      $('#garden').classList.remove('is-overview'); $('#overviewButton').hidden = true; $('#emptyGarden').hidden = true;
      $('#sceneTitle').textContent = timelineContent === 'families' ? 'Family hillside' : timelineGrouping === 'decade' ? 'Birth decades' : 'Family generations';
      $('#sceneTitle').title = $('#sceneTitle').textContent;
      $('#sceneLabel').textContent = family(familyId)?.name || 'ALL FAMILIES · HILLSIDE TIMELINE';
      $('.signal-legend').innerHTML = timelineContent === 'families' ? '<span><i class="custom-key"></i> Family connections</span>' : '<span><i class="parent-key"></i> Parent–child</span>';
      $('#modeHint').hidden = timelineContent === 'families';
      $('#modeHint').textContent = timelineContent === 'families' ? 'Tap a tree to see its whole family. Older recorded roots sit higher; pan and zoom to explore the slopes.' : 'Drag up to travel downhill; pan sideways for people on the same terrace. Use Jump to terrace or Find a person instead of dragging.';
      renderTimeline(); renderPanel(); applyView(); return;
    }
    const listView = !!familyId && familyView === 'list' && mode === 'walk';
    $('#garden').hidden = listView || readView;
    $('#familyPeopleList').hidden = !listView;
    if (!listView) $('#familyPeopleList').replaceChildren();
    $('#modeHint').hidden = listView;
    if (!people(relationshipFocus)) relationshipFocus = null;
    if (relationshipFocus) familyId = people(relationshipFocus).treeId;
    if (!people(relationshipTarget)) relationshipTarget = null;
    relationships = window.RelationshipLanguage.translate(data.kinship(state, relationshipFocus),state);
    const canvas = $('#treeCanvas');
    canvas.replaceChildren(); anchors = new Map();
    const overview = !familyId && mode === 'walk';
    $('#garden').classList.toggle('is-overview', overview);
    $('#overviewButton').hidden = overview;
    $('#overviewButton').textContent = cameFromHillside ? '← Family hillside' : '← All trees';
    $('#emptyGarden').hidden = !!state.trees.length;
    $('#sceneTitle').textContent = overview ? state.trees.length + (state.trees.length === 1 ? ' family' : ' families') : (mode === 'connect' ? 'Connect across families' : family(familyId)?.name || 'Arrange the garden');
    if (relationshipFocus) $('#sceneTitle').textContent = people(relationshipFocus).name;
    $('#sceneTitle').title = $('#sceneTitle').textContent;
    $('#sceneLabel').hidden = !relationshipFocus;
    $('#sceneLabel').textContent = 'Relationships';
    $('.signal-legend').innerHTML = overview ? '<span><i class="custom-key"></i> Family connections</span>' : '<span><i class="parent-key"></i> Parent–child</span><span><i class="partner-key"></i> Partners</span><span><i class="custom-key"></i> Other links</span>';
    $$('.mode-switch button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    if (overview) renderOrchard(); else renderPeople();
    const hints = { walk:overview ? 'Tap a tree to enter its family. You can also choose a family from the explorer.' : 'Tap a person to see everyone from their point of view.', grow:'Choose a person, then add a parent, child, partner or sibling.', connect:'Tap two existing people, even in different trees, then confirm their relationship.', arrange:'Drag a family nameplate to move its whole tree. Use the arrow buttons in the explorer for precise moves.' };
    $('#modeHint').textContent = hints[mode];
    $('#modeHint').hidden = mode === 'walk' || listView;
    renderPanel(); renderSelection(); renderRelationships(); applyView();
  }
  function exploreRelatives(personId) {
    if (!people(personId)) return;
    const camera = section === 'garden' && gardenView === 'garden' && familyView === 'tree' && mode === 'walk' && !$('#garden').hidden ? captureMapCamera(personId) : null;
    if (camera && relationshipFocus===personId && !$('dialog[open]')) return;
    gardenView = 'garden';
    familyView = 'tree';
    $$('dialog[open]').forEach(dialog => dialog.close());
    relationshipFocus = personId; relationshipTarget = null; relationshipFilter = 'all';
    familyId = people(personId).treeId; mode = 'walk'; section = 'garden'; selected = [];
    render(); if (camera) restoreMapCamera(camera); else fitView();
  }
  const relationshipSummary = records => [...new Set(records.map(record=>record.label))].join(' / ');
  function matchingRelationships(personId) {
    return (relationships.get(personId) || []).filter(record => relationshipFilter === 'all' || record.role === relationshipFilter).sort((first, second) => Number(first.uncertain) - Number(second.uncertain));
  }
  function renderRelationships() {
    const tools = $('#relationshipTools'), details = $('#relationshipDetails');
    if (mapJourney && mode === 'walk' && familyView === 'tree') {
      tools.hidden = true; details.hidden = true;
      return;
    }
    const readView = familyView === 'read' && mode === 'walk';
    tools.classList.toggle('reader-tools',readView);
    tools.classList.toggle('compact-relationship-tools',!relationshipFocus);
    tools.hidden = !familyId || !['walk','grow'].includes(mode);
    details.hidden = tools.hidden || !relationshipFocus || readView;
    if (tools.hidden) return;
    const filters = [['all','All relatives'],['parent','Parents'],['child','Children'],['partner','Partners'],['sibling','Siblings'],['cousin','Cousins'],['affinity','Through partners'],['ancestor','Earlier ancestors'],['descendant','Later descendants'],['grandparent','Grandparents'],['grandchild','Grandchildren'],['parents-sibling','Parent’s siblings'],['nibling','Sibling’s children']];
    const count = role => [...relationships.values()].filter(records => role === 'all' || records.some(record => record.role === role)).length;
    const listView = familyView === 'list' && mode === 'walk';
    tools.innerHTML = '<div class="family-view-bar"><div class="family-view-switch" role="group" aria-label="Family view">' + ['read','tree','list'].map(value => '<button data-action="family-view" data-value="' + value + '" aria-pressed="' + ((readView ? 'read' : listView ? 'list' : 'tree') === value) + '">' + (value === 'read' ? 'Relatives' : value === 'tree' ? 'Diagram' : 'People') + '</button>').join('') + '</div>' + action('open-tree','All families','','text-button') + '</div><div class="relationship-controls"><label for="relationshipFocus">Whose relationships?<select id="relationshipFocus"><option value="">Choose a person</option>' + options(members(familyId), relationshipFocus) + '</select></label>' + (relationshipFocus ? action('clear-relatives','Clear focus') : '') + '</div>' +
      (listView ? window.RelationshipLanguage.controls() + action('relationship-words','Relationship words','','text-button') : '') + (relationshipFocus ? '<p class="focus-caption">Relationships to <strong>' + escape(people(relationshipFocus).name) + '</strong>.</p><div class="relationship-filters" role="group" aria-label="Highlight relatives">' + filters.map(([role,label]) => '<button type="button" data-action="filter-relatives" data-value="' + role + '" aria-pressed="' + (relationshipFilter === role) + '">' + label + '<span>' + count(role) + '</span></button>').join('') + '</div><label class="mobile-relationship-filter" for="relationshipType">Show relatives<select id="relationshipType">' + options(filters.map(([role,label]) => ({id:role,name:label + ' (' + count(role) + ')'})),relationshipFilter) + '</select></label><div class="focus-actions">' + action('profile','Person details',relationshipFocus) + action('center-focus','Find in diagram',relationshipFocus) + '</div>' : '<p class="hint">Pick someone to see how everyone connects.</p>');
    $('#relationshipFocus').onchange = event => {
      if (event.target.value) exploreRelatives(event.target.value);
      else { relationshipFocus = null; relationshipTarget = null; render(); }
    };
    enhancePicker($('#relationshipFocus'),'Explore relationships');
    if ($('#relationshipType')) $('#relationshipType').onchange = event => {
      relationshipFilter = event.target.value; relationshipTarget = null; renderGarden(); $('[data-action="filter-relatives"][data-value="' + relationshipFilter + '"]').focus();
    };
    renderPeopleList();
    if (readView) {
      details.replaceChildren();
      window.RelationshipReader.mount($('#relationshipReader'),state,relationshipFocus || members(familyId)[0]?.id,{scopeFamilyId:familyId,searchable:false,onFocus:readRelationshipsOf,onProfile:showProfile,onPhoto:openPersonPhoto,onWords:relationshipWordsEditor,onEditTerms:personId=>personEditor(personId,'edit',true)});
      return;
    }
    if (!relationshipFocus) return;
    const records = [...relationships.keys()].map(personId => ({person:people(personId), records:matchingRelationships(personId)})).filter(entry => entry.records.length);
    const target = records.find(entry => entry.person.id === relationshipTarget);
    details.innerHTML = '<h2>Related to ' + escape(people(relationshipFocus).name) + '</h2><details class="relationship-key"><summary>How to read these relationships</summary><p class="hint">Parents appear above their children; partners share a row. Siblings share a recorded parent. First cousins have parents who share a recorded parent. Parent’s sibling means an aunt or uncle; sibling’s child means a niece or nephew. Gender and full/half-sibling status are not guessed. Adoptive and step links are included. Unknown links remain uncertain. Custom labels alone do not prove kinship.</p></details>' +
      '<div class="relative-list">' + records.map(entry => '<button class="relative-chip" data-action="trace-relative" data-value="' + escape(entry.person.id) + '" aria-pressed="' + (entry.person.id === relationshipTarget) + '"><strong>' + escape(entry.person.name) + '</strong><small>' + escape(relationshipSummary(entry.records)) + (entry.records.length > 1 ? ' · ' + entry.records.length + ' recorded paths' : '') + (entry.person.treeId !== familyId ? ' · ' + escape(family(entry.person.treeId).name) : '') + '</small></button>').join('') + '</div>' +
      (!records.length ? '<p class="local-note">No matching relationship is established by the recorded links. Add the known parents and children using Add relatives or Link people; a shared surname or a custom label alone does not establish a sibling or cousin relationship.</p>' : '') +
      (target ? '<div class="relationship-proof" tabindex="-1"><h3>' + escape(target.person.name) + ' · ' + escape(relationshipSummary(target.records)) + '</h3><p class="relationship-sentence">' + escape(target.person.name) + ' is ' + (target.records[0].uncertain ? 'possibly ' : '') + escape(people(relationshipFocus).name) + '’s ' + escape(target.records[0].label.replace(/^Possible /,'').toLocaleLowerCase()) + '. Follow the recorded steps below.</p>' + target.records.map(record => '<div class="proof-path"><h4>'+escape(record.label)+'</h4>' + (record.uncertain ? '<p class="local-note">This path includes an unconfirmed parent. Treat this relationship as uncertain.</p>' : '') + '<ol>' + record.path.map((personId,index) => {
        const link = state.links.find(item => item.id === record.links[index]);
        const direction = !link ? '' : link.type === 'partner' ? (link.union === 'married' ? 'spouse of' : 'partner of') : (link.kind && link.kind !== 'birth' ? link.kind + ' ' : '') + (link.from === personId ? 'parent of' : 'child of');
        return '<li><span>' + escape(people(personId).name) + '</span><small>'+escape(family(people(personId).treeId)?.name || '')+'</small>' + (link?.description ? '<p class="relationship-description">'+escape(link.description)+'</p>' : '') + (direction ? '<small>↓ ' + escape(direction) + '</small>' : '') + '</li>';
      }).join('') + '</ol></div>').join('') + '<div class="profile-actions">' + action('profile','Open profile',target.person.id) + action('explore-relatives','Make focus',target.person.id) + '</div></div>' : '<p class="hint">Choose a relative to highlight their path in the tree and read each step here.</p>');
  }
  function renderPeopleList() {
    const container = $('#familyPeopleList');
    if (container.hidden) return;
    const shown = relationshipFocus ? [people(relationshipFocus), ...state.people.filter(person => matchingRelationships(person.id).length)] : members(familyId);
    container.innerHTML = '<div class="people-list-heading"><h2>' + escape(family(familyId).name) + '</h2>' + action('add-member','+ Add person',familyId) + '</div><p class="hint">' + shown.length + ' people shown' + (relationshipFocus ? ' · includes the focus person and matching relatives, even in other trees.' : ' · Choose “Understand relations” to see how someone connects.') + '</p><div class="people-directory">' + shown.map(person => {
      const record = matchingRelationships(person.id)[0];
      const direct = state.links.filter(link => link.type !== 'custom' && [link.from,link.to].includes(person.id));
      return '<article class="directory-person" data-person-id="' + escape(person.id) + '"><div class="directory-heading">' + avatar(person.name,person.photo) + '<div><h3>' + escape(person.name) + '</h3><p>' + escape(family(person.treeId).name) + (person.birthYear ? ' · Born ' + escape(person.birthYear) : '') + '</p></div></div>' + (relationshipFocus ? person.id === relationshipFocus ? '' : '<p class="directory-role">' + escape(relationshipSummary(matchingRelationships(person.id)) + ' of ' + people(relationshipFocus).name) + (record?.uncertain ? ' · Unconfirmed' : '') + '</p>' : '<p class="hint">' + direct.length + ' recorded direct connection' + (direct.length === 1 ? '' : 's') + '</p>') + '<div class="directory-actions">' + action('profile','Profile & add relatives',person.id) + (record ? action('explain-relative','Explain connection',person.id) : action('explore-relatives','Understand relations',person.id)) + '</div></article>';
    }).join('') + '</div>' + (!shown.length ? '<p class="local-note">No people yet. Add the first person, then their relatives.</p>' : '');
  }
  function explainRelative(personId) {
    if (!relationshipFocus || !matchingRelationships(personId).length) return;
    relationshipTarget = personId;
    renderGarden();
    if (!$('#garden').hidden) focusPerson(personId);
    $('.relationship-proof').scrollIntoView({block:'start'});
    $('.relationship-proof').focus({preventScroll:true});
  }
  function readRelationshipsOf(personId) {
    const person=people(personId);
    if (!person) return;
    familyId=person.treeId;relationshipFocus=person.id;relationshipTarget=null;relationshipFilter='all';familyView='read';mode='walk';selected=[];
    render();
  }
  function jumpTimelineBand(bandId) {
    if (mapJourney) { leaveMapTree(); finishMapAnimation(); }
    const band = timelineBands.find(item=>item.id === bandId);
    if (!band) return;
    const scale = $('#gardenViewport').clientWidth < 400 ? .85 : 1;
    view = {scale,x:timelineContent === 'families' ? 20-band.x*scale : 16,y:20-band.y*scale};
    applyView();
    $('#timelineBand').value = band.id;
  }
  function renderTimeline() {
    const canvas = $('#treeCanvas'); canvas.replaceChildren(); anchors = new Map();
    if (timelineContent === 'families') { renderOrchard(true); return; }
    const timeline = data.hillsideTimeline(state,familyId,timelineGrouping);
    const shown = state.people.filter(person=>!familyId || person.treeId === familyId);
    if (!shown.some(person=>person.id === timelineFocus)) timelineFocus = null;
    timelineBands = timeline.bands.map((band,index)=>({...band,y:240+index*300}));
    const width = Math.max(420,$('#gardenViewport').clientWidth-32,...timelineBands.map(band=>band.entries.length*228+60));
    const height = 240+timelineBands.length*300+190;
    const terrain = svgElement('svg',{class:'timeline-terrain',width,height,'aria-hidden':'true'});
    terrain.innerHTML = '<rect width="100%" height="100%" fill="#d6e9e4"/><path d="M0 230 L' + width*.13 + ' 170 L' + width*.32 + ' 25 L' + width*.52 + ' 160 L' + width*.7 + ' 80 L' + width + ' 245 V' + height + ' H0Z" fill="#879e91"/><path d="M' + width*.22 + ' 103 L' + width*.32 + ' 25 L' + width*.43 + ' 99 L' + width*.35 + ' 83 L' + width*.3 + ' 96Z" fill="#eef4e9"/><path d="M0 235 Q' + width*.35 + ' 135 ' + width + ' 255 V' + height + ' H0Z" fill="#b7ce91"/>';
    canvas.append(terrain);
    const summit = document.createElement('div'); summit.className = 'timeline-summit';
    summit.innerHTML = '<span>THE FAMILY HILLSIDE</span><strong>From roots to new generations</strong><small>' + (timeline.count ? timeline.count + ' people · ' + timelineBands.length + ' terraces' : 'Add people and their stories to begin') + '</small>';
    canvas.append(summit);
    timelineBands.forEach(band=>{
      const terrace = document.createElement('section'); terrace.className = 'timeline-terrace' + (band.undated ? ' undated-terrace' : '');
      terrace.dataset.band = band.id;
      Object.assign(terrace.style,{left:'20px',top:band.y+'px',width:(width-40)+'px',height:'280px'});
      terrace.innerHTML = '<h3>' + escape(band.label) + '</h3><p>' + (band.undated ? 'Not placed in time · blank, ranged or unclear birth years' : timelineGrouping === 'generation' ? 'Relative generation, not a calendar date' : 'Born ' + band.value + '–' + (band.value+9) + (band.gap ? ' · ' + band.gap/10 + ' empty decades skipped above' : '')) + '</p>';
      canvas.append(terrace);
      band.entries.forEach((entry,index)=>{
        const person = people(entry.personId), point = {x:42+index*228,y:band.y+90,width:190,height:168};
        anchors.set(person.id,point);
        const card = document.createElement('button');
        card.className = 'person-card timeline-person' + (person.id === timelineFocus ? ' timeline-selected' : '');
        card.dataset.action = 'timeline-person'; card.dataset.value = person.id;
        card.setAttribute('aria-label',person.name + ', ' + band.label + ', ' + family(person.treeId).name + '. Open profile and relatives.');
        Object.assign(card.style,{left:point.x+'px',top:point.y+'px',height:point.height+'px'});
        const direct = state.links.find(link=>link.type === 'parent' && (link.from === timelineFocus && link.to === person.id || link.to === timelineFocus && link.from === person.id));
        const role = person.id === timelineFocus ? '' : direct ? (direct.from === person.id ? 'Parent' : 'Child') + ' of ' + people(timelineFocus).name : 'Open profile & relatives';
        card.innerHTML = '<span class="person-top"><img src="assets/family-tree.svg" alt=""><strong>' + escape(person.name) + '</strong></span><small>' + escape(family(person.treeId).name) + '<br>' + escape(person.birthYear ? 'Born ' + person.birthYear : 'Birth year not recorded') + (entry.birth?.approximate ? ' · Approximate' : '') + '</small>' + (role ? '<span class="relationship-badge">' + escape(role) + '</span>' : '');
        card.onfocus = ()=>{ if (card.matches(':focus-visible')) focusPerson(person.id); };
        canvas.append(card);
      });
    });
    const wires = svgElement('svg',{class:'timeline-wires',width,height,'aria-hidden':'true'});
    state.links.filter(link=>link.type === 'parent' && timelineFocus && [link.from,link.to].includes(timelineFocus) && anchors.has(link.from) && anchors.has(link.to)).forEach((link,index)=>{
      const parent = anchors.get(link.from), child = anchors.get(link.to), rail = 12+index%3*4;
      const path = 'M'+(parent.x+95)+' '+(parent.y+168)+' V'+(parent.y+178)+' H'+rail+' V'+(child.y-12)+' H'+(child.x+95)+' V'+child.y;
      wires.append(svgElement('path',{d:path,class:'timeline-parent-link' + (timeline.conflicts.includes(link.id) ? ' date-conflict' : '') + (link.kind && link.kind !== 'birth' ? ' nonbirth' : '')}));
    });
    canvas.append(wires);
    const continuation = document.createElement('div'); continuation.className = 'timeline-continuation';
    continuation.style.top = (height-170)+'px';
    continuation.innerHTML = '<strong>Your story keeps growing ↓</strong><p>New dated people and later generations add terraces below. Earlier records can extend the hilltop too.</p>' + action('timeline-grow','Choose a person to add relatives');
    canvas.append(continuation);
    worldBounds = {x:0,y:0,width,height};
    $('#timelineTools').innerHTML = '<div class="timeline-control-grid"><label for="timelineGrouping">Arrange the hillside<select id="timelineGrouping"><option value="decade"' + (timelineGrouping === 'decade' ? ' selected' : '') + '>By birth decade</option><option value="generation"' + (timelineGrouping === 'generation' ? ' selected' : '') + '>By recorded generation</option></select></label><label for="timelineBand">Jump to terrace<select id="timelineBand"><option value="">Choose a terrace</option>' + options(timelineBands.map(band=>({id:band.id,name:band.label+' · '+band.entries.length+' people'})),null) + '</select></label><label for="timelinePerson">Find a person<select id="timelinePerson"><option value="">Choose a person</option>' + options(shown,timelineFocus) + '</select></label></div><div class="timeline-actions">' + action('timeline-top','Hilltop') + action('timeline-latest','Latest terrace') + (timelineFocus ? action('timeline-grow','Profile & add relatives') : '') + '</div><details class="timeline-explanation"><summary>How the hillside works</summary><p>People in the same decade or recorded generation share a terrace. Decades use birth years, not guesses from relationships. Approximate years are marked; unclear dates stay in a separate area below, not the newest decade. Generation numbers are relative to recorded roots, not shared dates across families. Empty decades are skipped and terrace spacing is illustrative, not a time scale.</p><p>Choose a person to highlight their recorded parent/child links. Full relationship explanations are in the profile. Attached joint-family trees remain together in Family garden; the timeline places individual people.</p></details>' + (timeline.conflicts.length && timelineGrouping === 'decade' ? '<p class="timeline-warning" role="status">' + timeline.conflicts.length + ' parent/child date order' + (timeline.conflicts.length === 1 ? ' needs' : 's need') + ' review: a child is dated the same year or earlier than a parent. Records have not been changed.</p>' : '') + (!timeline.count ? '<p class="hint">No people in this family yet. Add a person in Family garden to start the hillside.</p>' : '');
    $('#timelineGrouping').onchange = event=>{ timelineGrouping = event.target.value; renderGarden(); fitView(); $('#timelineGrouping').focus(); };
    $('#timelineBand').onchange = event=>jumpTimelineBand(event.target.value);
    $('#timelinePerson').onchange = event=>{ timelineFocus = event.target.value || null; renderGarden(); if (timelineFocus) focusPerson(timelineFocus); $('#timelinePerson').focus(); };
    renderTimelineSwitch();
  }
  function renderTimelineSwitch() {
    const switcher = document.createElement('div'); switcher.className = 'family-view-bar hillside-view-switch';
    switcher.innerHTML = '<div class="family-view-switch" role="group" aria-label="Hillside view">' + ['families','people'].map(value=>'<button type="button" data-action="timeline-content" data-value="'+value+'" aria-pressed="'+(timelineContent === value)+'">'+(value === 'families' ? 'Family trees' : 'People timeline')+'</button>').join('')+'</div>';
    $('#timelineTools').prepend(switcher);
    for (const [selector,title] of [['#timelineGrouping','Arrange hillside'],['#timelineBand','Find a slope'],['#timelinePerson','Find a person']]) if ($(selector)) enhancePicker($(selector),title);
  }
  function renderHillside(arrangement) {
    const canvas = $('#treeCanvas');
    const {width,height,bands} = arrangement;
    timelineBands = bands;
    bands.forEach(band=>{
      const sign = document.createElement('div'); sign.className = 'hillside-era'; sign.dataset.band = band.id;
      Object.assign(sign.style,{left:band.x+'px',top:band.y+'px'});
      sign.textContent = band.label; canvas.append(sign);
    });
    worldBounds = {x:0,y:0,width,height};
    $('#timelineTools').innerHTML = '<div class="hillside-controls"><label for="timelineGrouping">Place tree roots<select id="timelineGrouping"><option value="decade"'+(timelineGrouping === 'decade' ? ' selected' : '')+'>By earliest birth decade</option><option value="generation"'+(timelineGrouping === 'generation' ? ' selected' : '')+'>By recorded root generation</option></select></label><label for="timelineBand">Travel to<select id="timelineBand"><option value="">Choose a slope</option>'+options(bands.map(band=>({id:band.id,name:band.label})),null)+'</select></label>'+action('timeline-top','Fit hillside')+'</div><details class="timeline-explanation"><summary>How trees are placed</summary><p>Each family stays a whole tree. Its earliest known birth sets its slope, not a guessed founding date. Attached joint-family trees stay together using their earliest recorded birth. Families without clear dates stay in Roots to discover. Generation mode uses recorded links, not calendar years. Heights are illustrative; missing decades are compressed. Tap a tree for a compact family diagram, then use Family hillside to return.</p></details>';
    $('#timelineGrouping').onchange = event=>{ timelineGrouping = event.target.value; if (mapJourney) leaveMapTree(); renderGarden(); fitView(); };
    $('#timelineBand').onchange = event=>jumpTimelineBand(event.target.value);
    renderTimelineSwitch();
  }
  function treeIllustration(growth, index) {
    const gradient = 'canopy-' + index;
    const branchCount = Math.min(12, growth.branches);
    const height = Math.min(60, Math.max(0, growth.generations - 1) * 15);
    const branches = Array.from({length:branchCount}, (_, branch) => {
      const side = branch % 2 ? 1 : -1;
      const tier = Math.floor(branch / 2);
      return {x:180 + side * (68 + tier % 3 * 17) * growth.spread, y:214 - tier * 19 - height / 2};
    });
    const crown = [{x:180,y:140 - height / 2}, ...branches];
    const foliage = crown.map((point, position) => '<g transform="translate(' + point.x + ' ' + point.y + ') scale(' + (position ? .84 : 1.15) + ')"><path d="M-47 24C-72 12-66-18-46-27C-48-48-22-61-6-51C12-72 43-55 44-35C70-35 78-7 60 7C69 29 43 50 26 39C7 58-20 46-25 37C-41 44-57 36-47 24Z" fill="url(#' + gradient + ')" stroke="#376c3d" stroke-width="2.5"/><path d="M-40-25q12-16 25-10M3-43q20-11 30 4M-35 11q12-14 25-7" fill="none" stroke="#d3e895" stroke-width="6" stroke-linecap="round" opacity=".35"/></g>').join('');
    const limbs = branches.map(point => '<path d="M180 290 Q180 ' + (point.y + 38) + ' ' + point.x + ' ' + point.y + '" stroke="#795336" stroke-width="' + (8 + growth.trunk * 3) + '" fill="none" stroke-linecap="round"/>').join('');
    return '<svg class="family-tree-art" viewBox="0 0 360 390" aria-hidden="true"><defs><radialGradient id="' + gradient + '" cx="32%" cy="22%" r="82%"><stop stop-color="#bfdb75"/><stop offset=".48" stop-color="#7bb849"/><stop offset="1" stop-color="#398347"/></radialGradient></defs><g class="tree-plinth"><ellipse cx="180" cy="357" rx="143" ry="22" fill="#284e3020"/><path d="M27 331v9c0 44 306 44 306 0v-9" fill="#708a59"/><ellipse cx="180" cy="331" rx="153" ry="34" fill="#a3bf7a"/><ellipse cx="180" cy="334" rx="91" ry="17" fill="#6c905b" opacity=".4"/></g><g transform="translate(180 338) scale(' + growth.scale + ') translate(-180 -338)">' + foliage + limbs + '<path d="M154 338q25-65 17-165h18q-3 100 27 165l-25-8-13 9-7-10z" fill="#8c6340" stroke="#674a33" stroke-width="2"/><path d="M181 312q5-49 0-108" fill="none" stroke="#c49b68" stroke-width="5" stroke-linecap="round"/></g><path d="m62 335-5-14m5 14 6-10m227 3 5-13m-5 13-6-8" stroke="#527f47" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
  }
  function houseEditor(treeId, houseId) {
    const original = state.houses.find(house => house.id === houseId);
    if (!state.trees.length || houseId && !original) return;
    openEditor(original ? 'Edit this home' : 'A home in your neighborhood',
      'A named home beside a family tree. Labels do not create family relationships, invitations or access. No exact address is needed.',
      field('name', 'House or household name', original?.name || '', 'text', 'required maxlength="150" placeholder="e.g. Aunt Meera’s home"') +
      select('treeId', 'Beside this family tree', state.trees, original?.treeId || treeId || state.trees[0].id) +
      field('relationship', 'How you know them · optional', original?.relationship || '', 'text', 'maxlength="300" placeholder="e.g. relatives, grandparents, neighbors"') +
      field('location', 'City or area · optional', original?.location || '', 'text', 'maxlength="300"') +
      '<p class="hint">Save details only with permission. Homes stay in this browser and local backups, not shared circles. Their position is illustrative, not a map address.</p>' +
      (original ? action('remove-house', 'Remove this home', original.id, 'text-button') : ''), form => {
        commit(next => {
          const details = {name:required(form.get('name'), 'a house name'), treeId:form.get('treeId'), relationship:String(form.get('relationship')).trim(), location:String(form.get('location')).trim()};
          if (original) Object.assign(next.houses.find(house => house.id === original.id), details);
          else next.houses.push({id:data.id('house'), ...details});
        }, 'Home saved locally.');
        fitView();
      }, original ? 'Save home' : 'Add home');
  }
  function removeHouse(houseId) {
    const house = state.houses.find(item => item.id === houseId);
    if (!house) return;
    openEditor('Remove ' + house.name + '?', 'Only this home marker is removed. People and relationships stay unchanged. Undo can restore the home.', '', () => {
      commit(next => { next.houses = next.houses.filter(item => item.id !== houseId); }, 'Home removed.');
      fitView();
    }, 'Remove home');
  }
  function jointFamilyEditor(jointId, treeId) {
    const original = state.jointFamilies.find(joint => joint.id === jointId);
    if (state.trees.length < 2) { notify('Create a second family tree before attaching them.'); return; }
    const first = original?.treeIds[0] || treeId || state.trees[0].id;
    const second = original?.treeIds[1] || state.trees.find(tree => tree.id !== first).id;
    openEditor(original ? 'Manage joint family' : 'Attach two family trees',
      'Two distinct trees, joined by shared roots. This is a household label, not proof of a relationship or shared account access.',
      field('name','Joint family name',original?.name || '', 'text','required maxlength="150" placeholder="e.g. Our joint family"') +
      select('firstTree','First family tree',state.trees,first) + select('secondTree','Second family tree',state.trees,second) +
      '<p class="hint">Each tree keeps its own people, shape and homes. A tree can belong to one attached pair. People, recorded relationships and circle permissions will not be merged. This setting stays local and is included in garden backups.</p>' +
      (original ? action('detach-joint','Separate these trees',original.id,'text-button') : ''), form => {
        commit(next => {
          const details = {name:required(form.get('name'),'a joint family name'),treeIds:[form.get('firstTree'),form.get('secondTree')]};
          if (original) Object.assign(next.jointFamilies.find(joint => joint.id === original.id),details);
          else next.jointFamilies.push({id:data.id('joint'),...details});
        },'Joint family saved. People and sharing permissions are unchanged.');
        openFamily(null);
      },'Save joint family');
  }
  function detachJointFamily(jointId) {
    const joint = state.jointFamilies.find(item => item.id === jointId);
    if (!joint) return;
    openEditor('Separate these trees?', 'Only the joint-family grouping is removed. All people, homes and relationships stay unchanged. Undo can restore the attached trees.',
      '<p class="preview">' + escape(joint.name) + '</p>', () => {
        commit(next => { next.jointFamilies = next.jointFamilies.filter(item => item.id !== jointId); },'Trees separated. People and relationships kept.');
        openFamily(null);
      },'Separate trees');
  }
  function renderOrchard(hillside = false) {
    const canvas = $('#treeCanvas');
    const nodes = new Map(), sizes = new Map();
    const narrow = $('#gardenViewport').clientWidth < 720;
    data.orchardGroups(state).filter(group=>!hillside || !familyId || group.treeIds.includes(familyId)).forEach(group => {
      const groupNode = document.createElement('article');
      groupNode.className = 'orchard-group' + (group.jointId ? ' joint-family' : '') + (narrow ? ' compact-orchard' : '') + (hillside ? ' hillside-grove' : '');
      groupNode.dataset.group = group.id;
      if (group.jointId) groupNode.innerHTML = '<div class="joint-heading"><span>JOINT FAMILY · TWO ATTACHED TREES</span><strong>' + escape(group.name) + '</strong>' + action('edit-joint','Manage joint family',group.jointId,'text-button') + '</div>';
      const grove = document.createElement('div');
      grove.className = 'joint-trees';
      if (group.jointId) grove.innerHTML = '<svg class="joint-roots" viewBox="0 0 696 368" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="348" cy="330" rx="340" ry="30" fill="#65824d" opacity=".28"/><path d="M170 310 C245 310 260 343 348 336 C435 343 450 310 526 310" fill="none" stroke="#715237" stroke-width="18" stroke-linecap="round"/><path d="M170 305 C245 305 260 338 348 331 C435 338 450 305 526 305" fill="none" stroke="#bd9564" stroke-width="6" stroke-linecap="round"/></svg>';
      group.treeIds.forEach(treeId => {
      const tree = family(treeId), index = state.trees.indexOf(tree);
      const growth = data.treeGrowth(state, tree.id);
      const plot = document.createElement('article');
      plot.className = 'neighborhood-plot';
      const node = document.createElement('button');
      node.className = 'orchard-tree variant-' + index % 2;
      node.dataset.action = 'enter-tree'; node.dataset.value = tree.id;
      node.setAttribute('aria-label', 'Explore ' + tree.name);
      node.innerHTML = treeIllustration(growth, index) + '<strong>' + escape(tree.name) + '</strong><small>' + growth.count + (growth.count === 1 ? ' person' : ' people') + ' · ' + growth.generations + (growth.generations === 1 ? ' generation' : ' generations') + '</small><small>' + growth.branches + ' parent–child connections</small><span class="enter-tree">Explore family →</span>';
      plot.append(node);
      const houses = state.houses.filter(house => house.treeId === tree.id);
      if (houses.length) {
        const lane = document.createElement('div');
        lane.className = 'house-lane';
        lane.innerHTML = houses.map(house => '<button class="house-marker" data-action="edit-house" data-value="' + escape(house.id) + '"><img src="assets/neighborhood-house.svg" alt="" draggable="false"><strong>' + escape(house.name) + '</strong><small>' + escape(house.relationship || 'Family neighborhood') + '</small>' + (house.location ? '<small>' + escape(house.location) + '</small>' : '') + '<span>Edit home</span></button>').join('');
        plot.append(lane);
      }
      grove.append(plot);
      });
      groupNode.append(grove); canvas.append(groupNode); nodes.set(group.id,groupNode);
      sizes.set(group.id, {width:groupNode.offsetWidth,height:groupNode.offsetHeight});
    });
    const arrangement = hillside ? data.hillsideOrchardLayout(state,sizes,timelineGrouping,familyId) : data.groupedOrchardLayout(state, sizes, narrow);
    let right = 30, bottom = 20;
    arrangement.positions.forEach((point, treeId) => {
      Object.assign(nodes.get(treeId).style, {left:point.x + 'px', top:point.y + 'px'});
      right = Math.max(right, point.x + point.width); bottom = Math.max(bottom, point.y + point.height);
    });
    const signals = svgElement('svg', {class:'orchard-signals', width:Math.max(1400,right), height:Math.max(1000,bottom)});
    arrangement.edges.forEach(edge => {
      const first = arrangement.positions.get(edge.from), second = arrangement.positions.get(edge.to);
      const start = {x:first.x + first.width / 2, y:first.y + Math.min(300,first.height / 2)}, end = {x:second.x + second.width / 2, y:second.y + Math.min(300,second.height / 2)};
      let path;
      if (first.x + first.width <= second.x || second.x + second.width <= first.x) {
        const middle = first.x < second.x ? (first.x + first.width + second.x) / 2 : (second.x + second.width + first.x) / 2;
        path = 'M' + start.x + ' ' + start.y + ' H' + middle + ' V' + end.y + ' H' + end.x;
      } else {
        const outside = Math.max(first.x + first.width, second.x + second.width) + 18;
        path = 'M' + start.x + ' ' + start.y + ' H' + outside + ' V' + end.y + ' H' + end.x;
        right = Math.max(right, outside);
      }
      const line = svgElement('path', {d:path, style:'stroke-width:' + Math.min(6, 1.5 + edge.strength * .4)});
      const title = svgElement('title'); title.textContent = edge.count + ' recorded connections'; line.append(title); signals.append(line);
      [start,end].forEach(point => signals.append(svgElement('circle', {cx:point.x,cy:point.y,r:6}), svgElement('circle',{cx:point.x,cy:point.y,r:12,opacity:.4})));
    });
    canvas.prepend(signals);
    worldBounds = {x:30, y:20, width:right - 30, height:bottom - 20};
    if (hillside) renderHillside(arrangement);
    renderLandscape(arrangement,nodes,hillside);
  }
  function renderLandscape(arrangement, nodes, hillside) {
    const canvas = $('#treeCanvas');
    const canvasRect = canvas.getBoundingClientRect();
    const plots = [...arrangement.positions].map(([groupId,point])=>{
      const roots = [...nodes.get(groupId).querySelectorAll('.family-tree-art')].map(art=>{
        const rect = art.getBoundingClientRect();
        const width = rect.width/view.scale, height = rect.height/view.scale;
        const scale = Math.min(width/360,height/390);
        return {x:(rect.left-canvasRect.left)/view.scale+width/2,y:(rect.top-canvasRect.top)/view.scale+(height-390*scale)/2+338*scale,radius:135*scale};
      });
      return {id:groupId,...point,roots};
    });
    const landscape = window.GardenLandscape.create(plots,arrangement.edges,hillside);
    const bounds = landscape.bounds;
    const terrain = svgElement('svg',{class:'world-terrain'+(hillside ? ' timeline-terrain hillside-terrain' : ''),width:bounds.width,height:bounds.height,viewBox:[bounds.x,bounds.y,bounds.width,bounds.height].join(' '),'aria-hidden':'true'});
    Object.assign(terrain.style,{left:bounds.x+'px',top:bounds.y+'px'});
    terrain.innerHTML = '<defs><linearGradient id="livingGround" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d4e8ad"/><stop offset="1" stop-color="#91bd7c"/></linearGradient><linearGradient id="livingSlope" x1="1" y1="0" x2="0" y2=".8"><stop stop-color="#d0df95"/><stop offset=".4" stop-color="#95b875"/><stop offset="1" stop-color="#557f58"/></linearGradient></defs>';
    if (landscape.hill) {
      terrain.append(svgElement('path',{d:landscape.hill.surface,class:'terrain-hill'}));
      landscape.terraces.forEach(row=>terrain.append(svgElement('path',{d:row.contour,class:'terrain-terrace'})));
    }
    landscape.paths.forEach(trail=>{
      terrain.append(svgElement('path',{d:trail.d,class:'terrain-path-edge'}),svgElement('path',{d:trail.d,class:'terrain-path','data-from':trail.from,'data-to':trail.to}));
    });
    landscape.patches.forEach(patch=>{
      const group = svgElement('g',{'data-terrain-group':patch.id,class:'terrain-plot'});
      if (!hillside) group.append(svgElement('path',{d:patch.surface,class:'terrain-earth',transform:'translate(0 9)'}),svgElement('path',{d:patch.surface,class:'terrain-grass'}),svgElement('path',{d:patch.contour,class:'terrain-contour'}));
      patch.roots.forEach(root=>{
        group.append(svgElement('ellipse',{cx:root.x,cy:root.y+5,rx:root.radius,ry:root.radius*.19,class:'terrain-root-shadow'}));
        for (const side of [-1,1]) {
          const x = root.x+side*root.radius*.9, y = root.y+18;
          group.append(svgElement('path',{d:'M'+x+' '+y+' l-5 -10 m5 10 l7 -7',class:'terrain-grass-tuft'}));
        }
      });
      terrain.append(group);
    });
    canvas.prepend(terrain);
  }
  function renderPeople(dragged = null) {
    const canvas = $('#treeCanvas');
    const activeRecords = [...relationships.keys()].filter(personId => !relationshipTarget || personId === relationshipTarget).flatMap(personId => matchingRelationships(personId));
    const highlightedPeople = new Set([relationshipFocus, ...activeRecords.flatMap(record => record.path)]);
    const highlightedLinks = new Set(activeRecords.flatMap(record => record.links));
    const relatedTrees = new Set([...relationships.values()].flatMap(records => records.flatMap(record => record.path.map(personId => people(personId).treeId))));
    relatedTrees.add(familyId);
    const diagramMembers = relationshipFocus ? state.people.filter(person => relatedTrees.has(person.treeId)) : [];
    const diagramState = relationshipFocus ? {...state, people:state.people.map(person => relatedTrees.has(person.treeId) ? {...person,treeId:familyId} : person)} : state;
    const visible = state.trees.filter(tree => relationshipFocus ? tree.id === familyId : mode === 'connect' || mode === 'arrange' || !familyId || familyId === tree.id);
    let automaticLeft = 30, maxRight = 0, maxBottom = 0, minLeft = Infinity, minTop = Infinity;
    visible.forEach(tree => {
      const layout = window.RelationshipDiagram.space(data.compactLayout(diagramState, tree.id));
      const left = mode === 'arrange' ? dragged?.id === tree.id ? dragged.x : tree.x : automaticLeft;
      const top = mode === 'arrange' ? dragged?.id === tree.id ? dragged.y : tree.y : 30;
      automaticLeft += layout.width + 130;
      const node = document.createElement('article');
      node.className = 'family compact-family'; node.dataset.tree = tree.id;
      Object.assign(node.style,{left:left + 'px',top:top + 'px',width:layout.width + 'px',height:(layout.height + 95) + 'px'});
      const generations = [...new Set([...layout.positions.values()].map(point => point.generation))];
      generations.forEach(generation => {
        const heading = document.createElement('div');
        heading.className = 'generation-label'; heading.style.top = ((generation - 1) * 196 + 4) + 'px';
        heading.textContent = 'Generation ' + generation;
        node.append(heading);
      });
      const shownPeople = relationshipFocus ? diagramMembers : members(tree.id);
      shownPeople.forEach(person => {
        const point = layout.positions.get(person.id);
        anchors.set(person.id,{...point,x:left + point.x,y:top + point.y});
        const card = document.createElement('button');
        card.className = 'person-card' + (selected.includes(person.id) ? mode === 'connect' ? ' connecting' : ' selected' : '');
        const relative = matchingRelationships(person.id)[0] || relationships.get(person.id)?.[0];
        const badge = relationshipFocus === person.id ? '' : relationshipSummary(matchingRelationships(person.id)) || relative?.label || (relationshipFocus ? 'Relationship not known' : 'Generation ' + point.generation);
        if (relationshipFocus) {
          card.classList.add(highlightedPeople.has(person.id) ? 'kinship-active' : 'kinship-context');
          if (relationshipFocus === person.id) card.classList.add('kinship-focus');
          card.dataset.relationship = relative?.role || '';
        }
        card.dataset.action = 'person'; card.dataset.value = person.id; card.title = [person.name,badge].filter(Boolean).join(' · ');
        card.setAttribute('aria-label', [person.name,badge].filter(Boolean).join(', '));
        if (relationshipFocus) card.setAttribute('aria-pressed',String(relationshipFocus === person.id));
        Object.assign(card.style,{left:point.x + 'px',top:point.y + 'px',width:point.width + 'px',height:point.height + 'px'});
        card.innerHTML = '<span class="person-top">' + avatar(person.name,person.photo) + '<strong>' + escape(person.name) + '</strong></span>' + (badge ? '<span class="relationship-badge">' + escape(badge) + '</span>' : '');
        node.append(card);
      });
      const label = document.createElement('button');
      label.className = 'family-label'; label.dataset.action = 'family-details'; label.dataset.value = tree.id;
      label.style.top = (layout.height + 24) + 'px';
      label.innerHTML = (relationshipFocus ? 'Relationship view' : escape(tree.name)) + '<small>' + shownPeople.length + ' people · ' + layout.generations + ' generations' + (relationshipFocus ? ' · ' + relatedTrees.size + ' family trees, not merged' : '') + '</small>';
      node.append(label); canvas.append(node);
      const familyHeight = layout.height + 24 + label.offsetHeight;
      node.style.height = familyHeight + 'px';
      maxRight = Math.max(maxRight,left + layout.width); maxBottom = Math.max(maxBottom,top + familyHeight);
      minLeft = Math.min(minLeft,left); minTop = Math.min(minTop,top);
    });
    const wires = svgElement('svg',{class:'wires',width:Math.max(360,maxRight + 110),height:Math.max(220,maxBottom + 30)});
    const strokes = [];
    const stroke = (path, links, type, labelled = true) => {
      const active = !!relationshipFocus && links.some(link => highlightedLinks.has(link.id));
      const line = svgElement('path',{d:path,class:'wire ' + type + (active ? ' kinship-wire' : relationshipFocus ? ' context-wire' : '')});
      const title = svgElement('title'); title.textContent = links.map(summary).join(' '); line.append(title);
      strokes.push({line,active,links,labelled});
    };
    const parentGroups = new Map();
    state.people.forEach(person => {
      const child = anchors.get(person.id);
      if (!child) return;
      const links = state.links.filter(link => link.type === 'parent' && link.to === person.id && anchors.has(link.from) && child.y - anchors.get(link.from).y === 196);
      if (!links.length) return;
      const parents = links.map(link => anchors.get(link.from));
      if (parents.some(parent => parent.y !== parents[0].y || child.y - parent.y !== 196)) return;
      const key = JSON.stringify([child.y, ...links.map(link => link.from).sort()]);
      if (!parentGroups.has(key)) parentGroups.set(key, []);
      parentGroups.get(key).push({child,links});
    });
    const groupedLinks = new Set();
    parentGroups.forEach(children => {
      const links = children.flatMap(child => child.links);
      links.forEach(link => groupedLinks.add(link.id));
      const parentIds = [...new Set(links.map(link => link.from))];
      const parents = parentIds.map(personId => anchors.get(personId));
      const middle = parents.reduce((sum, point) => sum + point.x + point.width / 2, 0) / parents.length;
      const junction = Math.max(...parents.map(point => point.y + point.height)) + 12;
      const bus = children[0].child.y - 18;
      parents.forEach((parent,index) => stroke('M' + (parent.x + parent.width / 2) + ' ' + (parent.y + parent.height) + ' V' + junction + ' H' + middle, links.filter(link => link.from === parentIds[index]), 'parent', false));
      children.forEach(({child,links:childLinks}) => stroke('M' + middle + ' ' + junction + ' V' + bus + ' H' + (child.x + child.width / 2) + ' V' + child.y, childLinks, 'parent' + (childLinks.some(link => link.kind && link.kind !== 'birth') ? ' nonbirth' : '')));
    });
    state.links.forEach((link,index) => {
      const from = anchors.get(link.from), to = anchors.get(link.to);
      if (!from || !to || groupedLinks.has(link.id)) return;
      let path;
      if (link.type === 'parent') {
        const outside = maxRight + 30 + index % 8 * 10;
        path = 'M' + (from.x + from.width / 2) + ' ' + (from.y + from.height) + ' V' + (from.y + from.height + 15) + ' H' + outside + ' V' + (to.y - 12) + ' H' + (to.x + to.width / 2) + ' V' + to.y;
      } else if (from.y === to.y && Math.abs(from.x - to.x) <= 304) {
        const left = from.x < to.x ? from : to, right = from.x < to.x ? to : from;
        path = 'M' + (left.x + left.width) + ' ' + (left.y + left.height / 2) + ' H' + right.x;
      } else if (from.y === to.y) {
        const above = from.y - 10;
        path = 'M' + (from.x + from.width / 2) + ' ' + from.y + ' V' + above + ' H' + (to.x + to.width / 2) + ' V' + to.y;
      } else {
        const outside = maxRight + 30 + index % 8 * 10;
        path = 'M' + (from.x + from.width / 2) + ' ' + (from.y + from.height) + ' V' + (from.y + from.height + 15) + ' H' + outside + ' V' + (to.y - 12) + ' H' + (to.x + to.width / 2) + ' V' + to.y;
      }
      stroke(path, [link], link.type + (people(link.from).treeId !== people(link.to).treeId ? ' cross' : '') + (link.kind && link.kind !== 'birth' ? ' nonbirth' : ''));
    });
    strokes.sort((first,second) => Number(first.active) - Number(second.active)).forEach(({line}) => wires.append(line));
    canvas.prepend(wires);
    const labelObstacles=[...anchors.values(),...visible.flatMap(tree=>{const node=canvas.querySelector('[data-tree="'+tree.id+'"]');return [...node.querySelectorAll('.generation-label,.family-label')].map(label=>({x:node.offsetLeft+label.offsetLeft,y:node.offsetTop+label.offsetTop,width:label.offsetWidth,height:label.offsetHeight}));})];
    const labelled=window.RelationshipDiagram.annotate(wires,strokes.filter(stroke=>stroke.labelled),labelObstacles,state);
    maxRight=Math.max(maxRight,labelled.right);maxBottom=Math.max(maxBottom,labelled.bottom);
    minLeft=Math.min(minLeft,labelled.left);minTop=Math.min(minTop,labelled.top);
    worldBounds = {x:Number.isFinite(minLeft) ? minLeft : 0,y:Number.isFinite(minTop) ? minTop : 0,width:maxRight - (Number.isFinite(minLeft) ? minLeft : 0),height:maxBottom - (Number.isFinite(minTop) ? minTop : 0)};
  }
  function renderPanel() {
    const panel = $('#familyPanel'), tree = family(familyId);
    const jointActions = '<div class="panel-section"><h3>Joint families</h3><p class="panel-note">Attach two trees with shared roots. Each keeps its own people and shape.</p>' + state.jointFamilies.filter(joint => !tree || joint.treeIds.includes(tree.id)).map(joint => action('edit-joint',joint.name,joint.id)).join('') + (state.trees.length > 1 && (!tree || !state.jointFamilies.some(joint => joint.treeIds.includes(tree.id))) ? action('add-joint','+ Attach two trees',tree?.id || '','text-button') : '') + '</div>';
    const familyList = '<div class="family-list">' + state.trees.map(item => '<button class="family-entry" data-action="open-tree" data-value="' + escape(item.id) + '"><img src="assets/family-tree.svg" alt=""><div><strong>' + escape(item.name) + '</strong><small>' + members(item.id).length + (members(item.id).length === 1 ? ' person' : ' people') + '</small></div><span aria-hidden="true">↗</span></button>').join('') + '</div>';
    if (!tree) {
      panel.innerHTML = '<div class="panel-header"><h2>Families</h2><span class="count">' + state.trees.length + '</span></div>' + familyList +
        '<div class="garden-stats" aria-label="Garden totals"><div><strong>' + state.people.length + '</strong><span>People</span></div><div><strong>' + state.links.length + '</strong><span>Connections</span></div><div><strong>' + state.houses.length + '</strong><span>Homes</span></div></div><details class="neighborhood-guide"><summary>How your neighborhood grows</summary><p class="panel-note">More recorded connections bring trees closer. Parent and partner links carry more layout weight than custom links. This is not emotional closeness or geographic distance, and never grants sharing access.</p><p class="panel-note">Trees grow with their people, generations and parent–child branches. Illustrations are simplified for large families; open a tree for exact relationships.</p></details><div class="panel-actions">' + action('new-tree','+ New family') + (state.trees.length ? action('add-house','+ Add a home') : '') + '</div>';
      panel.innerHTML += jointActions;
      return;
    }
    const cross = state.links.filter(link => people(link.from).treeId !== people(link.to).treeId && [people(link.from).treeId,people(link.to).treeId].includes(tree.id));
    const panelFocus = gardenView !== 'timeline' && mode === 'walk' ? people(relationshipFocus) || (familyView === 'read' ? members(tree.id)[0] : null) : null;
    const panelRelations = panelFocus ? panelFocus.id === relationshipFocus ? relationships : window.RelationshipLanguage.translate(data.kinship(state,panelFocus.id),state) : new Map();
    const memberLabel = person => {
      if (!panelFocus || person.id === panelFocus.id) return '';
      const records = panelRelations.get(person.id) || [];
      return [...new Set(records.map(record => {
        const kinds = (record.parentKinds || []).filter(kind => ['adoptive','step','unknown'].includes(kind));
        return record.label + (kinds.length ? ' ('+[...new Set(kinds)].map(kind => kind === 'unknown' ? 'parent type unknown' : kind).join(', ')+')' : '') + (record.uncertain ? ' · unconfirmed' : '');
      }))].join(' / ') || 'Relationship not known';
    };
    const connectedFamilies = new Map();
    cross.forEach(link => {
      const other = people(link.from).treeId === tree.id ? people(link.to) : people(link.from);
      if (!connectedFamilies.has(other.treeId)) connectedFamilies.set(other.treeId,[]);
      connectedFamilies.get(other.treeId).push(link);
    });
    panel.innerHTML = '<div class="panel-header"><h2>' + escape(tree.name) + '</h2><span class="count">' + members(tree.id).length + '</span></div>' +
      (mapJourney ? '<div class="family-quick-actions">' + (relationshipFocus ? action('profile','Person details',relationshipFocus) : '') + action('family-view','Read relationships','read') + '</div>' : '') +
      '<div class="family-quick-actions">' + action('family-circle','Invite family',tree.id,'primary') + action('add-member','+ Add person',tree.id) + action('family-history','Family history',tree.id) + '</div>' +
      '<div class="family-member-heading"><h3>Family members</h3>'+ (panelFocus ? '<p>Relationships to <strong>'+escape(panelFocus.name)+'</strong></p>' : '') +'</div><div class="member-list">' + members(tree.id).map(person => '<button class="member-entry" data-action="' + (mode === 'walk' ? familyView === 'tree' ? 'explore-relatives' : 'read-relatives' : 'jump-person') + '" data-value="' + escape(person.id) + '">' + avatar(person.name,person.photo) + '<div><strong>' + escape(person.name) + '</strong>' + (memberLabel(person) ? '<small>' + escape(memberLabel(person)) + '</small>' : '') + '</div><span>›</span></button>').join('') + '</div>' +
      '<details class="family-more-options"><summary>Family settings</summary><div class="panel-actions">' + action('rename-tree','Rename family',tree.id) + action('family-updates','Family memories',tree.id) + '</div>' +
      '<div class="panel-section"><h3>Homes & neighbors</h3><p class="panel-note">Named homes beside this tree in All trees. Locations are optional and local only.</p>' + state.houses.filter(house => house.treeId === tree.id).map(house => '<button class="connection-entry" data-action="edit-house" data-value="' + escape(house.id) + '">' + escape(house.name) + '<small>' + escape([house.relationship, house.location].filter(Boolean).join(' · ')) + '</small></button>').join('') + action('add-house','+ Add a home',tree.id,'text-button') + '</div>' + jointActions + '</details>' +
      (mode === 'arrange' ? '<div class="panel-section"><h3>Move this tree</h3><div class="profile-actions">' + ['left','right','up','down'].map(direction => action('nudge',direction,direction)).join('') + '</div></div>' : '') +
      '<div class="panel-section"><h3>Connected families</h3>' + ([...connectedFamilies].map(([treeId,links]) => '<button class="connection-entry" data-action="open-tree" data-value="' + escape(treeId) + '"><strong>' + escape(family(treeId).name) + '</strong>' + links.map(link => '<small>' + escape(summary(link)) + '</small>').join('') + '</button>').join('') || '<p class="panel-note">No connected families yet.</p>') + '</div>';
  }
  function renderSelection() {
    const bar = $('#selectionBar');
    bar.hidden = gardenView === 'timeline' || (familyId && familyView === 'read' && mode === 'walk') || !selected.length;
    bar.innerHTML = '<strong>' + escape(selected.map(personId => people(personId)?.name).join(' & ')) + '</strong>' +
      (mode === 'grow' && selected.length === 1 ? ['parent','child','partner','sibling'].map(relation => action('relative','+ ' + relation,relation + ':' + selected[0])).join('') : '') +
      (mode === 'connect' ? selected.length === 2 ? action('link-editor','Review connection','','primary') : '<span class="hint">Choose the second person.</span>' : action('profile','Open profile',selected[0])) + action('clear-selection','Clear','','text-button');
    $$('.person-card').forEach(card => { card.classList.toggle('selected',mode !== 'connect' && selected.includes(card.dataset.value)); card.classList.toggle('connecting',mode === 'connect' && selected.includes(card.dataset.value)); });
  }
  function finishMapAnimation() {
    if (!mapAnimation) return;
    const previous = mapAnimation;
    mapAnimation = null;
    previous.animations.forEach(animation => animation.cancel());
    previous.snapshot.remove();
    $('#garden').removeAttribute('aria-busy');
  }
  function mapSnapshot() {
    const snapshot = $('#treeCanvas').cloneNode(true);
    snapshot.removeAttribute('id');
    const identifiers = new Map();
    snapshot.querySelectorAll('[id]').forEach(element => {
      identifiers.set(element.id,'map-transition-'+element.id);
      element.id = identifiers.get(element.id);
    });
    snapshot.querySelectorAll('*').forEach(element => {
      [...element.attributes].forEach(attribute => {
        let value = attribute.value.replace(/url\(#([^)]*)\)/g,(match,identifier)=>identifiers.has(identifier) ? 'url(#'+identifiers.get(identifier)+')' : match);
        if (['href','xlink:href'].includes(attribute.name) && identifiers.has(value.slice(1))) value = '#'+identifiers.get(value.slice(1));
        if (value !== attribute.value) element.setAttribute(attribute.name,value);
      });
    });
    snapshot.classList.add('map-transition-snapshot');
    snapshot.inert = true;
    snapshot.setAttribute('aria-hidden','true');
    return snapshot;
  }
  function animateMapChange(snapshot, entering, point) {
    lastMapTransition = performance.now();
    if (state.settings.calm || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const viewport = $('#gardenViewport'), canvas = $('#treeCanvas');
    viewport.append(snapshot);
    const origin = point || {x:viewport.clientWidth/2,y:viewport.clientHeight/2};
    const factor = entering ? 1.5 : .86;
    const translation = 'translate(' + origin.x*(1-factor) + 'px,' + origin.y*(1-factor) + 'px) scale(' + factor + ') ';
    const animations = [
      snapshot.animate([{opacity:1,transform:snapshot.style.transform},{opacity:0,transform:translation+snapshot.style.transform}],{duration:320,easing:'cubic-bezier(.2,.7,.2,1)'}),
      canvas.animate([{opacity:0},{opacity:1}],{duration:320,easing:'ease-out'})
    ];
    const transition = {snapshot,animations};
    mapAnimation = transition;
    $('#garden').setAttribute('aria-busy','true');
    Promise.all(animations.map(animation=>animation.finished)).then(()=>{
      if (mapAnimation === transition) finishMapAnimation();
    }).catch(()=>{});
  }
  function enterMapTree(treeId, point) {
    if (!family(treeId) || mapAnimation || mode !== 'walk' || familyId && gardenView !== 'timeline') return;
    if (!point) {
      const tree = $$('.orchard-tree').find(element=>element.dataset.value === treeId);
      const bounds = tree?.getBoundingClientRect(), viewport = $('#gardenViewport').getBoundingClientRect();
      if (bounds) point = {x:bounds.left+bounds.width/2-viewport.left,y:bounds.top+bounds.height/2-viewport.top};
    }
    const snapshot = mapSnapshot();
    mapJourney = {treeId,view:{...view},gardenView,familyId,timelineContent};
    cameFromHillside = gardenView === 'timeline';
    gardenView = 'garden'; familyId = treeId; familyView = 'tree';
    relationshipFocus = members(treeId)[0]?.id || null;
    relationshipTarget = null; relationshipFilter = 'all'; selected = [];
    render(); fitView();
    $('#garden').focus({preventScroll:true});
    animateMapChange(snapshot,true,point);
  }
  function leaveMapTree() {
    if (!mapJourney) return;
    finishMapAnimation();
    const snapshot = mapSnapshot(), previous = mapJourney;
    mapJourney = null;
    gardenView = previous.gardenView; familyId = previous.familyId;
    timelineContent = previous.timelineContent; cameFromHillside = false;
    relationshipFocus = null; relationshipTarget = null; relationshipFilter = 'all'; selected = [];
    render(); view = previous.view; applyView();
    const tree = $$('.orchard-tree').find(element=>element.dataset.value === previous.treeId);
    (tree || $('#garden')).focus({preventScroll:true});
    animateMapChange(snapshot,false);
  }
  function navigateMapZoom(scale, point, allowExit = true) {
    if (mode !== 'walk') return false;
    const minimum = minimumZoom();
    if (allowExit && mapJourney && view.scale <= minimum*1.02 && scale < minimum*.96) {
      leaveMapTree(); return true;
    }
    if (mapJourney || familyId && gardenView !== 'timeline' || gardenView === 'timeline' && timelineContent !== 'families' || scale <= view.scale) return false;
    if (scale < Math.min(1.4,Math.max(.7,minimum*2.2))) return false;
    const viewport = $('#gardenViewport').getBoundingClientRect();
    const tree = $$('.orchard-tree').find(element=>{
      const bounds = element.getBoundingClientRect();
      return point.x+viewport.left >= bounds.left && point.x+viewport.left <= bounds.right && point.y+viewport.top >= bounds.top && point.y+viewport.top <= bounds.bottom;
    });
    if (!tree) return false;
    enterMapTree(tree.dataset.value,point);
    return true;
  }
  function applyView() {
    $('#gardenViewport').scrollLeft = 0;
    $('#gardenViewport').scrollTop = 0;
    const viewport={width:$('#gardenViewport').clientWidth,height:$('#gardenViewport').clientHeight};
    if (viewport.width && viewport.height) { view=window.RelationshipDiagram.constrain(view,worldBounds,viewport); lastViewport=viewport; }
    $('#treeCanvas').style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')';
    $('#zoomLevel').textContent = Math.round(view.scale * 100) + '%';
    $('#zoomIn').disabled = view.scale >= 2;
    const atMinimum = view.scale <= window.RelationshipDiagram.minimumScale(worldBounds,viewport)+.00001;
    $('#zoomOut').disabled = atMinimum && !mapJourney;
    $('#zoomOut').setAttribute('aria-label',atMinimum && mapJourney ? 'Zoom out to family trees' : 'Zoom out');
  }
  function minimumZoom() {
    const viewport=$('#gardenViewport');
    return viewport.clientWidth && viewport.clientHeight ? window.RelationshipDiagram.minimumScale(worldBounds,{width:viewport.clientWidth,height:viewport.clientHeight}) : view.scale;
  }
  function captureMapCamera(personId) {
    const viewport = lastViewport || {width:$('#gardenViewport').clientWidth,height:$('#gardenViewport').clientHeight};
    if (!viewport.width || !viewport.height) return null;
    const point = anchors.get(personId);
    const world = point ? {x:point.x+point.width/2,y:point.y+point.height/2} : {x:(viewport.width/2-view.x)/view.scale,y:(viewport.height/2-view.y)/view.scale};
    return {scale:view.scale,personId:point ? personId : null,world,fraction:{x:(world.x*view.scale+view.x)/viewport.width,y:(world.y*view.scale+view.y)/viewport.height}};
  }
  function restoreMapCamera(camera) {
    if (!camera || !$('#gardenViewport').clientWidth || !$('#gardenViewport').clientHeight) return;
    const point = anchors.get(camera.personId);
    const world = point ? {x:point.x+point.width/2,y:point.y+point.height/2} : camera.world;
    view = {scale:camera.scale,x:$('#gardenViewport').clientWidth*camera.fraction.x-world.x*camera.scale,y:$('#gardenViewport').clientHeight*camera.fraction.y-world.y*camera.scale};
    applyView();
  }
  function fitView() {
    if (section !== 'garden') return;
    const garden = $('#gardenViewport');
    if (!garden.clientWidth || !garden.clientHeight) return;
    const scale=minimumZoom();
    view={scale,x:(garden.clientWidth-worldBounds.width*scale)/2-worldBounds.x*scale,y:(garden.clientHeight-worldBounds.height*scale)/2-worldBounds.y*scale};
    applyView();
  }
  function zoom(scale, point = {x:$('#gardenViewport').clientWidth / 2,y:$('#gardenViewport').clientHeight / 2}, allowExit = true) {
    if (mapAnimation || navigateMapZoom(scale,point,allowExit)) return;
    const next = Math.max(minimumZoom(),Math.min(2,scale));
    const ratio = next / view.scale;
    view = {scale:next,x:point.x - (point.x - view.x) * ratio,y:point.y - (point.y - view.y) * ratio};
    applyView();
  }
  function focusPerson(personId) {
    const point = anchors.get(personId);
    if (!point) return;
    view = {scale:1,x:$('#gardenViewport').clientWidth / 2 - point.x - point.width / 2,y:Math.max(20,$('#gardenViewport').clientHeight / 2 - point.height / 2) - point.y};
    applyView();
  }
  function jumpPerson(personId) {
    const person = people(personId);
    if (!person) return;
    if (!$('#garden').hidden && familyView === 'tree' && mode === 'walk') exploreRelatives(personId);
    else {
      $$('dialog[open]').forEach(dialog => dialog.close());
      section = 'garden'; gardenView = 'garden'; mapJourney = null;
      readRelationshipsOf(personId);
    }
    $('#searchInput').value = ''; search('');
  }
  function search(query, showAll = false) {
    const results = $('#searchResults');
    const term = query.trim().toLocaleLowerCase();
    results.hidden = !term && !showAll;
    $('#clearSearchButton').hidden = !$('#searchInput').value;
    $('#searchInput').setAttribute('aria-expanded',String(!!term || showAll));
    if (!term && !showAll) { results.replaceChildren(); return; }
    const matchingPeople = state.people.filter(person => [person.name,person.nativeName,person.nickname,person.place,person.currentLocation,person.birthYear].some(value => value.toLocaleLowerCase().includes(term)));
    const matchingFamilies = term ? state.trees.filter(tree=>tree.name.toLocaleLowerCase().includes(term)) : [];
    const hits = matchingPeople.slice(0,20), families = matchingFamilies.slice(0,8);
    const peopleResults = hits.map(person => {
      const parentNames = state.links.filter(link => link.type === 'parent' && link.to === person.id).map(link => people(link.from).name).join(', ');
      return '<button class="search-result" data-action="jump-person" data-value="' + escape(person.id) + '"><strong>' + escape(person.name) + '</strong><small>' + escape([family(person.treeId).name,person.birthYear,parentNames].filter(Boolean).join(' · ')) + '</small></button>';
    }).join('');
    const familyResults = families.map(tree=>'<button class="search-result" data-action="open-tree" data-value="'+escape(tree.id)+'"><strong>'+escape(tree.name)+'</strong><small>'+members(tree.id).length+(members(tree.id).length===1 ? ' person' : ' people')+'</small></button>').join('');
    const total=matchingPeople.length+matchingFamilies.length, shown=hits.length+families.length;
    results.innerHTML = '<p class="search-result-count" role="status">'+(total ? shown<total ? 'Showing '+shown+' of '+total+' matches. Keep typing to narrow results.' : total+' '+(total===1 ? 'match' : 'matches') : 'No matches. Try a name, family or place.')+'</p>'+(hits.length ? '<section class="search-result-group" aria-label="People"><h3>People</h3>'+peopleResults+'</section>' : '')+(families.length ? '<section class="search-result-group" aria-label="Families"><h3>Families</h3>'+familyResults+'</section>' : '');
  }
  function enhancePicker(select, title) {
    if (!select) return;
    select.hidden = true;
    let button = $('#' + select.id + 'Picker');
    if (!button) { button = document.createElement('button'); button.id = select.id+'Picker'; button.type = 'button'; button.className = 'choice-button'; select.after(button); }
    const chosen = select.selectedOptions[0]?.textContent || title;
    button.innerHTML = '<span>'+escape(chosen)+'</span><span class="choice-icon" aria-hidden="true">⌄</span>';
    button.setAttribute('aria-label',title+': '+chosen);
    button.setAttribute('aria-haspopup','dialog');
    button.onclick = () => {
      pickerState = {selectId:select.id,items:[...select.options].map(option=>({id:option.value,name:option.textContent})),chosen:select.value};
      $('#pickerTitle').textContent = title; $('#pickerSearch').value = ''; renderPickerOptions(); $('#pickerDialog').showModal(); $('#pickerSearch').focus();
    };
  }
  function renderPickerOptions() {
    if (!pickerState) return;
    const term = $('#pickerSearch').value.trim().toLocaleLowerCase();
    const matches = pickerState.items.filter(item=>item.name.toLocaleLowerCase().includes(term));
    $('#pickerCount').textContent = matches.length > 100 ? 'Showing 100 of '+matches.length+' · Search to narrow results' : matches.length+' '+(matches.length === 1 ? 'match' : 'matches');
    $('#pickerOptions').innerHTML = matches.slice(0,100).map(item=>'<button type="button" class="picker-option" data-action="pick-option" data-value="'+escape(item.id)+'" aria-pressed="'+(item.id === pickerState.chosen)+'"><span>'+escape(item.name)+'</span><span aria-hidden="true">'+(item.id === pickerState.chosen ? '✓' : '→')+'</span></button>').join('') || '<p class="hint">No matches found.</p>';
  }
  function showOverview() {
    if (mapJourney) { leaveMapTree(); return; }
    if (!cameFromHillside) { openFamily(null); return; }
    cameFromHillside = false; gardenView = 'timeline'; timelineContent = 'families'; familyId = null; relationshipFocus = null; mode = 'walk'; selected = []; render(); fitView();
  }

  const dateLabel = value => {
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? value + 'T12:00:00' : value);
    return Number.isNaN(date.getTime()) ? 'Date not recorded' : date.toLocaleDateString(undefined, {day:'numeric',month:'short',year:'numeric'});
  };
  const scopeName = treeId => family(treeId)?.name || 'All families';
  function renderCommunity() {
    const panel = $('#communityPanel');
    const localNote = '<p class="scope-note">' + escape(scopeName(familyId)) + ' · Local records. Family filters organise records; they do not control access.</p>';
    const scoped = records => records.filter(record => !familyId || record.treeId === familyId);
    if (section === 'updates') {
      const posts = scoped(state.community.posts).slice().reverse();
      panel.innerHTML = localNote + '<form id="postForm" class="community-card composer"><h2>A little family news</h2><label for="postText">What would you like to remember?</label><textarea id="postText" name="text" required maxlength="2000" placeholder="A milestone, an old memory, a small happy moment…"></textarea><div class="composer-footer"><small>For ' + escape(scopeName(familyId)) + ' · local only</small><button class="primary" type="submit">Save update</button></div><p id="postError" class="form-error" hidden></p></form>' +
        (posts.map(post => '<article class="community-card"><div class="post-head">' + avatar(post.author || 'You') + '<div><strong>' + escape(post.author || 'You') + '</strong><small>' + escape(scopeName(post.treeId)) + ' · ' + escape(dateLabel(post.createdAt || post.date)) + '</small></div></div><p class="post-copy">' + escape(post.text) + '</p></article>').join('') || '<div class="community-card"><h2>Your stories start here</h2><p class="hint">Save the first update for this family. It will still be here when you return to this browser.</p></div>');
      $('#postForm').onsubmit = event => {
        event.preventDefault();
        const text = $('#postText').value;
        try { commit(next => { next.community.posts.push({id:data.id('post'),text:required(text,'an update'),author:'You',treeId:familyId,createdAt:new Date().toISOString()}); }, 'Update saved locally.'); }
        catch (error) { $('#postError').textContent = error.message; $('#postError').hidden = false; }
      };
    } else if (section === 'gatherings') {
      const allEvents = scoped(state.community.gatherings);
      const categories = {all:'All',upcoming:'Upcoming',past:'Past',cancelled:'Cancelled'};
      const statusLabels = {upcoming:'Upcoming',past:'Past occasion',cancelled:'Cancelled',undated:'Date to confirm'};
      const category = event => window.EventData.category(event);
      const order = {upcoming:0,undated:1,past:2,cancelled:3};
      const events = allEvents.filter(event => occasionFilter === 'all' || category(event) === occasionFilter).sort((first,second) => {
        const firstCategory = category(first), secondCategory = category(second);
        return order[firstCategory] - order[secondCategory] || String(first.date).localeCompare(String(second.date)) * (firstCategory === 'past' ? -1 : 1);
      });
      panel.innerHTML = localNote + (allEvents.length ? '' : '<div class="community-card"><h2>Plan your first occasion</h2><p class="hint">Save a wedding, ceremony or reunion. Prepare an invitation guests can read without an account, then send it yourself.</p>' + action('gathering','+ Plan a gathering','','primary') + '</div>') +
        '<div class="occasion-filters" role="group" aria-label="Filter occasions">' + Object.entries(categories).map(([value,label]) => '<button data-action="filter-occasions" data-value="' + value + '" aria-pressed="' + (occasionFilter === value) + '">' + label + '<span>' + allEvents.filter(event => value === 'all' || category(event) === value).length + '</span></button>').join('') + '</div><p class="scope-note" role="status">' + events.length + ' occasion' + (events.length === 1 ? '' : 's') + ' · Grouped by date using your device’s calendar day, not the venue’s current time.</p>' +
        (events.map(event => {
          const date = window.EventData.validDate(event.date) ? new Date(event.date + 'T12:00:00') : null;
          const eventCategory = category(event);
          return '<article class="community-card occasion-card" data-occasion-status="' + eventCategory + '"><div class="event-top"><div class="event-date" aria-hidden="true">' + (date ? escape(date.toLocaleDateString(undefined,{month:'short'})) : 'DATE') + '<strong>' + (date ? date.getDate() : '—') + '</strong></div><div><p class="eyebrow">' + escape(scopeName(event.treeId)) + '</p><h2>' + escape(event.title) + '</h2><span class="occasion-status" data-status="' + eventCategory + '">' + statusLabels[eventCategory] + '</span><p class="hint">' + escape(dateLabel(event.date)) + (event.time ? ' · ' + escape(event.time) + ' · ' + escape(event.timeZone || 'Confirm venue time zone') : '') + '<br>' + escape(event.place || 'Place to be decided') + '</p></div></div><p class="post-copy">' + escape(event.note || '') + '</p>' + window.EventInvitations.details(event) + '<p class="hint">Your response · stored on this device</p><div class="event-actions">' + ['Going','Maybe','Not going'].map(response => '<button class="secondary" data-action="rsvp" data-value="' + escape(event.id) + '" data-response="' + response + '" aria-pressed="' + (event.rsvp === response) + '"' + (event.status === 'cancelled' ? ' disabled' : '') + '>' + response + '</button>').join('') + action('edit-gathering','Edit plan',event.id) + action('share-gathering','Prepare guest invitation',event.id,'primary') + '</div><p class="hint">Keep this record for family memories. After editing or cancelling, send guests an updated invitation yourself.</p></article>';
        }).join('') || (allEvents.length ? '<div class="community-card"><h2>No ' + categories[occasionFilter].toLowerCase() + ' occasions</h2><p class="hint">Try another filter or plan a new family occasion.</p></div>' : ''));
    } else {
      const drafts = state.community.drafts.filter(draft => !familyId || people(draft.personId)?.treeId === familyId).slice().reverse();
      panel.innerHTML = localNote + '<div class="community-card"><h2>Words for someone special</h2><p class="hint">Prepare a personal message. Drafts stay here and are never sent.</p>' + action('draft','+ Write a draft','','primary') + '</div><div class="community-card"><h2>Saved drafts</h2>' +
        (drafts.map(draft => '<button class="draft-entry" data-action="edit-draft" data-value="' + escape(draft.id) + '">' + avatar(people(draft.personId).name) + '<div><strong>' + escape(people(draft.personId).name) + '</strong><small>' + escape(draft.text) + '</small></div><span aria-hidden="true">→</span></button>').join('') || '<p class="hint">No drafts yet. Choose a person and put your thoughts into words.</p>') + '</div>' +
        (state.community.messages.length ? '<div class="local-note">Your ' + state.community.messages.length + ' earlier prototype message records are preserved in backups. They were not delivered to anyone.</div>' : '');
    }
  }
  function gatheringEditor(eventId) {
    const original = state.community.gatherings.find(event => event.id === eventId);
    openEditor(original ? 'Edit gathering plan' : 'Bring the family together', 'This is a local invitation draft, not a sent invitation.',
      field('title','Gathering name',original?.title || '', 'text','required maxlength="150" placeholder="e.g. Sunday lunch at home"') +
      select('treeId','Family',[{id:'',name:'All families'},...state.trees],original?.treeId || familyId || '') +
      '<div class="form-row">' + field('date','Date',original?.date || '', 'date','required') + field('time','Time · optional',original?.time || '', 'time') + '</div>' +
      field('place','Place',original?.place || '', 'text','maxlength="200"') + textarea('note','A note for the family',original?.note || '') + window.EventInvitations.fields(original || {}), form => {
        const date = String(form.get('date'));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) throw new Error('Choose a valid date.');
        commit(next => {
          const details = {...window.EventInvitations.body(form),treeId:form.get('treeId') || null,updatedAt:new Date().toISOString()};
          if (original) Object.assign(next.community.gatherings.find(event => event.id === original.id),details);
          else next.community.gatherings.push({id:data.id('event'),...details,rsvp:''});
        }, 'Gathering plan saved. No invitations sent.');
        familyId = form.get('treeId') || null; section = 'gatherings'; occasionFilter = 'all'; render();
      }, 'Save plan','GATHERING DRAFT');
  }
  function draftEditor(personId, draftId) {
    if (!state.people.length) { notify('Add a person to your garden first.'); return; }
    const original = state.community.drafts.find(draft => draft.id === draftId);
    openEditor(original ? 'Continue your draft' : 'A personal message', 'Only a draft on this device. Nothing will be delivered.',
      select('personId','For',state.people.map(person => ({id:person.id,name:person.name + ' · ' + scopeName(person.treeId)})),original?.personId || personId || state.people.find(person => person.treeId === familyId)?.id || state.people[0].id) + textarea('text','Message',original?.text || '',4000), form => {
        const recipient = form.get('personId');
        commit(next => {
          const details = {personId:recipient,text:required(form.get('text'),'a message'),updatedAt:new Date().toISOString()};
          if (original) Object.assign(next.community.drafts.find(draft => draft.id === original.id),details);
          else next.community.drafts.push({id:data.id('draft'),...details});
        }, 'Draft saved on this device. Not sent.');
        familyId = people(recipient).treeId; section = 'inbox'; render();
      },'Save draft','LOCAL DRAFT');
  }
  function tidy() {
    commit(next => {
      let left = 40;
      next.trees.forEach(tree => { tree.x = left; tree.y = 40; left += data.layout(next,tree.id).width + 130; });
    }, 'Family trees aligned. Undo is available.');
    fitView();
  }
  function backup(recovery = false) {
    const previous = recovery ? storage.recovery() : null;
    if (recovery && !previous) throw new Error('No previous saved version is available yet.');
    const raw = recovery ? JSON.stringify({app:'InfiniTREE',...previous},null,2) : loadError ? localStorage.getItem(storageKey) : JSON.stringify({app:'InfiniTREE',exportedAt:new Date().toISOString(),garden:state},null,2);
    const url = URL.createObjectURL(new Blob([raw || ''],{type:'application/json'}));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'infinitree-' + new Date().toISOString().slice(0,10) + (recovery ? '-previous' : loadError ? '-recovery' : '') + '.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
    $('#backupStatus').textContent = 'Backup download requested. Keep it private: it contains family details.';
  }
  $('#restoreInput').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error('Choose a backup smaller than 30 MB.');
      const raw = JSON.parse(await file.text());
      const restored = data.validate(raw.garden || raw);
      openEditor('Restore this backup?', 'This replaces the garden saved on this browser. Export your current garden first if you want to keep a separate copy.',
        '<div class="preview">' + restored.trees.length + ' families · ' + restored.people.length + ' people · ' + restored.links.length + ' connections</div>', () => {
          commit(() => restored,'Backup restored on this device.',true);
          selected = []; familyId = null; section = 'garden'; mode = 'walk'; render(); fitView();
        },'Replace local garden','RESTORE BACKUP');
    } catch (error) { $('#backupStatus').textContent = 'Not restored: ' + error.message; }
  };
  $('#editorForm').onsubmit = event => {
    event.preventDefault();
    try {
      editorHandler(new FormData(event.currentTarget));
      $('#editorDialog').close();
    } catch (error) { $('#editorError').hidden = false; $('#editorError').textContent = error.message; }
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.closest('#garden') && ((event.detail && (suppressClick || performance.now()<suppressClickUntil)) || mapAnimation && button.matches('.person-card,.orchard-tree'))) { event.preventDefault(); return; }
    try {
      if (button.closest('#gardenTools')) {
        $('#gardenTools').open = false;
        $('#gardenTools summary').focus({preventScroll:true});
      }
      if (mapJourney && button.closest('#timelineTools')) leaveMapTree();
      if (button.hasAttribute('data-close')) { button.closest('dialog').close(); return; }
      if (button.dataset.section) {
        if (section === button.dataset.section) return;
        if (section === 'garden' && !$('#garden').hidden) savedGardenCamera = captureMapCamera();
        finishMapAnimation(); section = button.dataset.section; search(''); render();
        if (section === 'garden') { if (savedGardenCamera) restoreMapCamera(savedGardenCamera); else fitView(); }
        return;
      }
      if (button.dataset.mode) { setMode(button.dataset.mode); return; }
      if (button.dataset.gardenView) { if (button.dataset.gardenView === (mapJourney?.gardenView || gardenView)) return; mapJourney = null; gardenView = button.dataset.gardenView; if (gardenView === 'garden') cameFromHillside = false; mode = 'walk'; selected = []; relationshipFocus = null; render(); fitView(); return; }
      const value = button.dataset.value;
      switch (button.dataset.action) {
        case 'new-tree': makeTree(); break;
        case 'timeline-person': timelineFocus = value; renderGarden(); showProfile(value); break;
        case 'timeline-content': timelineContent = value === 'people' ? 'people' : 'families'; timelineFocus = null; renderGarden(); fitView(); break;
        case 'timeline-top': fitView(); break;
        case 'timeline-latest': { const last = timelineBands.filter(band=>!band.undated).at(-1); if (last) jumpTimelineBand(last.id); break; }
        case 'timeline-grow': if (people(timelineFocus)) showProfile(timelineFocus); else { $('#timelinePerson').focus(); $('#timelineTools').scrollIntoView({block:'start'}); notify('Choose a person, then add their parent, child, partner or sibling from the profile.'); } break;
        case 'open-tree': value ? openFamily(value) : showOverview(); search(''); break;
        case 'enter-tree': enterMapTree(value); break;
        case 'pick-option': {
          const selectId = pickerState?.selectId;
          if (!selectId || !pickerState.items.some(item=>item.id === value)) break;
          $('#pickerDialog').close();
          const select = $('#'+selectId); if (!select) break;
          select.value = value; select.dispatchEvent(new Event('change'));
          $('#'+selectId+'Picker')?.focus({preventScroll:true});
          break;
        }
        case 'rename-tree': renameTree(value); break;
        case 'add-house': houseEditor(value); break;
        case 'add-joint': jointFamilyEditor(null,value); break;
        case 'edit-joint': jointFamilyEditor(value); break;
        case 'detach-joint': detachJointFamily(value); break;
        case 'edit-house': houseEditor(null, value); break;
        case 'remove-house': removeHouse(value); break;
        case 'add-member': addMember(value); break;
        case 'family-history': showFamilyHistory(value); break;
        case 'add-history': editFamilyHistory(value); break;
        case 'edit-history': editFamilyHistory(...JSON.parse(value)); break;
        case 'delete-history': deleteFamilyHistory(...JSON.parse(value)); break;
        case 'export-history': exportFamilyHistory(value); break;
        case 'family-details':
          if (mode === 'arrange') { familyId = value; renderPanel(); }
          else openFamily(value);
          break;
        case 'person':
          if (mode === 'walk') { exploreRelatives(value); $('#treeCanvas .kinship-focus')?.focus({preventScroll:true}); }
          else if (mode === 'arrange') showProfile(value);
          else {
            selected = selected.includes(value) ? selected.filter(personId => personId !== value) : mode === 'connect' ? [...selected.slice(-1),value] : [value];
            if (mode === 'grow' && selected.length) {
              const camera = captureMapCamera(value);
              relationshipFocus = value; relationshipTarget = null; relationshipFilter = 'all';
              renderGarden(); restoreMapCamera(camera);
            } else renderSelection();
          }
          break;
        case 'relationship-map':
          $$('dialog[open]').forEach(dialog => dialog.close());
          $('#relationshipMapDialog').showModal();
          window.RelationshipMap.mount($('#localRelationshipMap'),state,value || relationshipFocus || selected[0] || state.people[0]?.id);
          break;
        case 'jump-person': jumpPerson(value); break;
        case 'profile': showProfile(value || selected[0]); break;
        case 'explore-relatives': exploreRelatives(value); break;
        case 'read-relatives': readRelationshipsOf(value); break;
        case 'clear-relatives': relationshipFocus = null; relationshipTarget = null; render(); fitView(); break;
        case 'filter-relatives': relationshipFilter = value; relationshipTarget = null; renderGarden(); $('[data-action="filter-relatives"][data-value="' + value + '"]').focus(); break;
        case 'family-view': mapJourney = null; familyView = ['read','list'].includes(value) ? value : 'tree'; if (!relationshipFocus && familyId) relationshipFocus=members(familyId)[0]?.id || null; mode = 'walk'; renderGarden(); fitView(); $('[data-action="family-view"][data-value="' + familyView + '"]').focus(); break;
        case 'center-focus': familyView = 'tree'; mode = 'walk'; renderGarden(); focusPerson(value); $('#garden').scrollIntoView({block:'center'}); $('#garden').focus({preventScroll:true}); break;
        case 'explain-relative': explainRelative(value); break;
        case 'trace-relative': explainRelative(value); break;
        case 'edit-person': personEditor(value); break;
        case 'relationship-words': relationshipWordsEditor(); break;
        case 'person-photo': openPersonPhoto(value); break;
        case 'relative': { const separator = value.indexOf(':'); personEditor(value.slice(separator + 1),value.slice(0,separator)); break; }
        case 'link-editor': linkEditor(); break;
        case 'describe-link': describeLink(value); break;
        case 'remove-link': removeLink(value); break;
        case 'clear-selection': selected = []; renderSelection(); break;
        case 'family-updates': familyId = value; section = 'updates'; render(); break;
        case 'family-circle': familyId = value; section = 'circle'; render(); break;
        case 'gathering': gatheringEditor(); break;
        case 'filter-occasions': if (['all','upcoming','past','cancelled'].includes(value)) { occasionFilter = value; renderCommunity(); $('[data-action="filter-occasions"][data-value="' + value + '"]').focus(); } break;
        case 'edit-gathering': gatheringEditor(value); break;
        case 'share-gathering': { const occasion = state.community.gatherings.find(item => item.id === value); if (occasion) window.EventInvitations.open(occasion); break; }
        case 'rsvp': commit(next => { const occasion = next.community.gatherings.find(item => item.id === value); if (occasion.status === 'cancelled') throw new Error('This gathering has been cancelled.'); occasion.rsvp = button.dataset.response; },'Your response saved locally.'); break;
        case 'draft': draftEditor(value); break;
        case 'edit-draft': draftEditor(null,value); break;
        case 'nudge': {
          const delta = {left:[-40,0],right:[40,0],up:[0,-40],down:[0,40]}[value];
          if (delta && familyId) commit(next => { const tree = next.trees.find(item => item.id === familyId); tree.x = Math.max(0,tree.x + delta[0]); tree.y = Math.max(0,tree.y + delta[1]); },'Tree position saved.');
          break;
        }
      }
    } catch (error) { notify(error.message); }
  });
  $('#addTreeButton').onclick = () => {
    if (section === 'gatherings') gatheringEditor();
    else if (section === 'inbox') draftEditor();
    else if (section === 'updates') { $('#postText').focus(); $('#postText').scrollIntoView({block:'center'}); }
    else makeTree();
  };
  $('#sharingGuideButton').onclick = () => $('#sharingGuideDialog').showModal();
  $('#gardenButton').onclick = () => openFamily(null);
  $('#overviewButton').onclick = showOverview;
  $('#settingsButton').onclick = () => {
    try {
      const previous = storage.recovery();
      $('#recoveryButton').disabled = !previous;
      $('#storageHealth').textContent = storageConflict ? 'This tab is out of date. Export its copy before reloading. New changes are blocked to protect the latest saved garden.' : loadError ? 'Saved data needs recovery. Export the unreadable copy first, then restore a valid backup.' : previous ? 'A previous saved version is available from ' + new Date(previous.exportedAt).toLocaleString() + '. Download it, then use Restore to review it before replacing anything.' : 'No previous saved version yet. A recovery copy is kept when you next change an already saved garden.';
    } catch (error) { $('#recoveryButton').disabled = true; $('#storageHealth').textContent = 'Recovery copy unavailable: ' + error.message; }
    $('#settingsDialog').showModal();
  };
  $('#backupButton').onclick = () => { try { backup(); } catch (error) { $('#backupStatus').textContent = error.message; } };
  $('#recoveryButton').onclick = () => { try { backup(true); } catch (error) { $('#backupStatus').textContent = error.message; } };
  $('#restoreButton').onclick = () => $('#restoreInput').click();
  window.addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    try { storageConflict = storage.changed(); } catch { storageConflict = true; }
    if (storageConflict) {
      $('#saveStatus').textContent = 'Another tab changed this garden';
      notify('Another tab updated the garden. Export this tab’s copy in Settings, then reload before editing.');
    }
  });
  $('#undoButton').onclick = () => { try { undo(); } catch (error) { notify(error.message); } };
  $('#tidyButton').onclick = () => { try { tidy(); } catch (error) { notify(error.message); } };
  $('#familySelect').onchange = event => {
    if (section === 'garden' && gardenView === 'timeline') { familyId = event.target.value || null; timelineFocus = null; render(); fitView(); }
    else if (section === 'garden') openFamily(event.target.value);
    else { familyId = event.target.value || null; render(); }
  };
  $('#searchInput').oninput = event => search(event.target.value);
  $('#searchButton').onclick = () => { search($('#searchInput').value,true); $('#searchInput').focus(); };
  $('#clearSearchButton').onclick = () => { $('#searchInput').value='';search('');$('#searchInput').focus(); };
  $('#pickerSearch').oninput = renderPickerOptions;
  $('#pickerSearch').onkeydown = event => { if (event.key === 'ArrowDown' || event.key === 'Enter') { event.preventDefault(); $('#pickerOptions button')?.focus(); } };
  $('#searchInput').onkeydown = event => {
    if (event.key === 'Escape') { event.target.value = '';search('');event.preventDefault(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if ($('#searchResults').hidden) search(event.target.value,true);
      const buttons=$$('#searchResults button');
      (event.key === 'ArrowDown' ? buttons[0] : buttons.at(-1))?.focus();
      event.preventDefault();
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if ($('#searchResults').hidden) search(event.target.value,true);
      else $('#searchResults button')?.click();
    }
  };
  $('#searchResults').onkeydown = event => {
    if (event.key==='Escape') {event.preventDefault();event.stopPropagation();search('');$('#searchInput').focus();return;}
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    const buttons=$$('#searchResults button'), index=buttons.indexOf(event.target.closest('button'));
    if (index<0) return;
    event.preventDefault();
    const next=event.key==='Home' ? 0 : event.key==='End' ? buttons.length-1 : index+(event.key==='ArrowDown' ? 1 : -1);
    if (next<0) $('#searchInput').focus();
    else buttons[Math.min(next,buttons.length-1)]?.focus();
  };
  document.addEventListener('click',event => {
    if (!event.target.closest('.search-wrap')) search('');
    if (!event.target.closest('#gardenTools')) $('#gardenTools').open = false;
  });
  $('#gardenTools').addEventListener('keydown',event => {
    if (event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation();
    $('#gardenTools').open = false;
    $('#gardenTools summary').focus({preventScroll:true});
  });
  for (const [selector,key] of [['#simpleToggle','simple'],['#motionToggle','calm']]) {
    $(selector).onchange = event => {
      try { commit(next => { next.settings[key] = event.target.checked; },'Preference saved.'); }
      catch (error) { event.target.checked = state.settings[key]; notify(error.message); }
    };
  }
  $('#zoomIn').onclick = () => zoom(view.scale * 1.2);
  $('#zoomOut').onclick = () => zoom(view.scale / 1.2);
  $('#resetView').onclick = fitView;
  const garden = $('#garden');
  garden.addEventListener('wheel',event => {
    if (!event.deltaY || !event.target.closest('#gardenViewport')) return;
    event.preventDefault();
    const now = performance.now();
    if (now-lastMapWheel > 180) { blockMapWheel = false; wheelMayLeave = !!mapJourney && view.scale <= minimumZoom()*1.02; }
    lastMapWheel = now;
    if (mapAnimation || blockMapWheel) return;
    const rect = $('#gardenViewport').getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? $('#gardenViewport').clientHeight : 1);
    const previousTransition = lastMapTransition;
    zoom(view.scale * Math.exp(-Math.max(-200,Math.min(200,delta)) * .003),{x:event.clientX - rect.left,y:event.clientY - rect.top},wheelMayLeave);
    if (lastMapTransition !== previousTransition) blockMapWheel = true;
  },{passive:false});
  const pointers = new Map();
  let gesture = null;
  let gestureBlocked = false;
  const pointInGarden = event => {
    const rect = $('#gardenViewport').getBoundingClientRect();
    return {x:event.clientX - rect.left,y:event.clientY - rect.top};
  };
  function beginGesture(treeId = null) {
    const points = [...pointers.values()];
    if (!points.length || gestureBlocked) { gesture = null; return; }
    const first = points[0], second = points[1];
    const midpoint = second ? {x:(first.x + second.x)/2,y:(first.y + second.y)/2} : first;
    gesture = {start:midpoint,view:{...view},distance:second ? Math.hypot(first.x-second.x,first.y-second.y) : 0,allowExit:!!mapJourney && view.scale<=minimumZoom()*1.02,moved:false,treeId:second ? null : treeId,tree:treeId ? {...family(treeId)} : null};
  }
  garden.addEventListener('pointerdown',event => {
    if (event.button !== 0 || !event.target.closest('#gardenViewport')) return;
    if (mapAnimation) { event.preventDefault(); return; }
    suppressClick = false; suppressClickUntil = 0;
    pointers.set(event.pointerId,pointInGarden(event));
    if (pointers.size > 1 && gesture?.treeId) renderGarden();
    const treeId = mode === 'arrange' ? event.target.closest('.family-label')?.closest('.family')?.dataset.tree : null;
    beginGesture(treeId);
  });
  garden.addEventListener('pointermove',event => {
    if (!pointers.has(event.pointerId) || !gesture || mapAnimation) return;
    pointers.set(event.pointerId,pointInGarden(event));
    const points = [...pointers.values()], first = points[0], second = points[1];
    const midpoint = second ? {x:(first.x+second.x)/2,y:(first.y+second.y)/2} : first;
    const dx = midpoint.x-gesture.start.x, dy = midpoint.y-gesture.start.y;
    if (!gesture.moved && !second && Math.hypot(dx,dy) < 6) return;
    gesture.moved = true;
    garden.classList.add('dragging');
    suppressClick = true;
    if (!garden.hasPointerCapture(event.pointerId)) garden.setPointerCapture(event.pointerId);
    if (second) {
      const distance = Math.hypot(first.x-second.x,first.y-second.y);
      const requested = gesture.view.scale * distance / Math.max(1,gesture.distance);
      if (navigateMapZoom(requested,midpoint,gesture.allowExit)) { gesture = null; gestureBlocked = true; return; }
      const scale = Math.max(minimumZoom(),Math.min(2,requested));
      const ratio = scale / gesture.view.scale;
      view = {scale,x:midpoint.x-(gesture.start.x-gesture.view.x)*ratio,y:midpoint.y-(gesture.start.y-gesture.view.y)*ratio};
      applyView();
    } else if (gesture.treeId) {
      gesture.next = {x:Math.max(0,gesture.tree.x + dx/view.scale),y:Math.max(0,gesture.tree.y + dy/view.scale)};
      $('#treeCanvas').replaceChildren(); anchors = new Map();
      renderPeople({id:gesture.treeId,...gesture.next});
    } else { view = {...gesture.view,x:gesture.view.x+dx,y:gesture.view.y+dy}; applyView(); }
  });
  function endGesture(event) {
    if (!pointers.has(event.pointerId)) return;
    const previous = gesture;
    pointers.delete(event.pointerId);
    if (garden.hasPointerCapture(event.pointerId)) garden.releasePointerCapture(event.pointerId);
    if (previous?.treeId && previous.moved) {
      if (event.type === 'pointercancel') renderGarden();
      else try { commit(next => { Object.assign(next.trees.find(tree => tree.id === previous.treeId),previous.next); },'Tree position saved.'); }
      catch (error) { renderGarden(); notify(error.message); }
    }
    if (suppressClick) suppressClickUntil = performance.now()+400;
    if (!pointers.size) { gestureBlocked = false; garden.classList.remove('dragging'); suppressClick = false; }
    beginGesture();
  }
  window.addEventListener('pointerup',endGesture);
  window.addEventListener('pointercancel',endGesture);
  document.addEventListener('keydown',event => {
    if (section === 'circle') return;
    const editable = event.target.closest('input,textarea,select,[contenteditable=true]');
    if (editable || $('dialog[open]')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); try { undo(); } catch (error) { notify(error.message); }
    }
    if (event.key === '/' && section === 'garden') { event.preventDefault(); $('#searchInput').focus(); }
    if (event.target !== garden || event.ctrlKey || event.metaKey || event.altKey) return;
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const delta = {ArrowLeft:[45,0],ArrowRight:[-45,0],ArrowUp:[0,45],ArrowDown:[0,-45]}[event.key];
      view.x += delta[0]; view.y += delta[1]; applyView();
    }
    if (['+','=','-','0'].includes(event.key)) event.preventDefault();
    if (event.key === '+' || event.key === '=') zoom(view.scale * 1.2);
    if (event.key === '-') zoom(view.scale / 1.2,undefined,!event.repeat);
    if (event.key === '0') fitView();
  });
  let resizeTimer;
  let layoutWidth = document.documentElement.clientWidth;
  window.addEventListener('resize',() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const nextWidth = document.documentElement.clientWidth;
      const widthChanged = nextWidth !== layoutWidth;
      layoutWidth = nextWidth;
      if (section !== 'garden' || $('#garden').hidden) return;
      const camera = captureMapCamera();
      if (widthChanged) renderGarden();
      restoreMapCamera(camera);
    },150);
  });
  window.addEventListener('family-invitation',() => {
    $$('dialog[open]').forEach(dialog => dialog.close());
    section = 'circle'; render();
  });
  window.addEventListener('relationship-language-change',()=>{
    if (section!=='garden') return;
    const camera = !$('#garden').hidden ? captureMapCamera(relationshipFocus) : null;
    renderGarden();
    if (camera) restoreMapCamera(camera);
  });
  render(); fitView();
  if (loadError) { $('#saveStatus').textContent = 'Saved data needs recovery'; notify('Your saved data could not be read. It has not been changed. Open Settings to export a recovery copy.'); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
