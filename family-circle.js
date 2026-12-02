(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const button = (action, label, value = '', style = 'secondary') => '<button type="button" class="' + style + '" data-circle-action="' + action + '" data-value="' + escape(value) + '">' + escape(label) + '</button>';
  const input = (name, label, value = '', type = 'text', attributes = '') => '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + escape(value) + '" ' + attributes + '></label>';
  const textArea = (name, label, value = '', maximum = 2000) => '<label>' + label + '<textarea name="' + name + '" maxlength="' + maximum + '">' + escape(value) + '</textarea></label>';
  const option = (value,label,selected) => '<option value="' + escape(value) + '"' + (selected ? ' selected' : '') + '>' + escape(label) + '</option>';
  const form = (name, contents, label) => '<form data-circle-form="' + name + '" class="circle-form">' + contents + '<button class="primary" type="submit">' + label + '</button></form>';
  const date = value => new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const avatar = name => '<span class="initials">' + escape(name.split(/\s+/).slice(0,2).map(part => [...part][0] || '').join('')) + '</span>';
  let root, context, enabled = false, generation = 0, session = null, families = [], requests = [], family = null, view = 'feed', authMode = 'login', message = '', error = false, newInvite = null, invitePreview = null;
  let inviteToken = new URLSearchParams(location.hash.slice(1)).get('invite') || '';
  let editingEventId = null, editingLinkId = null, editingHistoryId = null;
  let treeReaderController = null;
  const readerFocusByFamily = new Map();
  let networkController = null, networkSignature = '', networkBusy = false;
  let treeShareToken = new URLSearchParams(location.hash.slice(1)).get('tree-share') || '';
  let treeShareData = {incoming:[],outgoing:[]}, treeSharePreview = null, sharedTree = null, newTreeShare = null, shareReplyId = '';
  if (inviteToken || treeShareToken) history.replaceState(null,'',location.pathname + location.search);
  const own = () => family?.ownerId === session?.user.id;
  const memberName = userId => family.members.find(member => member.userId === userId)?.name || 'Former member';
  async function api(path, body, method = 'POST') {
    const response = await fetch('/api/' + path,{method:body === undefined ? 'GET' : method,credentials:'same-origin',cache:'no-store',headers:body === undefined ? {} : {'Content-Type':'application/json','X-CSRF-Token':session?.csrf || ''},body:body === undefined ? undefined : JSON.stringify(body)});
    const result = await response.json().catch(() => ({error:'The family server is unavailable. Restart node server.mjs, then try again.'}));
    if (!response.ok) { if (response.status === 401) { session = null; family = null; } throw new Error(result.error || 'The request failed.'); }
    return result;
  }
  function notice(text, failed = false) {
    message = text; error = failed;
    if (!enabled) return;
    const target = root.querySelector('#circleNotice');
    if (target) { target.hidden = !text; target.className = failed ? 'form-error' : 'preview'; target.textContent = text; }
  }
  async function refresh(familyId = family?.id) {
    const ticket = generation;
    const listing = await api('families');
    if (!enabled || ticket !== generation) return;
    families = listing.families; requests = listing.requests;
    const chosen = families.find(item => item.id === familyId) || families[0];
    const nextFamily = chosen ? await api('families/' + chosen.id) : null;
    const nextShares = await api('tree-shares');
    let nextSharedTree = null;
    if (view === 'shares' && sharedTree && nextShares.incoming.some(item => item.id === sharedTree.id && item.status === 'approved')) {
      try { nextSharedTree = await api('tree-shares/' + sharedTree.id); }
      catch (failure) { notice(failure.message,true); }
    }
    if (!enabled || ticket !== generation) return;
    treeShareData = nextShares; sharedTree = nextSharedTree;
    family = nextFamily;
    if (!family && !['join','create','shares','network'].includes(view)) view = 'home';
    render();
  }
  function audienceFields(record = {}) {
    const chosen = record.audience || 'family';
    return '<fieldset class="audience-fields"><legend>Who can see this?</legend><select name="audience" aria-label="Audience">' + [['family','Everyone in this family circle'],['selected','Only selected family members'],['private','Only me']].map(([value,label]) => option(value,label,value === chosen)).join('') + '</select><div class="audience-members"' + (chosen === 'selected' ? '' : ' hidden') + '>' + family.members.filter(member => member.userId !== session.user.id).map(member => '<label class="check"><input type="checkbox" name="recipient" value="' + escape(member.userId) + '"' + (record.recipients?.includes(member.userId) ? ' checked' : '') + '>' + escape(member.name) + '</label>').join('') + (family.members.length === 1 ? '<p class="hint">Invite and approve a relative before choosing selected members.</p>' : '') + '</div><small>Never public. The server checks this audience before returning the content.</small></fieldset>';
  }
  const audienceBody = values => ({audience:values.get('audience'),recipients:values.getAll('recipient')});
  const audienceLabel = post => post.audience === 'private' ? 'Only you' : post.audience === 'selected' ? 'Selected members' : 'Family circle';
  function authScreen() {
    return '<div class="circle-welcome"><section><p class="eyebrow">FAMILY, NOT FOLLOWERS</p><h2>Your tree becomes<br>your family circle.</h2><p>Add names. Invite the people behind them. Share your everyday moments with relatives who choose to join.</p><ol class="circle-steps"><li><strong>Create a circle</strong><span>Share names and connections from one tree.</span></li><li><strong>Invite, accept, approve</strong><span>A name is not an account. Each relative joins by choice.</span></li><li><strong>Share with your people</strong><span>Family posts, replies, gatherings, and your own privacy choices.</span></li></ol><div class="local-note">Local multi-account preview. This server runs on your computer; links will not work on relatives’ other devices until the app is hosted. Email verification and password recovery are not connected.</div></section><section class="community-card"><p class="eyebrow">YOUR ACCOUNT</p><h2>' + (authMode === 'register' ? 'Make yourself at home.' : 'Welcome to the circle.') + '</h2>' + (inviteToken ? '<p class="preview">You have an invitation. Sign in with the email the family owner invited.</p>' : '') + form('auth',
      (authMode === 'register' ? input('name','Your display name','','text','required maxlength="100" autocomplete="name"') : '') + input('email','Email address','','email','required maxlength="254" autocomplete="username"') + input('password','Password · at least 12 characters','','password','required minlength="12" maxlength="128" autocomplete="' + (authMode === 'register' ? 'new-password' : 'current-password') + '"'),authMode === 'register' ? 'Create account' : 'Sign in') + '<div class="circle-switch">' + button('auth-mode',authMode === 'register' ? 'Already have an account? Sign in' : 'New here? Create an account') + '</div><p class="hint">Use a test password, not a password you use elsewhere. Accounts are saved on this local server.</p></section></div>';
  }
  function createScreen() {
    const trees = context.state.trees;
    const source = trees.find(tree => tree.id === context.familyId) || trees[0];
    const people = source ? context.state.people.filter(person => person.treeId === source.id) : [];
    return '<section class="community-card"><p class="eyebrow">START WITH ONE FAMILY</p><h2>Open a family circle</h2><p class="hint">This creates a separate shared space on the server. Your local garden stays unchanged. Only names and connections are copied—not stories, dates, places or contact details. Later edits in the local garden do not automatically change this shared copy.</p>' + form('create',
      (source ? '<label>Tree to share<select name="sourceTree">' + trees.map(tree => option(tree.id,tree.name,source.id === tree.id)).join('') + '</select></label>' : '') +
      input('name','Circle name',source?.name || '', 'text','required maxlength="100"') +
      (source ? '<label>Which card is you?<select name="personId">' + option('','I am not listed in this tree',true) + people.map(person => option(person.id,person.name,false)).join('') + '</select></label>' : '<p class="hint">Your account name will be the first person in this circle.</p>') +
      '<p class="preview" id="circleImportCount">' + (people.length || 1) + ' names will be visible to approved circle members. Names and relationships remain visible within the circle; optional profile details have separate audience controls.</p><label class="check"><input name="consent" type="checkbox" required>I have permission to share these names and relationships, and any card I claim is mine.</label>','Create private circle') + '</section>';
  }
  function joinScreen() {
    return '<section class="community-card"><p class="eyebrow">JOIN BY INVITATION</p><h2>A place has been saved for you.</h2><p class="hint">Paste the invitation link the family owner gave you. Use the same email address they invited. No family posts are visible until the owner approves your request.</p>' + form('preview-invite',input('invitation','Invitation link or code',inviteToken,'text','required autocomplete="off"'),'Review invitation') +
      (invitePreview ? '<div class="invite-preview"><p class="eyebrow">' + escape(invitePreview.familyName) + '</p><h3>Is this your card: ' + escape(invitePreview.personName) + '?</h3><p class="hint">Expires ' + date(invitePreview.expiresAt) + '. Joining links your account to this existing person, rather than creating a duplicate.</p>' + form('accept-invite','<label class="check"><input name="confirm" type="checkbox" required>This is me, and I want to join this family circle.</label>','Accept & request access') + '</div>' : '') + '</section>';
  }
  function homeScreen() {
    return '<section class="community-card"><p class="eyebrow">A PRIVATE PLACE TO BELONG</p><h2>Bring your family together.</h2><p class="hint">Create a circle from your tree, or join one through an invitation. There is no public family directory.</p><div class="event-actions">' + button('view','Create a family circle','create','primary') + button('view','I have an invitation','join') + '</div></section>' + (requests.length ? '<section class="community-card"><h2>Your join requests</h2>' + requests.map(request => '<div class="circle-member"><strong>' + escape(request.familyName) + '</strong><span class="circle-badge">' + escape(request.status) + '</span></div>').join('') + '<p class="hint">After acceptance, ask the family owner to confirm and approve you. Refresh to check the result.</p></section>' : '');
  }
  function feedScreen() {
    return '<section class="community-card"><h2>Small moments. Shared roots.</h2><details class="circle-composer"><summary>+ Share an update with your family</summary>' + form('post',textArea('text','What’s happening in your family?','',4000) + audienceFields(),'Share update') + '</details></section>' +
      (family.posts.slice().reverse().map(post => '<article class="community-card"><div class="post-head">' + avatar(post.authorName) + '<div><strong>' + escape(post.authorName) + '</strong><small>' + escape(date(post.createdAt)) + ' · ' + audienceLabel(post) + '</small></div></div><p class="post-copy">' + escape(post.text) + '</p><div class="event-actions"><button class="secondary" data-circle-action="like" data-value="' + escape(post.id) + '" aria-pressed="' + post.likes.includes(session.user.id) + '">♡ ' + post.likes.length + (post.likes.includes(session.user.id) ? ' · Loved' : ' · Send love') + '</button>' + (post.authorId === session.user.id || own() ? button('delete-post','Remove',post.id,'text-button') : '') + '</div><div class="circle-comments">' + post.comments.map(comment => '<div class="circle-comment"><strong>' + escape(comment.authorName) + '</strong><p>' + escape(comment.text) + '</p></div>').join('') + '</div>' + form('comment','<input type="hidden" name="postId" value="' + escape(post.id) + '">' + input('text','Reply · same audience as the update','','text','required maxlength="1000"'),'Reply') + '</article>').join('') || '<section class="community-card"><h2>Your first shared memory starts here.</h2><p class="hint">Only approved family members in the chosen audience can read an update or reply to it.</p></section>');
  }
  function membersScreen() {
    const rows = family.members.map(member => '<div class="circle-member"><div class="post-head">' + avatar(member.name) + '<div><strong>' + escape(member.name) + '</strong><small>' + escape(member.personId ? family.people.find(person => person.id === member.personId)?.name : 'No person card linked') + ' · ' + member.role + '</small></div></div>' +
      (member.profile ? '<div class="member-details"><p>' + escape(member.profile.about) + '</p><p>' + escape(member.profile.place) + '</p><p>' + escape(member.profile.contact) + '</p></div>' : '<p class="hint">No profile details shared with you.</p>') + (own() && member.userId !== session.user.id ? button('remove-member','Remove access',member.userId,'text-button') : '') + '</div>').join('');
    const invitations = own() ? '<section class="community-card"><div class="circle-title-row"><h2>Invitations & requests</h2>' + button('view','Invite a relative','invite','primary') + '</div><p class="hint">Email addresses are not verified in this local version. Confirm the requester is really your relative before approving. A tree-to-tree connection never grants access.</p>' +
      (family.invites.slice().reverse().map(invite => '<div class="invite-row"><div><strong>' + escape(family.people.find(person => person.id === invite.personId)?.name) + '</strong><small>' + escape(invite.email) + '</small><span class="circle-badge">' + escape(invite.status) + '</span>' + (invite.requesterName ? '<p class="hint">Account: ' + escape(invite.requesterName) + '</p>' : '') + '</div><div class="event-actions">' + (invite.status === 'requested' ? button('approve','Confirm & approve',invite.id,'primary') : '') + (['pending','requested'].includes(invite.status) ? button('revoke','Revoke',invite.id) : '') + '</div></div>').join('') || '<p class="hint">No invitations yet. Invite a relative using an existing person card.</p>') + '</section>' : '';
    return '<section class="community-card"><h2>The people in your circle</h2><p class="hint">' + family.members.length + ' signed-in members · ' + family.people.length + ' names in the shared tree. These are different counts.</p>' + rows + (!own() ? '<div class="panel-section">' + button('leave','Leave this family circle','','text-button') + '<p class="hint">Your tree card and existing posts remain, but this account loses access. You will need a fresh invitation to return.</p></div>' : '') + '</section>' + invitations;
  }
  function treeScreen() {
    const names = new Map(family.people.map(person => [person.id,person.name]));
    return '<div id="circleRelationshipReader"></div><details class="circle-tree-records"><summary>Manage people & recorded links</summary><section class="community-card"><h2>People in this family</h2><p class="hint">Names are family records. An approved membership links a person to their own account. Profiles are never claimed just by matching a name.</p><div class="circle-people">' + family.people.map(person => {
      const member = family.members.find(member => member.personId === person.id);
      return '<article class="circle-person">' + avatar(person.name) + '<h3>' + escape(person.name) + '</h3><span class="circle-badge">' + (member ? 'Joined the circle' : 'Tree record only') + '</span>' + (own() && !member ? button('invite-person','Invite this person',person.id) : '') + '</article>';
    }).join('') + '</div></section><section class="community-card"><h2>Family connections</h2>' + (family.links.map(link => '<p class="connection-entry">' + escape(names.get(link.from)) + (link.type === 'parent' ? ' is a ' + (link.kind && link.kind !== 'birth' ? escape(link.kind) + ' ' : '') + 'parent of ' : link.type === 'partner' ? (link.union==='married' ? ' has a recorded marriage with ' : ' is a partner of ') : ' → ') + escape(names.get(link.to)) + (link.type === 'custom' ? ' · ' + escape(link.label) : '') + '</p>'+(link.description ? '<p class="relationship-description">'+escape(link.description)+'</p>' : '')).join('') || '<p class="hint">No connections copied into this circle.</p>') + '</section></details>';
  }
  function treeSharesScreen() {
    const statusLabel = status => ({pending:'Invitation ready',requested:'Waiting for owner approval',approved:'View access active',revoked:'Stopped by owner',declined:'Declined / left',expired:'Invitation expired'}[status]);
    const reply = treeShareData.incoming.find(item => item.id === shareReplyId && item.status === 'approved');
    const intro = '<section class="community-card"><p class="eyebrow">SEPARATE TREES, SHARED ROOTS</p><h2>Connected trees</h2><p>Cousins can have their own families and still stay connected. Share a chosen part of your tree without merging families.</p><p class="hint">View-only access for one account. No posts, occasions, member profiles, dates, places or contact details are included. Sharing back is a separate choice.</p></section>';
    const invitation = '<section class="community-card"><details'+(treeShareToken ? ' open' : '')+'><summary>Open a tree invitation</summary>'+form('tree-share-preview',input('invitation','Private invitation link',treeShareToken,'text','required maxlength="500"'),'Review invitation')+'</details>'+(treeSharePreview ? '<div class="invite-preview"><h3>'+escape(treeSharePreview.familyName)+'</h3><p>'+escape(treeSharePreview.ownerName)+' wants to share '+treeSharePreview.peopleCount+' names and the connections between them.</p>'+form('tree-share-accept','<label class="check"><input type="checkbox" name="confirm" required>I want to view this tree. I am not joining its family circle.</label>','Accept & request access')+'<p class="hint">The owner must confirm your identity before any names become visible.</p></div>' : '')+'</section>';
    const incoming = '<section class="community-card"><h2>Shared with you</h2>'+(treeShareData.incoming.map(item => '<article class="tree-share-row"><div><strong>'+escape(item.familyName)+'</strong><small>From '+escape(item.ownerName)+' · '+item.peopleCount+' people</small>'+(item.relationship ? '<small>Connection described by owner: '+escape(item.relationship)+'</small>' : '')+'<span class="circle-badge">'+statusLabel(item.status)+'</span></div><div class="event-actions">'+(item.status === 'approved' ? button('tree-share-open','View tree',item.id,'primary')+button('tree-share-back','Share mine back',item.id) : '')+(['requested','approved'].includes(item.status) ? button('tree-share-decline',item.status === 'requested' ? 'Decline' : 'Remove my access',item.id) : '')+'</div></article>').join('') || '<p class="hint">No trees shared with you yet. Open a private invitation from your relative.</p>')+'</section>';
    const owned = families.filter(item => item.owner);
    const source = '<div class="tree-share-sources" role="group" aria-label="Choose your tree to share">'+owned.map(item => '<button type="button" class="secondary" data-circle-action="tree-share-source" data-value="'+escape(item.id)+'" aria-pressed="'+(family?.id === item.id)+'">'+escape(item.name)+'</button>').join('')+'</div>';
    const composer = '<section class="community-card" id="treeShareComposer"><h2>'+(reply ? 'Share back with '+escape(reply.ownerName) : 'Share your tree')+'</h2>'+source+(own() ? form('tree-share-create',
      (reply ? '<p class="preview">Only '+escape(reply.ownerName)+' will be invited. Their other family members do not gain access.</p>'+button('tree-share-cancel-reply','Choose a different relative') : input('email',"Your relative’s email",'','email','required maxlength="254"'))+
      input('relationship','Family connection · optional',reply?.relationship || '','text','maxlength="80" placeholder="For example, cousins"')+'<fieldset class="tree-share-selection"><legend>Choose the people they can see</legend><p class="hint">Only connections between selected people are included. New people are not added automatically.</p><div class="event-actions">'+button('tree-share-select-all','Select all')+button('tree-share-select-none','Clear selection')+'</div><div class="tree-share-choices">'+family.people.map(person => '<label class="check"><input type="checkbox" name="person" value="'+escape(person.id)+'">'+escape(person.name)+'</label>').join('')+'</div><p id="treeShareCount" role="status">0 people selected</p></fieldset><label class="check"><input type="checkbox" name="consent" required>I have permission to share these selected names and connections with this relative.</label>','Create private invitation') : '<p class="hint">Choose a tree you own, or create a circle from your local family tree first.</p>'+button('view','Create a circle','create'))+
      (newTreeShare ? '<div class="invite-preview"><h3>Tree invitation ready</h3><label>Private link<input id="treeShareLink" readonly value="'+escape(newTreeShare.url)+'"></label>'+button('tree-share-copy','Copy link','','primary')+'<p class="hint">Not emailed. Give this link directly to your relative. It expires in seven days. A localhost link only works on this computer; other devices need a hosted server.</p></div>' : '')+'</section>';
    const outgoing = '<section class="community-card"><h2>Shared by you</h2>'+(treeShareData.outgoing.map(item => '<article class="tree-share-row"><div><strong>'+escape(item.familyName)+'</strong><small>To '+escape(item.email)+' · '+item.peopleCount+' selected people</small><span class="circle-badge">'+statusLabel(item.status)+'</span>'+(item.requesterName ? '<small>Requesting account: '+escape(item.requesterName)+'</small>' : '')+'</div><div class="event-actions">'+(item.status === 'requested' ? button('tree-share-approve','Confirm & approve',item.id,'primary') : '')+(['pending','requested','approved','expired'].includes(item.status) ? button('tree-share-revoke','Stop sharing',item.id) : '')+'</div></article>').join('') || '<p class="hint">You have not shared a tree outside its circle.</p>')+'<p class="hint">To change the selection, stop sharing and send a new invitation. Stopping one direction does not stop the other. Previously seen content or screenshots cannot be recalled.</p></section>';
    let detail = '';
    if (sharedTree) {
      const names = new Map(sharedTree.people.map(person => [person.id,person.name]));
      detail = '<section class="community-card" id="sharedTreeDetail"><div class="circle-title-row"><h2>'+escape(sharedTree.familyName)+'</h2>'+button('tree-share-close','Close tree')+'</div><span class="circle-badge">Read-only · selected people</span><p class="hint">Shared by '+escape(sharedTree.ownerName)+'. This does not merge records or verify the connection between your families.</p><div class="circle-people">'+sharedTree.people.map(person => '<article class="circle-person">'+avatar(person.name)+'<h3>'+escape(person.name)+'</h3></article>').join('')+'</div><h3>Connections in this selection</h3>'+(sharedTree.links.map(link => '<p class="connection-entry">'+escape(names.get(link.from))+(link.type === 'parent' ? ' is a '+(link.kind && link.kind !== 'birth' ? escape(link.kind)+' ' : '')+'parent of ' : link.type === 'partner' ? (link.union==='married' ? ' has a recorded marriage with ' : ' is a partner of ') : ' → ')+escape(names.get(link.to))+(link.type === 'custom' ? ' · '+escape(link.label) : '')+'</p>').join('') || '<p class="hint">No recorded connections between these selected people.</p>')+'</section>';
    }
    return intro+detail+incoming+invitation+composer+outgoing;
  }
  function inviteScreen() {
    if (!own()) return '<section class="community-card"><p>Ask the family owner to invite relatives.</p></section>';
    const available = family.people.filter(person => !family.members.some(member => member.personId === person.id));
    return '<section class="community-card"><p class="eyebrow">GROW YOUR CIRCLE</p><h2>Invite the person behind a name.</h2><p class="hint">Send this to a relative you know. The invitation is linked to their email and existing person card, expires in seven days, and can be revoked. After they accept, you approve their membership.</p>' +
      (available.length ? form('invite','<label>Person already in the tree<select name="personId">' + available.map(person => option(person.id,person.name,false)).join('') + '</select></label>' + input('email','Their email address','','email','required maxlength="254"'),'Create invitation link') : '<p class="preview">Every person in this shared tree already has a linked account.</p>') +
      (newInvite ? '<div class="invite-preview"><h3>Your invitation is ready</h3><p class="hint">No email was sent. Copy this link and give it directly to your relative. It is only shown here once; revoke and recreate it if lost.</p><label>Private invitation link<input id="circleInviteLink" readonly value="' + escape(newInvite.url) + '"></label><div class="event-actions">' + button('copy-invite','Copy invitation link','','primary') + '</div><p class="local-note">This localhost link works only on this computer. Hosting is required before inviting relatives on other devices.</p></div>' : '') + '</section>';
  }
  function profileScreen() {
    const profile = family.members.find(member => member.userId === session.user.id).profile || {};
    return '<section class="community-card"><p class="eyebrow">YOU DECIDE WHAT TO SHARE</p><h2>Your details, your choice.</h2><p class="hint">Your name and recorded family connections stay visible to circle members. These optional personal details can be shared with the family, selected members, or kept to yourself. The family owner cannot override this choice in the app.</p>' + form('profile',textArea('about','A little about you',profile.about || '') + input('place','Place · optional',profile.place || '','text','maxlength="150"') + input('contact','Contact details · optional',profile.contact || '','text','maxlength="200"') + audienceFields(profile),'Save my sharing choices') + '</section>';
  }
  function gatheringsScreen() {
    const original = family.events.find(event => event.id === editingEventId && event.authorId === session.user.id);
    return '<section class="community-card"><h2>' + (original ? 'Update this occasion' : 'Occasions that bring us together') + '</h2><p class="hint">Invite your chosen circle members, explain the ceremony and preserve its meaning. Members see it when they open or refresh the app. No email, text or push notification is sent.</p>' + form('event',
      '<input type="hidden" name="eventId" value="' + escape(original?.id || '') + '">' + input('title','Occasion',original?.title || '','text','required maxlength="150"') + '<div class="form-row">' + input('date','Date',original?.date || '','date','required') + input('time','Time · optional',original?.time || '','time') + '</div>' + input('place','Venue',original?.place || '','text','maxlength="200"') + textArea('note','A note for the guests',original?.note || '') + window.EventInvitations.fields(original || {}) + audienceFields(original || {}),original ? 'Save event changes' : 'Share gathering') + (original ? button('cancel-event-edit','Cancel editing') : '') + '</section>' + family.events.slice().reverse().map(event => '<section class="community-card"><p class="eyebrow">' + escape(date(event.date + 'T12:00:00')) + ' · ' + audienceLabel({...event,audience:event.audience || 'family'}) + '</p><h2>' + escape(event.title) + '</h2><p class="hint">' + escape([event.time,event.timeZone,event.place].filter(Boolean).join(' · ')) + '</p><p class="post-copy">' + escape(event.note) + '</p>' + window.EventInvitations.details(event) + '<div class="event-actions">' + ['Going','Maybe','Not going'].map(response => '<button class="secondary" data-circle-action="rsvp" data-value="' + escape(event.id) + '" data-response="' + response + '" aria-pressed="' + event.responses.some(item => item.userId === session.user.id && item.response === response) + '"' + (event.status === 'cancelled' ? ' disabled' : '') + '>' + response + '</button>').join('') + (event.authorId === session.user.id ? button('edit-event','Edit / cancel event',event.id) + button('share-event','Prepare guest invitation',event.id,'primary') : '') + '</div><p class="hint">' + (event.responses.map(item => escape(memberName(item.userId)) + ': ' + item.response).join(' · ') || 'No responses yet.') + '</p><p class="hint">' + (event.updatedAt ? 'Last updated ' + escape(date(event.updatedAt)) + '. ' : '') + 'After a change, confirm your plans with the host. External invitation copies do not update automatically.</p></section>').join('');
  }
  function historyScreen() {
    const entries = family.history || [];
    const editing = entries.find(entry=>entry.id===editingHistoryId && entry.authorId===session.user.id);
    const author = entry => entry.authorName+(entry.recordedBy && entry.recordedBy!==entry.authorName ? ' · written down by '+entry.recordedBy : '');
    return '<section class="community-card"><h2>Our family history</h2><p class="hint">Stories for the next generation. Only circle members can read them; connected-tree viewers cannot. Local garden stories are not copied here automatically.</p><details class="circle-composer"'+(editing ? ' open' : '')+'><summary>'+(editing ? 'Edit your story' : '+ Write a family story')+'</summary>'+form('history','<input type="hidden" name="entryId" value="'+escape(editing?.id || '')+'"><input type="hidden" name="revision" value="'+escape(editing?.revision || '')+'">'+window.FamilyHistory.fields(editing || {recordedBy:session.user.name})+'<label class="check"><input type="checkbox" name="consent" required>I have permission to share this story with all current and future circle members.</label>','Save family story')+(editing ? button('cancel-history','Cancel editing') : '')+'</details></section>'+window.FamilyHistory.cards(entries,entry=>'<div class="event-actions">'+(entry.authorId===session.user.id ? button('edit-history','Edit story',entry.id) : '')+(entry.authorId===session.user.id || own() ? button('delete-history','Delete story',entry.id) : '')+'</div>',author);
  }
  function render() {
    if (!enabled) return;
    treeReaderController?.dispose(); treeReaderController = null;
    networkController?.dispose(); networkController = null; networkSignature = '';
    root.classList.add('circle-host');
    const noticeMarkup = '<p id="circleNotice" role="status" class="' + (error ? 'form-error' : 'preview') + '"' + (message ? '' : ' hidden') + '>' + escape(message) + '</p>';
    if (!session?.user) { root.innerHTML = noticeMarkup + authScreen(); return; }
    const heading = '<div class="circle-account"><div>' + avatar(session.user.name) + '<div><strong>' + escape(session.user.name) + '</strong><small>' + escape(session.user.email) + ' · local server account</small></div></div><div class="event-actions">' + button('refresh','Refresh') + button('logout','Sign out') + '</div></div>';
    const sidebar = '<aside class="circle-sidebar"><p class="eyebrow">YOUR PRIVATE CIRCLES</p><label class="circle-picker">Choose a circle<select name="circlePicker">' + (families.length ? families.map(item => option(item.id,item.name,item.id === family?.id)).join('') : option('','No joined circles yet',true)) + '</select></label><div class="circle-list">' + families.map(item => '<button data-circle-action="family" data-value="' + escape(item.id) + '"' + (family?.id === item.id ? ' aria-current="true"' : '') + '><strong>' + escape(item.name) + '</strong><small>' + item.memberCount + ' members · ' + item.peopleCount + ' tree records</small></button>').join('') + '</div>' + button('view','+ Create a circle','create','text-button') + button('view','Join with invitation','join','text-button') + '<details class="circle-info"><summary>Privacy & server information</summary><div class="local-note">No public search. No automatic access through relatives or connected trees. Server owners can access the database; this is not end-to-end encrypted.</div></details>' + (requests.some(request => request.status === 'requested') ? button('view','View my join requests','home') : '') + '</aside>';
    const tabs = family ? '<div class="circle-family-heading"><p class="eyebrow">INVITATION-ONLY FAMILY SPACE</p><h2>' + escape(family.name) + '</h2><p>' + family.members.length + ' members · shared on this server, not in local drafts</p></div><nav class="circle-tabs" aria-label="Family circle sections">' + [['feed','Updates'],['tree','Shared tree'],['history','History'],['members','Members'],['gatherings','Gatherings'],['profile','My privacy']].map(([key,label]) => '<button data-circle-action="view" data-value="' + key + '"' + (view === key ? ' aria-current="page"' : '') + '>' + label + '</button>').join('') + '</nav>' : '';
    const screens = {create:createScreen,join:joinScreen,home:homeScreen,feed:feedScreen,members:membersScreen,tree:treeScreen,history:historyScreen,invite:inviteScreen,profile:profileScreen,gatherings:gatheringsScreen,shares:treeSharesScreen,network:networkScreen};
    const activeView = !family && !['create','join','home','shares','network'].includes(view) ? 'home' : view;
    root.innerHTML = noticeMarkup + heading + '<div class="circle-layout">' + sidebar + '<div class="circle-main">' + (['create','join','home','shares','network'].includes(activeView) ? '' : tabs) + (screens[activeView] || homeScreen)() + '</div></div>';
    root.querySelector('.circle-sidebar').insertAdjacentHTML('beforeend',button('view','Connected trees','shares')+button('view','Relationship map','network'));
    if (activeView === 'tree' && own()) root.querySelector('.circle-main .community-card').insertAdjacentHTML('afterbegin','<div class="event-actions">'+button('view','Share with another family','shares','primary')+'</div>');
    if (activeView === 'tree' || activeView === 'shares') root.querySelector('.circle-main .community-card').insertAdjacentHTML('beforeend',button('view','Explore relationship map','network'));
    if (activeView === 'tree' && own()) root.querySelector('.circle-main').insertAdjacentHTML('beforeend','<section class="community-card"><details><summary>Add a person to this shared tree</summary>'+form('tree-record',input('name','Name','','text','required maxlength="150"')+'<label>Relationship to an existing person<select name="relation"><option value="">No connection recorded yet</option><option value="child">Their child</option><option value="parent">Their parent</option><option value="partner">Their partner</option></select></label><label>Existing person<select name="personId">'+family.people.map(person=>option(person.id,person.name,false)).join('')+'</select></label><label>Parent link, if used<select name="kind"><option value="birth">Birth</option><option value="adoptive">Adoptive</option><option value="step">Step</option></select></label><label class="check"><input type="checkbox" name="consent" required>I have permission to add this name and relationship. Whole-tree viewers will see it automatically.</label>','Add shared person')+'<p class="hint">Updates the server tree, not the local garden. Selected-person viewers do not gain access to new people.</p></details></section>');
    const sharingForm = root.querySelector('[data-circle-form="tree-share-create"]');
    if (activeView === 'tree' && own()) root.querySelector('.circle-main').insertAdjacentHTML('beforeend','<section class="community-card"><details><summary>Connect existing people / correct a connection</summary>'+form('tree-link','<label>First person<select name="from">'+family.people.map(person=>option(person.id,person.name,false)).join('')+'</select></label><label>Relationship<select name="type"><option value="parent">First person is the parent of the second</option><option value="partner">They are partners</option></select></label><label>Second person<select name="to">'+family.people.map(person=>option(person.id,person.name,false)).join('')+'</select></label><label>Parent link, if used<select name="kind"><option value="birth">Birth</option><option value="adoptive">Adoptive</option><option value="step">Step</option></select></label><label class="check"><input type="checkbox" name="consent" required>This relationship is known and I have permission to record it.</label>','Save connection')+family.links.map(link=>'<div class="tree-share-row"><span>'+escape(family.people.find(person=>person.id===link.from)?.name)+' → '+escape(family.people.find(person=>person.id===link.to)?.name)+' · '+escape(link.type)+'</span>'+button('edit-tree-link','Details',link.id)+button('remove-tree-link','Remove connection',link.id)+'</div>').join('')+'</details></section>');
    const connectionForm=root.querySelector('[data-circle-form="tree-link"]');
    if (connectionForm) connectionForm.querySelector('[type="submit"]').insertAdjacentHTML('beforebegin',textArea('description','Relationship description · circle members only')+'<label>Partnership record, if partners<select name="union"><option value="partner">Partners · marriage not specified</option><option value="married">Recorded marriage</option></select></label><p class="hint">Descriptions are visible to circle members, not tree-share viewers. Recording marriage changes the shared relationship label.</p>');
    const editingLink=activeView==='tree' && own() && family.links.find(link=>link.id===editingLinkId);
    if (editingLink) root.querySelector('.circle-main').insertAdjacentHTML('beforeend','<section class="community-card" id="connectionDetails"><h2>Relationship details</h2><p>'+escape(family.people.find(person=>person.id===editingLink.from)?.name)+' ↔ '+escape(family.people.find(person=>person.id===editingLink.to)?.name)+'</p>'+form('tree-link-details',textArea('description','Description, dates or source',editingLink.description || '')+(editingLink.type==='partner' ? '<label>Partnership record<select name="union">'+option('partner','Partners · marriage not specified',editingLink.union!=='married')+option('married','Recorded marriage',editingLink.union==='married')+'</select></label>' : '')+'<p class="hint">Descriptions are shared with circle members only and excluded from tree shares. Descriptions do not establish kinship. Marriage status is part of the shared relationship.</p><label class="check"><input type="checkbox" name="consent" required>I have permission to share these details with this circle.</label>','Save details')+button('cancel-tree-link','Cancel')+'</section>');
    if (sharingForm) sharingForm.querySelector('[type="submit"]').insertAdjacentHTML('beforebegin','<details><summary>Automatic updates & identity</summary><label class="check"><input type="checkbox" name="futureConsent">Share the whole tree, including future names and connections, with this relative.</label><p class="hint">Off by default. Existing selected-person invitations stay limited. Profiles and posts remain excluded.</p><label>Which person is this relative? · optional<select name="recipientPersonId">'+option('','Do not link an identity',true)+family.people.map(person=>option(person.id,person.name,false)).join('')+'</select></label><p class="hint">They must confirm this card is theirs, and you must approve. The same approved account can then connect its visible records across trees. Names alone never match people.</p></details>');
    const acceptance = root.querySelector('[data-circle-form="tree-share-accept"]');
    if (acceptance && treeSharePreview?.scope === 'family') acceptance.insertAdjacentHTML('afterbegin','<p class="preview">This invitation includes the whole tree and future names and connections.</p>');
    if (acceptance && treeSharePreview?.recipientPersonName) acceptance.querySelector('[type="submit"]').insertAdjacentHTML('beforebegin','<label class="check"><input type="checkbox" name="identityConfirm" required>The card “'+escape(treeSharePreview.recipientPersonName)+'” represents me. Connect it to my approved records in trees I can see.</label>');
    if (activeView === 'tree') treeReaderController=window.RelationshipReader.mount(root.querySelector('#circleRelationshipReader'),{trees:[{id:family.id,name:family.name}],people:family.people.map(person=>({...person,treeId:family.id})),links:family.links},readerFocusByFamily.get(family.id) || family.members.find(member=>member.userId===session.user.id)?.personId,{onFocus:personId=>readerFocusByFamily.set(family.id,personId)});
    if (activeView === 'network') loadNetwork();
  }
  function networkScreen() {
    return '<section class="community-card"><h2>Your connected relationship map</h2><p class="hint">Only records you can access are included. Confirmed account identities connect records across trees; matching names do not. Family descriptions such as “cousins” are not proof.</p><p id="networkStatus" role="status">Checking access…</p><div id="networkMap"></div><p class="hint">Checks for changes every five seconds while this map is open and visible. Local garden edits are separate. Whole-tree sharing includes future names only when explicitly enabled.</p></section>';
  }
  async function loadNetwork() {
    if (!enabled || view !== 'network' || !session?.user || networkBusy || document.hidden) return;
    const ticket = generation;
    networkBusy = true;
    try {
      const graph = await api('relationship-network');
      if (!enabled || ticket !== generation || view !== 'network' || !root.querySelector('#networkMap')) return;
      const signature = JSON.stringify(graph);
      if (!networkController) networkController = window.RelationshipMap.mount(root.querySelector('#networkMap'),graph,graph.selfId);
      else if (signature !== networkSignature) networkController.update(graph);
      networkSignature = signature;
      root.querySelector('#networkStatus').textContent = 'Up to date · only permitted records';
    } catch (failure) {
      if (!enabled || ticket !== generation || view !== 'network') return;
      networkController?.dispose(); networkController = null; networkSignature = '';
      if (root.querySelector('#networkMap')) root.querySelector('#networkMap').replaceChildren();
      if (root.querySelector('#networkStatus')) root.querySelector('#networkStatus').textContent = 'Could not verify access. '+failure.message;
      if (!session?.user) render();
    } finally { networkBusy = false; }
  }
  async function submit(event) {
    const target = event.target.closest('[data-circle-form]');
    if (!enabled || !target) return;
    event.preventDefault();
    const submitter = target.querySelector('[type="submit"]');
    if (submitter.disabled) return;
    submitter.disabled = true;
    const values = new FormData(target);
    const submissionGeneration = generation;
    notice('');
    try {
      const endpoint = 'families/' + family?.id;
      switch (target.dataset.circleForm) {
        case 'auth': {
          const ticket = generation;
          const result = await api(authMode === 'register' ? 'register' : 'login',{name:values.get('name'),email:values.get('email'),password:values.get('password')});
          if (!enabled || ticket !== generation) return;
          generation++; session = result; family = null; newInvite = null; sharedTree = null; treeShareData = {incoming:[],outgoing:[]}; view = treeShareToken ? 'shares' : inviteToken ? 'join' : 'feed'; await refresh(); return;
        }
        case 'create': {
          const sourceId = values.get('sourceTree');
          const people = sourceId ? context.state.people.filter(person => person.treeId === sourceId).map(person => ({id:person.id,name:person.name})) : [{id:crypto.randomUUID(),name:session.user.name}];
          const ids = new Set(people.map(person => person.id));
          const links = sourceId ? context.state.links.filter(link => ids.has(link.from) && ids.has(link.to)).map(({from,to,type,label,kind,union}) => ({from,to,type,label,kind,union})) : [];
          const result = await api('families',{name:values.get('name'),people,links,personId:sourceId ? values.get('personId') : people[0].id,consent:values.has('consent')});
          view = 'members'; notice('Your circle is ready. Invite relatives from the names already in this tree.'); await refresh(result.id); return;
        }
        case 'preview-invite': {
          const raw = String(values.get('invitation')).trim();
          let parsed = raw;
          if (raw.includes('#')) parsed = new URLSearchParams(raw.slice(raw.indexOf('#') + 1)).get('invite') || '';
          invitePreview = null; inviteToken = parsed;
          invitePreview = await api('invites/preview',{token:inviteToken}); render(); return;
        }
        case 'accept-invite': await api('invites/accept',{token:inviteToken,confirm:values.has('confirm')}); inviteToken = ''; invitePreview = null; view = 'home'; notice('Request sent. The owner must confirm you before family content becomes available.'); await refresh(); return;
        case 'invite': newInvite = await api(endpoint + '/invites',{personId:values.get('personId'),email:values.get('email')}); notice('Invitation created—not emailed. Copy the private link below.'); await refresh(); return;
        case 'tree-share-create': {
          const reply = treeShareData.incoming.find(item => item.id === shareReplyId && item.status === 'approved');
          const result = await api(endpoint+'/tree-shares',{...(reply ? {replyTo:reply.id} : {email:values.get('email')}),relationship:values.get('relationship'),personIds:values.getAll('person'),consent:values.has('consent'),scope:values.has('futureConsent') ? 'family' : 'selected',futureConsent:values.has('futureConsent'),recipientPersonId:values.get('recipientPersonId')});
          if (!enabled || submissionGeneration !== generation) return;
          newTreeShare = result;
          notice('Private tree invitation created. Copy the link and send it directly to your relative.'); await refresh(); root.querySelector('#treeShareLink')?.scrollIntoView({block:'center'}); return;
        }
        case 'tree-share-preview': {
          const raw = String(values.get('invitation')).trim();
          treeShareToken = raw.includes('#') ? new URLSearchParams(raw.slice(raw.indexOf('#')+1)).get('tree-share') || '' : raw;
          treeSharePreview = null;
          const result = await api('tree-shares/preview',{token:treeShareToken});
          if (!enabled || submissionGeneration !== generation) return;
          treeSharePreview = result; render(); return;
        }
        case 'tree-share-accept': await api('tree-shares/accept',{token:treeShareToken,confirm:values.has('confirm'),identityConfirm:values.has('identityConfirm')}); if (!enabled || submissionGeneration !== generation) return; treeShareToken = ''; treeSharePreview = null; notice('Request sent. Your relative must confirm and approve you before you can view their tree.'); await refresh(); return;
        case 'tree-link-details': await api(endpoint+'/tree-links/'+editingLinkId,{description:values.get('description'),...(values.has('union') ? {union:values.get('union')} : {}),consent:values.has('consent')},'PATCH'); editingLinkId=null; notice('Relationship details saved for circle members.'); break;
        case 'tree-record': await api(endpoint+'/tree-records',{name:values.get('name'),personId:values.get('personId'),relation:values.get('relation'),kind:values.get('kind'),consent:values.has('consent')}); notice('Person added. Permitted relationship maps update automatically.'); break;
        case 'tree-link': await api(endpoint+'/tree-links',{from:values.get('from'),to:values.get('to'),type:values.get('type'),kind:values.get('kind'),description:values.get('description'),...(values.get('type')==='partner' ? {union:values.get('union')} : {}),consent:values.has('consent')}); notice('Connection saved. Relationships recalculate from the recorded links.'); break;
        case 'history': {
          const entryId = values.get('entryId');
          await api(endpoint+'/history'+(entryId ? '/'+entryId : ''),{...window.FamilyHistory.body(values),revision:Number(values.get('revision')),consent:values.has('consent')},entryId ? 'PATCH' : 'POST');
          editingHistoryId=null; notice('Story saved for circle members.'); break;
        }
        case 'post': await api(endpoint + '/posts',{text:values.get('text'),...audienceBody(values)}); notice('Update shared with your chosen audience.'); break;
        case 'comment': await api(endpoint + '/posts/' + values.get('postId') + '/comments',{text:values.get('text')}); notice('Reply shared with the update’s audience.'); break;
        case 'profile': await api(endpoint + '/profile',{about:values.get('about'),place:values.get('place'),contact:values.get('contact'),...audienceBody(values)},'PATCH'); notice('Your sharing choices are saved.'); break;
        case 'event': {
          const eventId = values.get('eventId');
          await api(endpoint + '/events' + (eventId ? '/' + eventId : ''),{...window.EventInvitations.body(values),...audienceBody(values)},eventId ? 'PATCH' : 'POST');
          editingEventId = null; notice('Occasion saved for your chosen audience. Send or resend external invitations yourself.'); break;
        }
      }
      await refresh();
    } catch (failure) { notice(failure.message,true); if (!session?.user && target.dataset.circleForm !== 'auth') render(); }
    finally { submitter.disabled = false; }
  }
  async function click(event) {
    const target = event.target.closest('[data-circle-action]');
    if (!enabled || !target || target.disabled) return;
    const value = target.dataset.value, endpoint = 'families/' + family?.id;
    target.disabled = true;
    try {
      switch (target.dataset.circleAction) {
        case 'auth-mode': authMode = authMode === 'login' ? 'register' : 'login'; message = ''; render(); return;
        case 'view': editingHistoryId = null; view = value; editingEventId = null; newInvite = null; newTreeShare = null; sharedTree = null; shareReplyId = ''; message = ''; render(); return;
        case 'family': editingHistoryId = null; view = 'feed'; newInvite = null; message = ''; await refresh(value); return;
        case 'refresh': if (!session?.user) { await mount(root,context); return; } await refresh(); return;
        case 'logout': await api('logout',{}); window.EventInvitations.close(); generation++; session = null; family = null; families = []; requests = []; newInvite = null; editingEventId = null; sharedTree = null; newTreeShare = null; treeSharePreview = null; treeShareData = {incoming:[],outgoing:[]}; shareReplyId = ''; message = 'Signed out. Shared family content has been cleared from this view.'; render(); return;
        case 'tree-share-source': newTreeShare = null; await refresh(value); return;
        case 'edit-tree-link': editingLinkId=value; render(); root.querySelector('#connectionDetails')?.scrollIntoView({block:'nearest'}); root.querySelector('#connectionDetails textarea')?.focus({preventScroll:true}); return;
        case 'cancel-tree-link': editingLinkId=null; render(); return;
        case 'edit-history': editingHistoryId=value; render(); root.querySelector('[data-circle-form="history"] input[name="title"]')?.focus(); return;
        case 'cancel-history': editingHistoryId=null; render(); return;
        case 'delete-history': {
          const entry = family.history?.find(item=>item.id===value);
          if (!entry || !confirm('Delete this family story for all circle members? This cannot be undone here.')) return;
          await api(endpoint+'/history/'+value,{revision:entry.revision},'DELETE');
          editingHistoryId=null; notice('Family story deleted.'); break;
        }
        case 'remove-tree-link': if (!confirm('Remove this recorded connection? People stay in the tree. Derived relationships may change for everyone who can see these records.')) return; await api(endpoint+'/tree-links/'+value,{},'DELETE'); notice('Connection removed. People kept.'); break;
        case 'tree-share-select-all':
        case 'tree-share-select-none': root.querySelectorAll('[name="person"]').forEach(input => { input.checked = target.dataset.circleAction === 'tree-share-select-all'; }); updateTreeShareCount(); return;
        case 'tree-share-open': {
          const ticket = generation;
          sharedTree = null;
          const result = await api('tree-shares/'+value);
          if (!enabled || ticket !== generation || view !== 'shares') return;
          sharedTree = result; render(); root.querySelector('#sharedTreeDetail').scrollIntoView({block:'start'}); return;
        }
        case 'tree-share-close': sharedTree = null; render(); return;
        case 'tree-share-back': shareReplyId = value; newTreeShare = null; render(); root.querySelector('#treeShareComposer').scrollIntoView({block:'start'}); return;
        case 'tree-share-cancel-reply': shareReplyId = ''; render(); return;
        case 'tree-share-copy':
          try { await navigator.clipboard.writeText(newTreeShare.url); notice('Link copied. Send it only to your intended relative.'); }
          catch { root.querySelector('#treeShareLink').select(); notice('Copy the selected link manually.'); }
          return;
        case 'tree-share-approve': if (!confirm('Have you confirmed this account really belongs to your relative outside the app? Email addresses are not verified in this local preview. Approval gives view-only access to the selected tree records, not circle membership.')) return; await api('tree-shares/'+value+'/approve',{confirm:true}); notice('Selected tree access approved.'); break;
        case 'tree-share-revoke':
        case 'tree-share-decline': if (!confirm('End this direction of sharing? The trees stay separate. Previously seen copies cannot be recalled. Sharing in the opposite direction stays unchanged.')) return; await api('tree-shares/'+value+'/'+(target.dataset.circleAction === 'tree-share-revoke' ? 'revoke' : 'decline'),{}); sharedTree = null; newTreeShare = null; notice('This sharing permission has ended.'); break;
        case 'invite-person': view = 'invite'; newInvite = null; render(); root.querySelector('[name="personId"]').value = value; return;
        case 'edit-event': editingEventId = value; render(); root.querySelector('[data-circle-form="event"]').scrollIntoView({block:'start'}); return;
        case 'cancel-event-edit': editingEventId = null; render(); return;
        case 'share-event': { const occasion = family.events.find(item => item.id === value && item.authorId === session.user.id); if (occasion) window.EventInvitations.open(occasion); return; }
        case 'copy-invite':
          try { await navigator.clipboard.writeText(newInvite.url); notice('Invitation link copied. Share it only with the intended relative.'); }
          catch { root.querySelector('#circleInviteLink').select(); notice('Copy the selected invitation link manually.'); }
          return;
        case 'approve': if (!confirm('Have you confirmed this account belongs to your relative? Approving grants access to family-wide posts, names and relationships.')) return; await api(endpoint + '/invites/' + value + '/approve',{}); notice('Relative approved. Their account is now linked to the existing card.'); break;
        case 'revoke': if (!confirm('Revoke this invitation or pending join request?')) return; await api(endpoint + '/invites/' + value + '/revoke',{}); notice('Invitation revoked.'); break;
        case 'remove-member': if (!confirm('Remove this account’s access? Their tree record and previous posts remain.')) return; await api(endpoint + '/members/' + value,{},'DELETE'); notice('Access removed. Existing copies or screenshots cannot be recalled.'); break;
        case 'leave': if (!confirm('Leave this circle? Your existing posts and tree card stay, but you lose access.')) return; await api(endpoint + '/members/' + session.user.id,{},'DELETE'); family = null; view = 'home'; notice('You have left this circle.'); break;
        case 'like': await api(endpoint + '/posts/' + value + '/like',{}); break;
        case 'delete-post': if (!confirm('Remove this update and all its replies? This cannot be undone.')) return; await api(endpoint + '/posts/' + value,{},'DELETE'); notice('Update removed.'); break;
        case 'rsvp': await api(endpoint + '/events/' + value + '/rsvp',{response:target.dataset.response}); notice('Your RSVP is shared with the family.'); break;
      }
      await refresh();
    } catch (failure) { notice(failure.message,true); if (!session?.user || target.dataset.circleAction === 'tree-share-open') render(); }
    finally { target.disabled = false; }
  }
  function change(event) {
    if (event.target.name === 'futureConsent') {
      root.querySelectorAll('[name="person"]').forEach(input=>{ input.disabled=event.target.checked; });
      updateTreeShareCount();
    }
    if (event.target.name === 'person' && event.target.closest('[data-circle-form="tree-share-create"]')) updateTreeShareCount();
    if (event.target.name === 'invitation' && event.target.closest('[data-circle-form="tree-share-preview"]')) { treeSharePreview = null; root.querySelector('[data-circle-form="tree-share-accept"]')?.closest('.invite-preview').remove(); }
    if (event.target.name === 'circlePicker' && event.target.value) {
      view = 'feed'; message = ''; newInvite = null;
      refresh(event.target.value).catch(failure => notice(failure.message,true));
    }
    if (event.target.name === 'audience') event.target.closest('fieldset').querySelector('.audience-members').hidden = event.target.value !== 'selected';
    if (event.target.name === 'sourceTree') {
      const target = event.target.form;
      const tree = context.state.trees.find(tree => tree.id === event.target.value);
      const people = context.state.people.filter(person => person.treeId === tree.id);
      target.elements.name.value = tree.name;
      target.elements.personId.innerHTML = option('','I am not listed in this tree',true) + people.map(person => option(person.id,person.name,false)).join('');
      root.querySelector('#circleImportCount').textContent = people.length + ' names will be visible to approved circle members. Optional profile details are not copied.';
    }
    if (event.target.name === 'invitation') { invitePreview = null; root.querySelector('.invite-preview')?.remove(); }
  }
  function updateTreeShareCount() {
    const whole = root.querySelector('[name="futureConsent"]')?.checked;
    const selected = new Set(whole ? family.people.map(person=>person.id) : [...root.querySelectorAll('[name="person"]:checked')].map(input => input.value));
    const count = family.links.filter(link => selected.has(link.from) && selected.has(link.to)).length;
    root.querySelector('#treeShareCount').textContent = selected.size+' people and '+count+' connections selected'+(whole ? ' · future people included' : '');
  }
  async function mount(element, nextContext) {
    root = element; context = nextContext; enabled = true;
    const ticket = ++generation;
    root.classList.add('circle-host');
    root.innerHTML = '<div class="community-card" role="status">Opening your family circles…</div>';
    root.onsubmit = submit; root.onclick = click; root.onchange = change;
    try {
      const result = await api('session');
      if (!enabled || ticket !== generation) return;
      session = result;
      if (treeShareToken) view = 'shares'; else if (inviteToken) view = 'join';
      if (session.user) await refresh(); else render();
    } catch (failure) {
      if (!enabled || ticket !== generation) return;
      session = null; message = failure.message; error = true; render();
    }
  }
  window.FamilyCircle = {
    mount,
    hasInvite:() => !!inviteToken || !!treeShareToken,
    unmount:() => { if (enabled) window.EventInvitations.close(); enabled = false; generation++; treeReaderController?.dispose(); treeReaderController = null; readerFocusByFamily.clear(); networkController?.dispose(); networkController = null; networkSignature = ''; if (root) { root.querySelector('#networkMap')?.replaceChildren(); root.classList.remove('circle-host'); root.onsubmit = null; root.onclick = null; root.onchange = null; } family = null; newInvite = null; editingEventId = null; sharedTree = null; newTreeShare = null; treeSharePreview = null; treeShareData = {incoming:[],outgoing:[]}; shareReplyId = ''; }
  };
  setInterval(loadNetwork,5000);
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) loadNetwork(); });
  window.addEventListener('hashchange',() => {
    const shared = new URLSearchParams(location.hash.slice(1)).get('tree-share');
    if (shared) {
      treeShareToken = shared; treeSharePreview = null; sharedTree = null; view = 'shares'; message = '';
      history.replaceState(null,'',location.pathname + location.search);
      window.dispatchEvent(new Event('family-invitation')); return;
    }
    const incoming = new URLSearchParams(location.hash.slice(1)).get('invite');
    if (!incoming) return;
    inviteToken = incoming; invitePreview = null; view = 'join'; message = '';
    history.replaceState(null,'',location.pathname + location.search);
    window.dispatchEvent(new Event('family-invitation'));
  });
})();
