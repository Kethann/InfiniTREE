export const sharedPersonIds = (family,share) => share.scope === 'family' ? family.people.map(person => person.id) : share.personIds;

export function validateTreeShares(database) {
  const identifiers = new Set();
  const users = new Set(database.users.map(user => user.id));
  for (const family of database.families) {
    if (family.treeShares === undefined) continue;
    if (!Array.isArray(family.treeShares)) throw new Error('Invalid tree sharing data.');
    const people = new Set(family.people.map(person => person.id));
    for (const share of family.treeShares) {
      if (!share || typeof share.id !== 'string' || !share.id || identifiers.has(share.id) || !/^[a-f0-9]{64}$/.test(share.hash) ||
          typeof share.email !== 'string' || !share.email || typeof share.relationship !== 'string' || share.relationship.length > 80 ||
          !['pending','requested','approved','revoked','declined'].includes(share.status) || !Number.isFinite(share.expiresAt) ||
          !Array.isArray(share.personIds) || !share.personIds.length || new Set(share.personIds).size !== share.personIds.length || share.personIds.some(id => !people.has(id)) ||
          (share.recipientId && (!users.has(share.recipientId) || share.recipientId === family.ownerId || database.users.find(user => user.id === share.recipientId).email !== share.email)) ||
          (['requested','approved','declined'].includes(share.status) && !share.recipientId) ||
          (share.scope !== undefined && !['selected','family'].includes(share.scope)) ||
          (share.recipientPersonId && !sharedPersonIds(family,share).includes(share.recipientPersonId))) throw new Error('Invalid tree sharing permission.');
      identifiers.add(share.id);
    }
    const claims = [...family.members.filter(member => member.personId).map(member => ({personId:member.personId,userId:member.userId})),...family.treeShares.filter(share => share.status === 'approved' && share.recipientPersonId).map(share => ({personId:share.recipientPersonId,userId:share.recipientId}))];
    const peopleClaims = new Map(), accountClaims = new Map();
    for (const claim of claims) {
      if (peopleClaims.has(claim.personId) && peopleClaims.get(claim.personId) !== claim.userId || accountClaims.has(claim.userId) && accountClaims.get(claim.userId) !== claim.personId) throw new Error('Conflicting confirmed person identities.');
      peopleClaims.set(claim.personId,claim.userId); accountClaims.set(claim.userId,claim.personId);
    }
  }
}

export async function handleTreeSharing(options) {
  const {pathname,method,body,auth,database,transact,respond,response,origin,clean,emailAddress,fail,token,digest,identifier,throttle} = options;
  const creation = pathname.match(/^\/api\/families\/([^/]+)\/tree-shares$/);
  if (!creation && !pathname.startsWith('/api/tree-shares')) return false;
  const entries = source => source.families.flatMap(family => (family.treeShares || []).map(share => ({family,share})));
  const status = share => share.status === 'pending' && share.expiresAt <= Date.now() ? 'expired' : share.status;
  const summary = ({family,share},outgoing = false) => ({id:share.id,familyName:family.name,ownerName:database.users.find(user => user.id === family.ownerId).name,relationship:share.relationship,status:status(share),scope:share.scope || 'selected',recipientPersonName:family.people.find(person => person.id === share.recipientPersonId)?.name || '',peopleCount:sharedPersonIds(family,share).length,...(outgoing ? {familyId:family.id,email:share.email,personIds:sharedPersonIds(family,share),requesterName:database.users.find(user => user.id === share.recipientId)?.name || ''} : {})});
  const find = (source,id) => entries(source).find(entry => entry.share.id === id);
  if (pathname === '/api/tree-shares' && method === 'GET') {
    const all = entries(database);
    respond(response,200,{incoming:all.filter(({share}) => share.recipientId === auth.user.id).map(entry => summary(entry)),outgoing:all.filter(({family}) => family.ownerId === auth.user.id).map(entry => summary(entry,true))});
    return true;
  }
  if (creation && method === 'POST') {
    const result = await transact(next => {
      const family = next.families.find(item => item.id === creation[1] && item.ownerId === auth.user.id);
      if (!family) fail(404,'Only the owner can share this tree.');
      if (body.consent !== true) fail(400,'Confirm permission to share the selected names and relationships.');
      let email;
      if (body.replyTo) {
        if (body.email) fail(400,'Choose one recipient.');
        const original = find(next,body.replyTo);
        if (!original || original.share.recipientId !== auth.user.id || original.share.status !== 'approved') fail(404,'This shared tree is no longer available.');
        email = next.users.find(user => user.id === original.family.ownerId).email;
      } else email = emailAddress(body.email);
      if (email === auth.user.email) fail(400,'Choose another relative, not your own account.');
      const scope = body.scope || 'selected';
      if (!['selected','family'].includes(scope)) fail(400,'Choose selected people or the whole tree.');
      if (scope === 'family' && body.futureConsent !== true) fail(400,'Confirm permission to include future names and connections.');
      if (scope === 'selected' && (!Array.isArray(body.personIds) || !body.personIds.length || body.personIds.length > 300 || body.personIds.some(id => !family.people.some(person => person.id === id)))) fail(400,'Select people from this shared tree.');
      const personIds = scope === 'family' ? family.people.map(person => person.id) : [...new Set(body.personIds)];
      const recipientPersonId = body.recipientPersonId || null;
      if (recipientPersonId && !personIds.includes(recipientPersonId)) fail(400,'Include the relative’s own card in the shared selection.');
      if (recipientPersonId && family.members.some(member => member.personId === recipientPersonId && next.users.find(user => user.id === member.userId).email !== email)) fail(409,'That card is already linked to a different account.');
      family.treeShares ||= [];
      if (family.treeShares.some(share => share.email === email && ['pending','requested','approved'].includes(status(share)))) fail(409,'Sharing already exists for this relative. Stop it before choosing a new selection.');
      const raw = token();
      const share = {id:identifier(),email,personIds,scope,recipientPersonId,relationship:clean(body.relationship || '', 'family connection',80,true),hash:digest(raw),status:'pending',createdAt:new Date().toISOString(),expiresAt:Date.now()+7*86400000};
      family.treeShares.push(share);
      return {id:share.id,url:origin+'/#tree-share='+raw,expiresAt:share.expiresAt};
    });
    respond(response,201,result); return true;
  }
  if (['/api/tree-shares/preview','/api/tree-shares/accept'].includes(pathname) && method === 'POST') {
    throttle('tree-share:'+auth.user.id,40,60000);
    const raw = clean(body.token,'tree invitation',100);
    const inspect = source => {
      const entry = entries(source).find(({share}) => share.hash === digest(raw) && share.email === auth.user.email && status(share) === 'pending');
      if (!entry) fail(404,'This tree invitation is unavailable, expired, or intended for another email.');
      return entry;
    };
    if (pathname.endsWith('/preview')) respond(response,200,summary(inspect(database)));
    else {
      await transact(next => {
        const {share} = inspect(next);
        if (body.confirm !== true) fail(400,'Confirm that you want to view this shared tree.');
        if (share.recipientPersonId && body.identityConfirm !== true) fail(400,'Confirm that the named card represents you, or ask the owner to correct it.');
        share.recipientId = auth.user.id; share.status = 'requested';
      });
      respond(response,200,{ok:true});
    }
    return true;
  }
  const action = pathname.match(/^\/api\/tree-shares\/([^/]+)(?:\/(approve|revoke|decline))?$/);
  if (!action) fail(404,'Shared tree not found.');
  if (method === 'GET' && !action[2]) {
    const entry = find(database,action[1]);
    if (!entry || entry.share.recipientId !== auth.user.id || entry.share.status !== 'approved') fail(404,'Shared tree not found or access has ended.');
    const {family,share} = entry;
    const selected = new Set(sharedPersonIds(family,share));
    respond(response,200,{...summary(entry),people:family.people.filter(person => selected.has(person.id)).map(({id,name}) => ({id,name})),links:family.links.filter(link => selected.has(link.from) && selected.has(link.to)).map(({from,to,type,label,kind,union}) => ({from,to,type,label,...(kind ? {kind} : {}),...(union ? {union} : {})}))});
    return true;
  }
  if (method === 'POST' && action[2]) {
    await transact(next => {
      const entry = find(next,action[1]);
      const operation = action[2];
      if (!entry || (operation === 'decline' ? entry.share.recipientId !== auth.user.id : entry.family.ownerId !== auth.user.id)) fail(404,'Shared tree not found.');
      const {share} = entry;
      if (operation === 'approve') {
        if (share.status !== 'requested') fail(409,'The relative must accept before you approve.');
        if (body.confirm !== true) fail(400,'Confirm the requester is your relative before approving.');
        if (share.recipientPersonId && [...entry.family.members.filter(member => member.personId).map(member => ({personId:member.personId,userId:member.userId})),...(entry.family.treeShares || []).filter(item => item.status === 'approved' && item.recipientPersonId).map(item => ({personId:item.recipientPersonId,userId:item.recipientId}))].some(identity => identity.personId === share.recipientPersonId && identity.userId !== share.recipientId || identity.userId === share.recipientId && identity.personId !== share.recipientPersonId)) fail(409,'This identity conflicts with another approved card. Correct it before approving.');
        share.status = 'approved';
      } else {
        if (!['pending','requested','approved'].includes(share.status)) fail(409,'This sharing permission has already ended.');
        share.status = operation === 'revoke' ? 'revoked' : 'declined';
      }
    });
    respond(response,200,{ok:true}); return true;
  }
  fail(404,'Shared tree not found.');
}
