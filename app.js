(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const uid = prefix => `${prefix}-${crypto.randomUUID()}`;
  const storageKey = 'infinitree-garden-v1';
  let activeMode = 'walk';
  let selectedIds = [];
  let pendingRelation = null;
  let undoStack = [];
  let state = load() || sampleGarden();
  let activeSection = 'garden';
  let focusedFamilyId = null;
  function communityDefaults() { return { posts: [{ id: 'post-1', author: 'Meera Reddy', text: 'Found a lovely old photograph from Raman and Lakshmi’s anniversary. I will bring it to the next gathering.', audience: 'Reddy family', time: 'Today' }, { id: 'post-2', author: 'Kethan Reddy', text: 'Please add any stories you remember about Nellore so we can preserve them with the family tree.', audience: 'Reddy family', time: 'Yesterday' }], gatherings: [{ id: 'event-1', title: 'Reddy family gathering', when: 'DEC 18', place: 'Hyderabad · Grandmother’s home', guests: '6 family members invited' }], messages: [{ id: 'message-1', person: 'Meera Reddy', preview: 'I found one more photograph for the tree.', unread: true }, { id: 'message-2', person: 'Suresh Reddy', preview: 'The birth year has been corrected.', unread: false }] }; }
  state.community ||= communityDefaults();
  function initialGardenView() { return { scale: window.innerWidth < 600 ? 0.52 : 0.78, x: 8, y: 18 }; }
  let gardenView = initialGardenView();
  const activePointers = new Map();

  function sampleGarden() {
    const reddy = uid('tree'); const naidu = uid('tree');
    const names = [
      ['p1', reddy, 'Lakshmi Reddy', '1943', 'Nellore'], ['p2', reddy, 'Raman Reddy', '1938', 'Nellore'],
      ['p3', reddy, 'Suresh Reddy', '1968', 'Hyderabad'], ['p4', reddy, 'Meera Reddy', '1972', 'Hyderabad'],
      ['p5', reddy, 'Kethan Reddy', '1998', 'Hyderabad'], ['p6', naidu, 'Anitha Naidu', '1970', 'Vijayawada']
    ];
    return { version: 1, trees: [{ id: reddy, name: 'Reddy family', x: 115, y: 95 }, { id: naidu, name: 'Naidu family', x: 600, y: 210 }], people: names.map(([id, treeId, name, birthYear, place]) => ({ id, treeId, name, birthYear, place, story: '', living: true })), links: [
      { id: uid('link'), type: 'partner', from: 'p1', to: 'p2' }, { id: uid('link'), type: 'parent', from: 'p1', to: 'p3' }, { id: uid('link'), type: 'parent', from: 'p2', to: 'p3' },
      { id: uid('link'), type: 'partner', from: 'p3', to: 'p4' }, { id: uid('link'), type: 'parent', from: 'p3', to: 'p5' }, { id: uid('link'), type: 'parent', from: 'p4', to: 'p5' },
      { id: uid('link'), type: 'custom', from: 'p4', to: 'p6', label: 'childhood friend' }
    ] };
  }
  function load() { try { const saved = localStorage.getItem(storageKey); return saved ? JSON.parse(saved) : null; } catch { return null; } }
  function save() { localStorage.setItem(storageKey, JSON.stringify(state)); }
  function snapshot() { undoStack.push(JSON.stringify(state)); if (undoStack.length > 20) undoStack.shift(); }
  function person(id) { return state.people.find(entry => entry.id === id); }
  function tree(id) { return state.trees.find(entry => entry.id === id); }
  function esc(value = '') { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
  function notice(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(notice.timer); notice.timer = setTimeout(() => toast.classList.remove('show'), 2600); }
  function applyGardenView() { $('#treeCanvas').style.transform = `translate(${gardenView.x}px, ${gardenView.y}px) scale(${gardenView.scale})`; }
  function zoomGarden(nextScale, focusX, focusY) { const garden = $('#garden'); const rect = garden.getBoundingClientRect(); const pointX = focusX ?? rect.width / 2; const pointY = focusY ?? rect.height / 2; const scale = Math.min(1.8, Math.max(0.42, nextScale)); const ratio = scale / gardenView.scale; gardenView.x = pointX - (pointX - gardenView.x) * ratio; gardenView.y = pointY - (pointY - gardenView.y) * ratio; gardenView.scale = scale; applyGardenView(); }
  function resetGardenView() { fitScene(); notice('Garden view centred.'); }
  function fitScene() {
    const garden = $('#garden');
    const items = [...$('#treeCanvas').querySelectorAll('.orchard-tree,.family')];
    if (!items.length || !garden.clientWidth) return;
    const left = Math.min(...items.map(item => item.offsetLeft));
    const top = Math.min(...items.map(item => item.offsetTop));
    const right = Math.max(...items.map(item => item.offsetLeft + item.offsetWidth));
    const bottom = Math.max(...items.map(item => item.offsetTop + item.offsetHeight + (item.classList.contains('family') ? 70 : 0)));
    const minimum = focusedFamilyId ? .65 : .72;
    const scale = Math.max(minimum, Math.min(1.1, (garden.clientWidth - 48) / (right - left), (garden.clientHeight - 150) / (bottom - top)));
    gardenView = { scale, x: Math.max(24, (garden.clientWidth - (right - left) * scale) / 2) - left * scale, y: 85 - top * scale };
    applyGardenView();
  }
  function openTreeScene(familyId) {
    focusedFamilyId = familyId;
    selectedIds = [];
    render();
    fitScene();
  }
  function renderOrchard() {
    const canvas = $('#treeCanvas');
    const anchors = new Map();
    const narrow = $('#garden').clientWidth < 650;
    state.trees.forEach((family, index) => {
      const node = document.createElement('button');
      node.className = `orchard-tree variant-${index % 2}`;
      node.dataset.openTree = family.id;
      node.style.left = `${narrow ? 40 : 50 + (index % 3) * 410}px`;
      node.style.top = `${30 + (narrow ? index : Math.floor(index / 3)) * 475}px`;
      const count = state.people.filter(entry => entry.treeId === family.id).length;
      node.innerHTML = `<img src="assets/family-tree.svg" alt="" draggable="false"><strong>${esc(family.name)}</strong><small>${count} ${count === 1 ? 'person' : 'people'} · A family of stories</small><span class="enter-tree">Explore family →</span>`;
      canvas.append(node);
      anchors.set(family.id, { x: parseInt(node.style.left) + 170, y: parseInt(node.style.top) + 285 });
    });
    const signals = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    signals.setAttribute('class', 'orchard-signals');
    signals.setAttribute('width', '1600');
    signals.setAttribute('height', String(Math.max(900, state.trees.length * 475)));
    const drawn = new Set();
    state.links.forEach(link => {
      const firstId = person(link.from)?.treeId;
      const secondId = person(link.to)?.treeId;
      if (!firstId || !secondId || firstId === secondId) return;
      const key = [firstId, secondId].sort().join('|');
      if (drawn.has(key)) return;
      drawn.add(key);
      const first = anchors.get(firstId), second = anchors.get(secondId);
      if (!first || !second) return;
      const path = document.createElementNS(signals.namespaceURI, 'path');
      path.setAttribute('d', `M${first.x} ${first.y} Q${(first.x + second.x) / 2 + (narrow ? 145 : 0)} ${Math.min(first.y, second.y) - 150} ${second.x} ${second.y}`);
      signals.append(path);
      [first, second].forEach(point => {
        const circle = document.createElementNS(signals.namespaceURI, 'circle');
        circle.setAttribute('cx', point.x); circle.setAttribute('cy', point.y); circle.setAttribute('r', '6'); signals.append(circle);
      });
    });
    canvas.prepend(signals);
  }
  function renderCommunity() { const panel = $('#communityPanel'); const community = state.community; const heading = `<header class="community-heading"><p class="eyebrow">PRIVATE FAMILY SPACE</p><h1>${activeSection === 'updates' ? 'Family updates' : activeSection === 'gatherings' ? 'Gatherings' : 'Private inbox'}</h1><p>${activeSection === 'updates' ? 'Share memories and practical updates with invited family only.' : activeSection === 'gatherings' ? 'Plan time together without exposing family information publicly.' : 'One-to-one conversations stay visible only to the people involved.'}</p></header>`; const privacy = '<div class="private-banner"><span>🔒</span><div><b>Restricted by family membership.</b> Nothing here is public, searchable, or visible to people outside this family space.</div></div>';
    if (activeSection === 'updates') panel.innerHTML = `${heading}${privacy}<article class="community-card"><h2>Share an update</h2><div class="composer"><textarea id="postText" maxlength="500" placeholder="Share a memory, photo note, or family update…"></textarea><div class="composer-footer"><span class="audience">🔒 Visible to invited family only</span><button class="primary" data-publish-post>Post update</button></div></div></article><article class="community-card"><h2>Recent updates</h2>${community.posts.map(post => `<div class="post"><div class="post-head"><strong>${esc(post.author)}</strong><span>${esc(post.time)} · 🔒 ${esc(post.audience)}</span></div><p>${esc(post.text)}</p></div>`).join('')}</article>`;
    if (activeSection === 'gatherings') panel.innerHTML = `${heading}${privacy}<article class="community-card"><h2>Upcoming gatherings</h2>${community.gatherings.map(event => `<div class="event"><div class="event-date">${esc(event.when).replace(' ', '<br><span>')}</span></div><div class="event-details"><h3>${esc(event.title)}</h3><p>${esc(event.place)}<br>${esc(event.guests)}</p></div><div class="event-actions"><button class="primary" data-rsvp="going">I’m going</button><button class="secondary" data-rsvp="maybe">Maybe</button></div></div>`).join('')}</article><article class="community-card"><h2>Create a gathering</h2><p class="hint">Gathering invitations will be sent only to people you choose when secure family accounts are connected.</p><button class="secondary" data-local-event>+ Draft a private gathering</button></article>`;
    if (activeSection === 'inbox') panel.innerHTML = `${heading}${privacy}<article class="community-card"><h2>Conversations</h2>${community.messages.map(thread => `<button class="inbox-thread" data-message-person="${esc(thread.person)}"><span class="avatar">${esc(thread.person.slice(0, 1))}</span><span class="thread-copy"><strong>${esc(thread.person)}</strong><small>${esc(thread.preview)}</small></span>${thread.unread ? '<span class="unread" aria-label="Unread"></span>' : ''}</button>`).join('')}</article>`;
  }
  function setSection(section) { activeSection = section; document.querySelectorAll('.app-nav-item').forEach(button => button.classList.toggle('active', button.dataset.section === section)); const gardenElements = ['#gardenIntro', '.tools', '#modeHint', '#garden', '#selectionBar', '#searchResults', '#gardenActions']; gardenElements.forEach(selector => { const element = $(selector); if (element) element.hidden = section !== 'garden'; }); $('#communityPanel').hidden = section === 'garden'; if (section !== 'garden') renderCommunity(); }
  function relationshipText(link) { const first = person(link.from); const second = person(link.to); if (!first || !second) return ''; if (link.type === 'parent') return `${first.name} is the parent of ${second.name}`; if (link.type === 'partner') return `${first.name} and ${second.name} are partners`; return `${first.name} is ${link.label || 'connected'} to ${second.name}`; }
  function layoutPeople(treeId) {
    const people = state.people.filter(entry => entry.treeId === treeId); const tiers = new Map();
    const parents = child => state.links.filter(link => link.type === 'parent' && link.to === child.id && person(link.from)?.treeId === treeId).map(link => link.from);
    const generation = entry => { const ancestors = parents(entry); return ancestors.length ? Math.max(...ancestors.map(id => generation(person(id)))) + 1 : 0; };
    people.forEach(entry => { const row = generation(entry); if (!tiers.has(row)) tiers.set(row, []); tiers.get(row).push(entry); });
    const positions = new Map(); [...tiers.entries()].sort(([a],[b]) => a - b).forEach(([row, entries]) => { entries.sort((a,b) => (a.birthYear || '').localeCompare(b.birthYear || '') || a.name.localeCompare(b.name)); entries.forEach((entry, index) => positions.set(entry.id, { x: index * 166, y: row * 126 })); });
    return positions;
  }
  function treeBounds(positions) { const values = [...positions.values()]; return { width: Math.max(245, ...values.map(pos => pos.x + 148)), height: Math.max(205, ...values.map(pos => pos.y + 145)) }; }
  function wirePath(from, to) { const x1 = from.x + 70, y1 = from.y + 76, x2 = to.x + 70, y2 = to.y; const bend = (y1 + y2) / 2; return `M${x1} ${y1} V${bend} H${x2} V${y2}`; }
  function render() {
    const canvas = $('#treeCanvas'); const anchors = new Map(); canvas.replaceChildren();
    $('#primaryAction').disabled = false;
    $('#emptyGarden').hidden = state.trees.length > 0;
    const overview = !focusedFamilyId && activeMode === 'walk';
    $('#garden').classList.toggle('is-overview', overview);
    $('#overviewButton').hidden = overview;
    $('#sceneTitle').textContent = overview ? `${state.trees.length} families. One shared history.` : tree(focusedFamilyId)?.name || 'Family connections';
    $('#sceneCaption').textContent = overview ? 'Choose a tree to explore · Drag to wander · Scroll to zoom' : 'Tap a person for their story · Drag to pan';
    if (overview) {
      renderOrchard();
      $('#modeHint').textContent = 'Explore your trees and the connections between families.';
      applyGardenView(); renderSelection();
      $('#primaryAction').textContent = 'Choose a family tree';
      $('#primaryAction').disabled = true;
      return;
    }
    state.trees.filter(family => activeMode === 'connect' || activeMode === 'arrange' || !focusedFamilyId || family.id === focusedFamilyId).forEach(family => {
      const positions = layoutPeople(family.id); const bounds = treeBounds(positions); const node = document.createElement('article'); node.className = 'family'; node.style.left = `${family.x}px`; node.style.top = `${family.y}px`; node.style.width = `${bounds.width}px`; node.style.height = `${bounds.height}px`;
      node.innerHTML = `<div class="family-label" data-tree-id="${family.id}" style="left:${bounds.width / 2}px;top:${bounds.height - 4}px">${esc(family.name)}<small>${state.people.filter(p => p.treeId === family.id).length} members</small></div>`;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'tree-svg'); svg.setAttribute('width', bounds.width); svg.setAttribute('height', bounds.height);
      state.links.filter(link => person(link.from)?.treeId === family.id && person(link.to)?.treeId === family.id).forEach(link => { const first = positions.get(link.from), second = positions.get(link.to); if (!first || !second) return; const line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); line.setAttribute('d', wirePath(first, second)); line.setAttribute('class', `wire ${link.type}`); svg.append(line); }); node.append(svg);
      state.people.filter(p => p.treeId === family.id).forEach(entry => { const pos = positions.get(entry.id); anchors.set(entry.id, { x: family.x + pos.x + 70, y: family.y + pos.y + 42 }); const card = document.createElement('button'); card.className = `person-card${selectedIds.includes(entry.id) ? ' selected' : ''}${activeMode === 'connect' && selectedIds[0] === entry.id ? ' connecting' : ''}`; card.dataset.personId = entry.id; card.style.left = `${pos.x}px`; card.style.top = `${pos.y}px`; card.innerHTML = `<strong>${esc(entry.name)}</strong><small>${esc(entry.birthYear || entry.place || 'Details unknown')}</small>`; node.append(card); });
      canvas.append(node);
    });
    const crossTreeLinks = state.links.filter(link => person(link.from)?.treeId !== person(link.to)?.treeId);
    if (crossTreeLinks.length) { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'cross-tree-svg'); svg.setAttribute('width', '1200'); svg.setAttribute('height', '800'); crossTreeLinks.forEach(link => { const from = anchors.get(link.from), to = anchors.get(link.to); if (!from || !to) return; const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('class', 'cross-tree-wire'); path.setAttribute('d', `M${from.x} ${from.y - 9} C${from.x + 80} ${from.y - 75}, ${to.x - 80} ${to.y - 75}, ${to.x} ${to.y - 9}`); svg.append(path); [from, to].forEach(point => { const stem = document.createElementNS('http://www.w3.org/2000/svg', 'line'); stem.setAttribute('class', 'tower-stem'); stem.setAttribute('x1', point.x); stem.setAttribute('y1', point.y); stem.setAttribute('x2', point.x); stem.setAttribute('y2', point.y - 27); svg.append(stem); const base = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); base.setAttribute('class', 'tower-base'); base.setAttribute('cx', point.x); base.setAttribute('cy', point.y); base.setAttribute('r', '5'); svg.append(base); [-1, 1].forEach(side => { const wave = document.createElementNS('http://www.w3.org/2000/svg', 'path'); wave.setAttribute('class', 'tower-wave'); wave.setAttribute('d', `M${point.x + side * 6} ${point.y - 25} q${side * 10} -7 ${side * 17} 0`); svg.append(wave); }); }); const label = document.createElementNS('http://www.w3.org/2000/svg', 'text'); label.setAttribute('class', 'cross-tree-badge'); label.setAttribute('x', (from.x + to.x) / 2); label.setAttribute('y', Math.min(from.y, to.y) - 38); label.setAttribute('text-anchor', 'middle'); label.textContent = link.type === 'custom' ? link.label : link.type; svg.append(label); }); canvas.append(svg); }
    $('#modeHint').innerHTML = { walk: '<strong>Walk</strong> Tap any person to read their story and add relatives safely.', grow: '<strong>Grow</strong> Choose a person, then use the green button to add a parent, child, partner, or sibling.', connect: '<strong>Connect</strong> Tap two people, then save the exact direct relationship between them.', arrange: '<strong>Arrange</strong> Drag a family name tag to move its whole tree. People stay automatically arranged.' }[activeMode];
    applyGardenView(); renderSelection();
  }
  function renderSelection() { const bar = $('#selectionBar'); const primary = $('#primaryAction'); const names = selectedIds.map(id => person(id)?.name).filter(Boolean); bar.hidden = !names.length; $('#selectionText').textContent = activeMode === 'connect' && names.length === 1 ? `${names[0]} — now choose another person` : names.join(' and '); primary.textContent = activeMode === 'grow' ? (names.length ? '+ Add relative' : 'Select a person') : activeMode === 'connect' ? (names.length === 2 ? 'Choose connection' : 'Select two people') : names.length ? 'View profile' : 'Select a person'; }
  function setMode(mode) { activeMode = mode; selectedIds = []; document.querySelectorAll('.mode').forEach(button => { const active = button.dataset.mode === mode; button.classList.toggle('active', active); button.setAttribute('aria-selected', active); }); render(); }
  function selectPerson(id) { if (activeMode === 'walk') { selectedIds = [id]; openProfile(person(id)); }
    else if (activeMode === 'grow') { selectedIds = [id]; }
    else if (activeMode === 'connect') { selectedIds = selectedIds.includes(id) ? selectedIds.filter(item => item !== id) : [...selectedIds, id].slice(-2); if (selectedIds.length === 2) openConnect(); }
    render(); }
  function openProfile(entry) { $('#profileContent').innerHTML = `<p class="eyebrow">${esc(tree(entry.treeId)?.name || 'FAMILY')}</p><h2>${esc(entry.name)}</h2><dl><dt>Born</dt><dd>${esc(entry.birthYear || 'Unknown')}</dd><dt>Place</dt><dd>${esc(entry.place || 'Unknown')}</dd><dt>Life</dt><dd>${entry.living ? 'Living' : 'Passed away'}</dd>${entry.story ? `<dt>Story</dt><dd>${esc(entry.story)}</dd>` : ''}</dl><div class="profile-actions"><button class="secondary" data-profile-grow="parent">+ Parent</button><button class="secondary" data-profile-grow="child">+ Child</button><button class="secondary" data-profile-grow="partner">+ Partner</button><button class="secondary" data-profile-grow="sibling">+ Sibling</button></div>`; $('#profileDialog').showModal(); }
  function openFamilyDetails(family) { const members = state.people.filter(entry => entry.treeId === family.id); const crossLinks = state.links.filter(link => (person(link.from)?.treeId === family.id || person(link.to)?.treeId === family.id) && person(link.from)?.treeId !== person(link.to)?.treeId); const connectedTrees = [...new Set(crossLinks.map(link => { const other = person(link.from)?.treeId === family.id ? person(link.to) : person(link.from); return other?.treeId; }).filter(Boolean))]; $('#familyContent').innerHTML = `<p class="eyebrow">FAMILY TREE</p><h2>${esc(family.name)}</h2><p class="hint">This is one branch in your garden. Open a person to see their details and relationships.</p><div class="family-summary"><div class="family-stat"><strong>${members.length}</strong><small>family members</small></div><div class="family-stat"><strong>${connectedTrees.length}</strong><small>linked families</small></div></div><section class="family-section"><h3>People in this tree</h3><div class="member-list">${members.map(entry => `<button class="family-member" data-family-person="${entry.id}"><strong>${esc(entry.name)}</strong><small>${esc(entry.birthYear || 'Year unknown')} · ${esc(entry.place || 'Place unknown')}</small></button>`).join('')}</div></section><section class="family-section"><h3>Links to other trees</h3><div class="signal-key"><span class="signal-dot"></span> Tower signal = relationship across trees</div><div class="family-link-list">${crossLinks.length ? crossLinks.map(link => { const from = person(link.from), to = person(link.to); const other = from.treeId === family.id ? to : from; return `<button class="family-link" data-family-person="${other.id}"><strong>${esc(other.name)} · ${esc(tree(other.treeId)?.name || 'Other family')}</strong><small>${esc(relationshipText(link))}</small></button>`; }).join('') : '<p class="hint">No links to another family tree yet.</p>'}</div></section>`; $('#familyDialog').showModal(); }
  function openPersonForm(relation) { if (!selectedIds.length) return notice('Choose a person first.'); pendingRelation = relation; $('#personDialogLabel').textContent = 'NEW RELATIVE'; $('#personDialogTitle').textContent = `Add ${relation} for ${person(selectedIds[0]).name}`; $('#personPrompt').textContent = 'Only a name is required. The tree will arrange itself when you save.'; $('#personForm').reset(); $('#personForm [name="living"]').checked = true; $('#personDialog').showModal(); }
  function openConnect() { const [first, second] = selectedIds.map(person); if (!first || !second || first.id === second.id) return; $('#connectSummary').textContent = `Connect ${first.name} and ${second.name}. InfiniTREE saves only direct facts.`; $('#connectForm').reset(); updatePreview(); $('#connectDialog').showModal(); }
  function updatePreview() { const [first, second] = selectedIds.map(person); const form = $('#connectForm'); const type = form.type.value; const label = form.label.value.trim() || 'connected'; $('#customLabel').hidden = type !== 'custom'; $('#connectionPreview').textContent = type === 'parent' ? `${first?.name || 'A'} is the parent of ${second?.name || 'B'}.` : type === 'partner' ? `${first?.name || 'A'} and ${second?.name || 'B'} are partners.` : `${first?.name || 'A'} is ${label} to ${second?.name || 'B'}.`; }
  function isAncestor(ancestorId, descendantId) { const parents = state.links.filter(link => link.type === 'parent' && link.to === descendantId).map(link => link.from); return parents.includes(ancestorId) || parents.some(parentId => isAncestor(ancestorId, parentId)); }
  function addLink(link) { if (link.from === link.to) return notice('A person cannot be connected to themselves.'); if (state.links.some(existing => existing.type === link.type && existing.from === link.from && existing.to === link.to)) return notice('That exact connection already exists.'); if (link.type === 'parent' && isAncestor(link.to, link.from)) return notice('This would make someone their own ancestor.'); snapshot(); state.links.push({ id: uid('link'), ...link }); save(); notice('Connection saved.'); selectedIds = []; render(); }
  function formRelative(event) { event.preventDefault(); const data = new FormData(event.currentTarget); const anchor = person(selectedIds[0]); if (!anchor) return; snapshot(); const newcomer = { id: uid('person'), treeId: anchor.treeId, name: data.get('name').trim(), birthYear: data.get('birthYear').trim(), place: data.get('place').trim(), story: data.get('story').trim(), living: data.has('living') }; state.people.push(newcomer); if (pendingRelation === 'parent') state.links.push({ id: uid('link'), type: 'parent', from: newcomer.id, to: anchor.id }); else if (pendingRelation === 'child') state.links.push({ id: uid('link'), type: 'parent', from: anchor.id, to: newcomer.id }); else if (pendingRelation === 'partner') state.links.push({ id: uid('link'), type: 'partner', from: anchor.id, to: newcomer.id }); else if (pendingRelation === 'sibling') { const shared = state.links.find(link => link.type === 'parent' && link.to === anchor.id); if (shared) state.links.push({ id: uid('link'), type: 'parent', from: shared.from, to: newcomer.id }); else { const unknown = { id: uid('person'), treeId: anchor.treeId, name: 'Unknown parent', birthYear: '', place: '', story: 'Placeholder created for shared parent.', living: false, unknown: true }; state.people.push(unknown); state.links.push({ id: uid('link'), type: 'parent', from: unknown.id, to: anchor.id }, { id: uid('link'), type: 'parent', from: unknown.id, to: newcomer.id }); } } save(); $('#personDialog').close(); selectedIds = [newcomer.id]; notice('Relative added and tree formed.'); render(); }
  function createTree(event) { event.preventDefault(); const data = new FormData(event.currentTarget); snapshot(); const treeId = uid('tree'); state.trees.push({ id: treeId, name: data.get('treeName').trim(), x: 80 + state.trees.length * 230, y: 85 + state.trees.length * 50 }); state.people.push({ id: uid('person'), treeId, name: data.get('rootName').trim(), birthYear: '', place: '', story: '', living: true }); save(); $('#treeDialog').close(); notice('Your family tree is planted.'); render(); }
  function downloadBackup() { const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), garden: state }, null, 2)], { type: 'application/json' }); const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'infinitree-backup.json' }); link.click(); URL.revokeObjectURL(link.href); notice('Full garden backup downloaded.'); }
  function restoreBackup(file) { const reader = new FileReader(); reader.onload = () => { try { const imported = JSON.parse(reader.result); const garden = imported.garden || imported; if (!Array.isArray(garden.people) || !Array.isArray(garden.trees) || !Array.isArray(garden.links)) throw new Error(); snapshot(); state = garden; save(); selectedIds = []; render(); notice('Garden restored successfully.'); } catch { notice('That file is not a valid InfiniTREE backup.'); } }; reader.readAsText(file); }
  function search(query) { const area = $('#searchResults'); const term = query.trim().toLowerCase(); if (!term) { area.hidden = true; area.replaceChildren(); return; } const hits = state.people.filter(entry => [entry.name, entry.birthYear, entry.place].some(value => value?.toLowerCase().includes(term))).slice(0, 8); area.innerHTML = hits.length ? hits.map(entry => `<button class="search-result" data-result-id="${entry.id}"><strong>${esc(entry.name)}</strong><small>${esc(tree(entry.treeId)?.name || '')} · ${esc(entry.place || entry.birthYear || 'Details unknown')}</small></button>`).join('') : '<p class="hint">No family member found yet.</p>'; area.hidden = false; }
  document.addEventListener('click', event => { const card = event.target.closest('[data-person-id]'); if (card) return selectPerson(card.dataset.personId); const mode = event.target.closest('[data-mode]'); if (mode) return setMode(mode.dataset.mode); const profileAction = event.target.closest('[data-profile-grow]'); if (profileAction) { const profilePerson = selectedIds[0]; $('#profileDialog').close(); setMode('grow'); selectedIds = [profilePerson]; render(); openPersonForm(profileAction.dataset.profileGrow); } const result = event.target.closest('[data-result-id]'); if (result) { const entry = person(result.dataset.resultId); selectedIds = [entry.id]; $('#searchInput').value = ''; search(''); openProfile(entry); render(); } if (event.target.closest('[data-action="new-tree"]')) $('#treeDialog').showModal(); });
  document.addEventListener('click', event => { const label = event.target.closest('.family-label[data-tree-id]'); if (label && activeMode === 'walk') return openFamilyDetails(tree(label.dataset.treeId)); const familyPerson = event.target.closest('[data-family-person]'); if (familyPerson) { $('#familyDialog').close(); const entry = person(familyPerson.dataset.familyPerson); if (entry) { selectedIds = [entry.id]; render(); openProfile(entry); } } });
  document.addEventListener('click', event => { const navItem = event.target.closest('[data-section]'); if (navItem) return setSection(navItem.dataset.section); if (event.target.closest('[data-publish-post]')) { const input = $('#postText'); const text = input?.value.trim(); if (!text) return notice('Write an update before posting.'); state.community.posts.unshift({ id: uid('post'), author: 'You', text, audience: 'Invited family', time: 'Just now' }); save(); renderCommunity(); return notice('Private family update saved.'); } if (event.target.closest('[data-rsvp]')) return notice('Your response is saved locally in this prototype.'); if (event.target.closest('[data-local-event]')) return notice('A private gathering draft will be available with family accounts.'); const thread = event.target.closest('[data-message-person]'); if (thread) return notice(`Private messaging with ${thread.dataset.messagePerson} needs secure family accounts.`); });
  let treeDrag = null;
  $('#overviewButton').addEventListener('click', () => { focusedFamilyId = null; setMode('walk'); fitScene(); });
  document.addEventListener('click', event => {
    const familyButton = event.target.closest('[data-open-tree]');
    if (familyButton) openTreeScene(familyButton.dataset.openTree);
  });
  document.addEventListener('pointerdown', event => { const label = event.target.closest('.family-label[data-tree-id]'); if (!label || activeMode !== 'arrange') return; const family = tree(label.dataset.treeId); if (!family) return; event.preventDefault(); treeDrag = { family, element: label.closest('.family'), x: event.clientX, y: event.clientY, originX: family.x, originY: family.y }; label.setPointerCapture?.(event.pointerId); });
  document.addEventListener('pointermove', event => { if (!treeDrag) return; const nextX = Math.max(15, treeDrag.originX + event.clientX - treeDrag.x); const nextY = Math.max(15, treeDrag.originY + event.clientY - treeDrag.y); treeDrag.family.x = nextX; treeDrag.family.y = nextY; treeDrag.element.style.left = `${nextX}px`; treeDrag.element.style.top = `${nextY}px`; });
  document.addEventListener('pointerup', () => { if (!treeDrag) return; save(); treeDrag = null; render(); notice('Family tree moved.'); });
  $('#garden').addEventListener('wheel', event => { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); zoomGarden(gardenView.scale * (event.deltaY < 0 ? 1.12 : .88), event.clientX - rect.left, event.clientY - rect.top); }, { passive: false });
  $('#garden').addEventListener('pointerdown', event => { if (event.target.closest('.person-card,.family-label,.map-controls,.orchard-tree,.scene-top')) return; event.currentTarget.setPointerCapture?.(event.pointerId); activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); if (activePointers.size === 1) activePointers.pan = { x: event.clientX, y: event.clientY, viewX: gardenView.x, viewY: gardenView.y }; if (activePointers.size === 2) { const points = [...activePointers.values()]; activePointers.pinch = { distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y), scale: gardenView.scale }; } });
  $('#garden').addEventListener('pointermove', event => { if (!activePointers.has(event.pointerId)) return; activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); if (activePointers.size === 1 && activePointers.pan) { gardenView.x = activePointers.pan.viewX + event.clientX - activePointers.pan.x; gardenView.y = activePointers.pan.viewY + event.clientY - activePointers.pan.y; applyGardenView(); } else if (activePointers.size === 2 && activePointers.pinch) { const points = [...activePointers.values()]; const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y); zoomGarden(activePointers.pinch.scale * distance / activePointers.pinch.distance); } });
  const endGardenPointer = event => { activePointers.delete(event.pointerId); if (activePointers.size < 2) delete activePointers.pinch; if (!activePointers.size) delete activePointers.pan; };
  $('#garden').addEventListener('pointerup', endGardenPointer); $('#garden').addEventListener('pointercancel', endGardenPointer);
  $('#addTreeButton').addEventListener('click', () => $('#treeDialog').showModal()); $('#gardenButton').addEventListener('click', () => { selectedIds = []; render(); }); $('#clearSelection').addEventListener('click', () => { selectedIds = []; render(); }); $('#primaryAction').addEventListener('click', () => { if (activeMode === 'grow') openPersonForm('child'); else if (activeMode === 'connect' && selectedIds.length === 2) openConnect(); else if (selectedIds[0]) openProfile(person(selectedIds[0])); else notice('Choose a person in the garden first.'); });
  $('#tidyButton').addEventListener('click', () => { state.trees.forEach((entry, index) => { entry.x = 65 + (index % 2) * 430; entry.y = 82 + Math.floor(index / 2) * 300; }); save(); render(); notice('The garden is tidy again.'); }); $('#simpleButton').addEventListener('click', () => { document.body.classList.toggle('simple'); const on = document.body.classList.contains('simple'); $('#simpleButton').setAttribute('aria-pressed', on); }); $('#backupButton').addEventListener('click', downloadBackup); $('#restoreInput').addEventListener('change', event => event.target.files[0] && restoreBackup(event.target.files[0])); $('#searchInput').addEventListener('input', event => search(event.target.value));
  $('#zoomIn').addEventListener('click', () => zoomGarden(gardenView.scale * 1.2)); $('#zoomOut').addEventListener('click', () => zoomGarden(gardenView.scale / 1.2)); $('#resetView').addEventListener('click', resetGardenView);
  $('#personForm').addEventListener('submit', formRelative); $('#treeForm').addEventListener('submit', createTree); $('#connectForm').addEventListener('input', updatePreview); $('#connectForm').addEventListener('change', updatePreview); $('#connectForm').addEventListener('submit', event => { event.preventDefault(); const data = new FormData(event.currentTarget); addLink({ type: data.get('type'), from: selectedIds[0], to: selectedIds[1], label: data.get('label').trim() }); $('#connectDialog').close(); }); $('#profileClose').addEventListener('click', () => $('#profileDialog').close()); $('#familyClose').addEventListener('click', () => $('#familyDialog').close());
  document.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && undoStack.length) { event.preventDefault(); state = JSON.parse(undoStack.pop()); save(); selectedIds = []; render(); notice('Last change undone.'); } });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
  render();
  fitScene();
  window.addEventListener('resize', () => { if (activeSection === 'garden') { render(); fitScene(); } });
})();
