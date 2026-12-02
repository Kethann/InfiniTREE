import { randomBytes, randomUUID, scrypt, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { openCircleStorage } from './circle-storage.mjs';
import EventData from './event-schema.js';
import FamilyHistory from './family-history.js';
import { handleTreeSharing } from './tree-sharing.mjs';
import { relationshipNetwork } from './relationship-network.mjs';

const derive = promisify(scrypt);
const identifier = () => randomUUID();
const token = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, label, maximum = 200, optional = false) => {
  if (typeof value !== 'string' || value.trim().length > maximum || (!optional && !value.trim())) fail(400, 'Enter a valid ' + label + '.');
  return value.trim();
};
const emailAddress = value => {
  const email = clean(value, 'email address', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  return email;
};
const isoNow = () => new Date().toISOString();
const active = (family, userId) => family.members.find(member => member.userId === userId);
const ownerOnly = (family, userId) => { if (family.ownerId !== userId) fail(403, 'Only the family owner can manage invitations and membership.'); };
const publicUser = user => ({ id:user.id, name:user.name, email:user.email });
const passwordKey = (password, salt) => derive(password, salt, 64, {N:32768,r:8,p:3,maxmem:64 * 1024 * 1024});
const canRead = (record, userId) => record.authorId === userId || record.audience === 'family' || (record.audience === 'selected' && record.recipients.includes(userId));
const eventReadable = (event,userId) => canRead({...event,audience:event.audience ?? 'family',recipients:event.recipients || []},userId);

export async function createCircleApi({ dataDir, origin, secureCookies = false }) {
  const storage = await openCircleStorage(dataDir);
  let database = storage.read();
  let queue = Promise.resolve();
  const transact = operation => {
    const task = queue.then(async () => {
      const next = structuredClone(database);
      const result = await operation(next);
      await storage.write(next);
      database = next;
      return result;
    });
    queue = task.catch(() => {});
    return task;
  };
  const limits = new Map();
  const throttle = (key, maximum, windowMs) => {
    const now = Date.now();
    if (limits.size > 1000) for (const [entry, value] of limits) if (value.until < now) limits.delete(entry);
    const current = limits.get(key);
    if (!current || current.until < now) { limits.set(key,{count:1,until:now+windowMs}); return; }
    if (++current.count > maximum) fail(429, 'Too many attempts. Please try again later.');
  };
  const cookieName = secureCookies ? '__Host-infinitree' : 'infinitree_session';
  const cookie = (value, age = 604800) => cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + (secureCookies ? '; Secure' : '');
  function sessionFor(request, source = database) {
    const raw = String(request.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!raw || raw.length > 200) return null;
    return source.sessions.find(session => session.hash === digest(raw) && session.expiresAt > Date.now()) || null;
  }
  function authenticated(request, source = database) {
    const session = sessionFor(request,source);
    const user = session && source.users.find(entry => entry.id === session.userId);
    if (!user) fail(401, 'Sign in to your family circle.');
    return {user,session};
  }
  function familyFor(source, familyId, userId) {
    const family = source.families.find(item => item.id === familyId);
    if (!family || !active(family,userId)) fail(404, 'Family circle not found or access has ended.');
    return family;
  }
  function audience(body, family, userId) {
    if (!['family','selected','private'].includes(body.audience)) fail(400,'Choose who can see this.');
    const recipients = body.audience === 'selected' && Array.isArray(body.recipients) ? [...new Set(body.recipients)] : [];
    if (body.audience === 'selected' && !recipients.length) fail(400,'Choose at least one family member.');
    if (recipients.some(recipient => recipient === userId || !active(family,recipient))) fail(400,'Choose current family members other than yourself.');
    return {audience:body.audience,recipients};
  }
  function snapshot(source, family, userId) {
    const name = userId => source.users.find(user => user.id === userId)?.name || 'Former member';
    return {
      id:family.id,name:family.name,ownerId:family.ownerId,createdAt:family.createdAt,
      people:family.people,links:family.links,
      history:(family.history || []).map(entry=>({...entry,authorName:name(entry.authorId)})),
      members:family.members.map(member => ({userId:member.userId,name:name(member.userId),personId:member.personId,role:member.userId === family.ownerId ? 'owner' : 'member',joinedAt:member.joinedAt,profile:member.profile && canRead(member.profile,userId) ? member.profile : null})),
      posts:family.posts.filter(post => canRead(post,userId)).map(post => ({...post,authorName:name(post.authorId),comments:post.comments.map(comment => ({...comment,authorName:name(comment.authorId)}))})),
      events:family.events.filter(event => eventReadable(event,userId)).map(event => ({...event,audience:event.audience ?? 'family',recipients:event.recipients || [],authorName:name(event.authorId),responses:event.responses.filter(response => active(family,response.userId) && eventReadable(event,response.userId))})),
      invites:family.ownerId === userId ? source.invites.filter(invite => invite.familyId === family.id).map(({hash,...invite}) => ({...invite,requesterName:invite.requestedBy ? name(invite.requestedBy) : null,status:invite.status === 'pending' && invite.expiresAt < Date.now() ? 'expired' : invite.status})) : []
    };
  }
  async function bodyOf(request) {
    if (!String(request.headers['content-type'] || '').startsWith('application/json')) fail(415,'Send JSON content.');
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 262144) fail(413,'This request is too large.');
      chunks.push(chunk);
    }
    try { const body = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error(); return body; }
    catch { fail(400,'The request contains invalid JSON.'); }
  }
  const respond = (response, status, value, headers = {}) => {
    response.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});
    response.end(JSON.stringify(value));
  };
  const circleApi = async function(request,response) {
    try {
      const pathname = new URL(request.url,origin).pathname;
      if (!pathname.startsWith('/api/')) return false;
      const method = request.method;
      const mutation = method !== 'GET';
      if (!['GET','POST','PATCH','DELETE'].includes(method)) fail(405,'Method not supported.');
      if (request.headers.host !== new URL(origin).host) fail(403,'Use the configured app address.');
      if (mutation && request.headers.origin !== origin) fail(403,'This action must come from the app.');
      throttle('requests:' + request.socket.remoteAddress, 400, 60000);
      const body = mutation ? await bodyOf(request) : {};
      if (pathname === '/api/session' && method === 'GET') {
        const session = sessionFor(request);
        const user = session && database.users.find(entry => entry.id === session.userId);
        respond(response,200,{user:user ? publicUser(user) : null,csrf:user ? session.csrf : null}); return true;
      }
      if (['/api/register','/api/login'].includes(pathname) && method === 'POST') {
        throttle('auth:' + request.socket.remoteAddress, 20, 15 * 60000);
        const email = emailAddress(body.email);
        if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 128) fail(400,'Use a password with 12–128 characters.');
        const result = await transact(async next => {
          let user = next.users.find(entry => entry.email === email);
          if (pathname === '/api/register') {
            if (user) fail(409,'This email cannot be registered. Try signing in.');
            const salt = token();
            const hash = (await passwordKey(body.password,salt)).toString('hex');
            user = {id:identifier(),name:clean(body.name,'display name',100),email,salt,hash,createdAt:isoNow()};
            next.users.push(user);
          } else {
            const hash = await passwordKey(body.password,user?.salt || 'infinitree-nonexistent-account');
            if (!user || !timingSafeEqual(hash,Buffer.from(user.hash,'hex'))) fail(401,'Email or password is incorrect.');
          }
          const raw = token(), csrf = token();
          const previous = sessionFor(request,next);
          next.sessions = next.sessions.filter(session => session.expiresAt > Date.now() && session.hash !== previous?.hash);
          const own = next.sessions.filter(session => session.userId === user.id);
          if (own.length >= 5) next.sessions = next.sessions.filter(session => session !== own[0]);
          next.sessions.push({hash:digest(raw),userId:user.id,csrf,expiresAt:Date.now()+604800000});
          return {raw,user:publicUser(user),csrf};
        });
        respond(response,200,{user:result.user,csrf:result.csrf},{'Set-Cookie':cookie(result.raw)}); return true;
      }
      const auth = authenticated(request);
      if (mutation && request.headers['x-csrf-token'] !== auth.session.csrf) fail(403,'Refresh the page before making this change.');
      if (pathname === '/api/relationship-network' && method === 'GET') { respond(response,200,relationshipNetwork(database,auth.user.id)); return true; }
      if (await handleTreeSharing({pathname,method,body,auth,database,transact:operation => transact(next => { authenticated(request,next); return operation(next); }),respond,response,origin,clean,emailAddress,fail,token,digest,identifier,throttle})) return true;
      if (pathname === '/api/logout' && method === 'POST') {
        await transact(next => { next.sessions = next.sessions.filter(session => session.hash !== auth.session.hash); });
        respond(response,200,{ok:true},{'Set-Cookie':cookie('',0)}); return true;
      }
      if (pathname === '/api/families' && method === 'GET') {
        respond(response,200,{families:database.families.filter(family => active(family,auth.user.id)).map(family => ({id:family.id,name:family.name,memberCount:family.members.length,peopleCount:family.people.length,owner:family.ownerId === auth.user.id})),requests:database.invites.filter(invite => invite.requestedBy === auth.user.id).map(invite => ({id:invite.id,familyName:database.families.find(family => family.id === invite.familyId)?.name,status:invite.status}))}); return true;
      }
      if (pathname === '/api/families' && method === 'POST') {
        const result = await transact(next => {
          authenticated(request,next);
          if (body.consent !== true) fail(400,'Confirm that you have permission to share these names and relationships.');
          if (!Array.isArray(body.people) || !body.people.length || body.people.length > 300 || !Array.isArray(body.links) || body.links.length > 900) fail(400,'Share 1–300 names and up to 900 connections at a time.');
          const names = new Set();
          const people = body.people.map(person => {
            if (!person || typeof person !== 'object') fail(400,'A person record is invalid.');
            const personId = clean(person.id,'person identifier',150);
            if (names.has(personId)) fail(400,'Each person needs a unique identifier.');
            names.add(personId);
            return {id:personId,name:clean(person.name,'person name',150)};
          });
          const linkKeys = new Set();
          const indegree = new Map(people.map(person => [person.id,0]));
          const children = new Map(people.map(person => [person.id,[]]));
          const links = body.links.map(link => {
            if (!link || typeof link !== 'object') fail(400,'A connection is invalid.');
            if (!names.has(link.from) || !names.has(link.to) || link.from === link.to || !['parent','partner','custom'].includes(link.type)) fail(400,'A connection is invalid.');
            const label = clean(link.label || '', 'connection label',100,link.type !== 'custom');
            const endpoints = link.type === 'partner' ? [link.from,link.to].sort() : [link.from,link.to];
            const key = JSON.stringify([link.type,...endpoints,link.type === 'custom' ? label.toLowerCase() : '']);
            if (linkKeys.has(key)) fail(400,'Duplicate family connection.');
            linkKeys.add(key);
            if (link.type === 'parent') {
              indegree.set(link.to,indegree.get(link.to)+1); children.get(link.from).push(link.to);
              if (link.kind && !['birth','adoptive','step'].includes(link.kind)) fail(400,'Invalid parent relationship.');
            }
            if (link.union !== undefined && (link.type !== 'partner' || !['partner','married'].includes(link.union))) fail(400,'Invalid partnership record.');
            return {id:identifier(),from:link.from,to:link.to,type:link.type,label,...(link.type === 'parent' && link.kind ? {kind:link.kind} : {}),...(link.type === 'partner' && link.union ? {union:link.union} : {})};
          });
          const ready = people.filter(person => !indegree.get(person.id)).map(person => person.id);
          for (let index = 0; index < ready.length; index++) children.get(ready[index]).forEach(child => { indegree.set(child,indegree.get(child)-1); if (!indegree.get(child)) ready.push(child); });
          if (ready.length !== people.length) fail(400,'A family connection makes someone their own ancestor.');
          if (body.personId && !names.has(body.personId)) fail(400,'Choose your own person card or leave it unlinked.');
          const family = {id:identifier(),name:clean(body.name,'family name',100),ownerId:auth.user.id,createdAt:isoNow(),people,links,members:[{userId:auth.user.id,personId:body.personId || null,joinedAt:isoNow(),profile:null}],posts:[],events:[]};
          next.families.push(family);
          return {id:family.id};
        });
        respond(response,201,result); return true;
      }
      if (['/api/invites/preview','/api/invites/accept'].includes(pathname) && method === 'POST') {
        throttle('invite:' + auth.user.id,40,60000);
        const raw = clean(body.token,'invitation',100);
        const inspect = source => {
          authenticated(request,source);
          const invite = source.invites.find(invite => invite.hash === digest(raw) && invite.email === auth.user.email);
          if (!invite || invite.status !== 'pending' || invite.expiresAt < Date.now()) fail(404,'This invitation is unavailable, expired, or intended for another email.');
          const family = source.families.find(family => family.id === invite.familyId);
          if (active(family,auth.user.id) || family.members.some(member => member.personId === invite.personId)) fail(409,'This account or person already belongs to this circle.');
          return {invite,family};
        };
        if (pathname.endsWith('/preview')) {
          const {invite,family} = inspect(database);
          respond(response,200,{familyName:family.name,personName:family.people.find(person => person.id === invite.personId).name,expiresAt:invite.expiresAt});
        } else {
          await transact(next => {
            const {invite} = inspect(next);
            if (body.confirm !== true) fail(400,'Confirm this is your person card.');
            invite.status = 'requested'; invite.requestedBy = auth.user.id; invite.requestedAt = isoNow();
          });
          respond(response,200,{ok:true,status:'requested'});
        }
        return true;
      }
      const match = pathname.match(/^\/api\/families\/([^/]+)(?:\/(.*))?$/);
      if (!match) fail(404,'Not found.');
      const familyId = match[1], route = match[2] || '';
      if (method === 'GET' && !route) {
        const family = familyFor(database,familyId,auth.user.id);
        respond(response,200,snapshot(database,family,auth.user.id)); return true;
      }
      const result = await transact(next => {
        authenticated(request,next);
        const userId = auth.user.id;
        const family = familyFor(next,familyId,userId);
        const historyRoute = route.match(/^history(?:\/([^/]+))?$/);
        if (historyRoute && ['POST','PATCH','DELETE'].includes(method)) {
          const entryId = historyRoute[1];
          const previous = (family.history || []).find(entry=>entry.id===entryId);
          if (method !== 'POST' && !previous) fail(404,'Family story not found.');
          if (method === 'POST' && entryId) fail(400,'Use the family history collection to add a story.');
          if (previous && previous.authorId !== userId && !(method === 'DELETE' && family.ownerId === userId)) fail(403,'Only the writer can edit this story. The family owner can remove it.');
          if (previous && body.revision !== previous.revision) fail(409,'This story changed. Refresh and review it before saving or deleting.');
          if (method === 'DELETE') {
            family.history=family.history.filter(entry=>entry.id!==entryId);
            return {ok:true};
          }
          if (body.consent !== true) fail(400,'Confirm permission to share this story with all circle members.');
          const entry = {id:previous?.id || identifier(),authorId:previous?.authorId || userId,createdAt:previous?.createdAt || isoNow(),updatedAt:isoNow(),revision:(previous?.revision || 0)+1};
          for (const key of ['title','text','year','period','place','source','certainty','recordedBy']) entry[key]=body[key];
          try { FamilyHistory.validateEntries([entry]); } catch (error) { fail(400,error.message); }
          family.history ||= [];
          if (previous) family.history[family.history.indexOf(previous)] = entry;
          else {
            if (family.history.length >= 300) fail(400,'This family has reached 300 history notes.');
            family.history.push(entry);
          }
          return {id:entry.id,revision:entry.revision};
        }
        const treeLink = route.match(/^tree-links\/([^/]+)$/);
        if (method === 'PATCH' && treeLink) {
          ownerOnly(family,userId);
          if (body.consent !== true) fail(400,'Confirm permission to update these shared relationship details.');
          const link = family.links.find(item=>item.id===treeLink[1]);
          if (!link) fail(404,'Connection not found.');
          if (body.union !== undefined && (link.type !== 'partner' || !['partner','married'].includes(body.union))) fail(400,'Choose a valid partnership record.');
          link.description=clean(body.description ?? '', 'relationship description',2000,true);
          if (body.union !== undefined) link.union=body.union;
          return {ok:true};
        }
        if (method === 'DELETE' && treeLink) {
          ownerOnly(family,userId);
          if (!family.links.some(link => link.id === treeLink[1])) fail(404,'Connection not found.');
          family.links = family.links.filter(link => link.id !== treeLink[1]); return {ok:true};
        }
        if (method === 'POST' && route === 'tree-links') {
          ownerOnly(family,userId);
          if (body.consent !== true) fail(400,'Confirm this recorded relationship.');
          if (family.links.length >= 900) fail(400,'This shared tree has reached the preview connection limit.');
          if (!['parent','partner'].includes(body.type) || body.from === body.to || ![body.from,body.to].every(id => family.people.some(person => person.id === id))) fail(400,'Choose two different recorded people and a relationship type.');
          if (body.kind && !['birth','adoptive','step'].includes(body.kind)) fail(400,'Choose a valid parent relationship.');
          if (family.links.some(link => link.type === body.type && (link.from === body.from && link.to === body.to || body.type === 'partner' && link.from === body.to && link.to === body.from))) fail(409,'That relationship is already recorded.');
          if (body.type === 'parent') {
            const visited = new Set(), queue = [body.to];
            for (let index=0; index<queue.length; index++) {
              if (queue[index] === body.from) fail(400,'This connection would make someone their own ancestor.');
              if (visited.has(queue[index])) continue;
              visited.add(queue[index]); family.links.filter(link => link.type === 'parent' && link.from === queue[index]).forEach(link=>queue.push(link.to));
            }
          }
          const link = {id:identifier(),from:body.from,to:body.to,type:body.type,label:'',...(body.type === 'parent' && body.kind ? {kind:body.kind} : {})};
          if (body.union !== undefined && (body.type !== 'partner' || !['partner','married'].includes(body.union))) fail(400,'Choose a valid partnership record.');
          if (body.union !== undefined) link.union=body.union;
          link.description=clean(body.description ?? '', 'relationship description',2000,true);
          family.links.push(link); return {id:link.id};
        }
        if (method === 'POST' && route === 'tree-records') {
          ownerOnly(family,userId);
          if (body.consent !== true) fail(400,'Confirm permission to add this shared record.');
          if (family.people.length >= 300) fail(400,'This preview supports up to 300 people in one shared tree.');
          const person = {id:identifier(),name:clean(body.name,'person name',150)};
          if (body.relation) {
            if (family.links.length >= 900) fail(400,'This shared tree has reached the preview connection limit.');
            if (!['parent','child','partner'].includes(body.relation) || !family.people.some(item => item.id === body.personId)) fail(400,'Choose an existing person and a recorded relationship.');
            if (body.kind && !['birth','adoptive','step'].includes(body.kind)) fail(400,'Choose a valid parent relationship.');
            const type = body.relation === 'partner' ? 'partner' : 'parent';
            family.links.push({id:identifier(),from:body.relation === 'parent' ? person.id : body.personId,to:body.relation === 'parent' ? body.personId : person.id,type,label:'',...(type === 'parent' && body.kind ? {kind:body.kind} : {})});
          }
          family.people.push(person); return {id:person.id};
        }
        if (method === 'POST' && route === 'invites') {
          ownerOnly(family,userId);
          const email = emailAddress(body.email), personId = body.personId;
          if (!family.people.some(person => person.id === personId)) fail(400,'Choose a person from this shared family tree.');
          if ((family.treeShares || []).some(share => share.status === 'approved' && share.recipientPersonId && (share.recipientPersonId === personId && share.email !== email || share.email === email && share.recipientPersonId !== personId))) fail(409,'This invitation conflicts with an approved person identity. Correct the existing permission first.');
          if (family.members.some(member => member.personId === personId || next.users.find(user => user.id === member.userId)?.email === email)) fail(409,'This person or email is already a member.');
          if (next.invites.some(invite => invite.familyId === family.id && (invite.personId === personId || invite.email === email) && (invite.status === 'requested' || (invite.status === 'pending' && invite.expiresAt > Date.now())))) fail(409,'An invitation or join request is already active for this person or email. Revoke it before inviting again.');
          const raw = token();
          next.invites.push({id:identifier(),familyId,personId,email,hash:digest(raw),status:'pending',createdAt:isoNow(),expiresAt:Date.now()+7*86400000});
          return {url:origin + '/#invite=' + raw,expiresAt:Date.now()+7*86400000};
        }
        const inviteAction = route.match(/^invites\/([^/]+)\/(approve|revoke)$/);
        if (method === 'POST' && inviteAction) {
          ownerOnly(family,userId);
          const invite = next.invites.find(entry => entry.id === inviteAction[1] && entry.familyId === familyId);
          if (!invite || !['pending','requested'].includes(invite.status)) fail(409,'This invitation is no longer active.');
          if (inviteAction[2] === 'revoke') { invite.status = 'revoked'; return {ok:true}; }
          if (invite.status !== 'requested' || !invite.requestedBy) fail(409,'The relative must accept before you approve.');
          if ((family.treeShares || []).some(share => share.status === 'approved' && share.recipientPersonId && (share.recipientPersonId === invite.personId && share.recipientId !== invite.requestedBy || share.recipientId === invite.requestedBy && share.recipientPersonId !== invite.personId))) fail(409,'This membership conflicts with an approved person identity. Correct the existing permission first.');
          if (active(family,invite.requestedBy) || family.members.some(member => member.personId === invite.personId)) fail(409,'The account or card is already linked.');
          family.members.push({userId:invite.requestedBy,personId:invite.personId,joinedAt:isoNow(),profile:null});
          invite.status = 'approved'; return {ok:true};
        }
        const memberAction = route.match(/^members\/([^/]+)$/);
        if (method === 'DELETE' && memberAction) {
          const target = memberAction[1];
          if (target === family.ownerId) fail(400,'The family owner cannot leave or be removed.');
          if (target !== userId) ownerOnly(family,userId);
          if (!active(family,target)) fail(404,'Membership not found.');
          family.members = family.members.filter(member => member.userId !== target);
          next.invites.filter(invite => invite.familyId === familyId && invite.requestedBy === target && invite.status === 'approved').forEach(invite => { invite.status = 'removed'; });
          return {ok:true};
        }
        if (method === 'PATCH' && route === 'profile') {
          const member = active(family,userId);
          member.profile = {authorId:userId,...audience(body,family,userId),about:clean(body.about || '', 'about text',2000,true),place:clean(body.place || '', 'place',150,true),contact:clean(body.contact || '', 'contact details',200,true)};
          return {ok:true};
        }
        if (method === 'POST' && route === 'posts') {
          family.posts.push({id:identifier(),authorId:userId,text:clean(body.text,'update',4000),...audience(body,family,userId),createdAt:isoNow(),likes:[],comments:[]}); return {ok:true};
        }
        const postAction = route.match(/^posts\/([^/]+)(?:\/(like|comments))?$/);
        if (postAction) {
          const post = family.posts.find(post => post.id === postAction[1]);
          if (!post || !canRead(post,userId)) fail(404,'Update not found.');
          if (method === 'DELETE' && !postAction[2]) {
            if (post.authorId !== userId && family.ownerId !== userId) fail(403,'Only the author or family owner can remove this update.');
            family.posts = family.posts.filter(item => item.id !== post.id); return {ok:true};
          }
          if (method === 'POST' && postAction[2] === 'like') {
            post.likes = post.likes.includes(userId) ? post.likes.filter(memberId => memberId !== userId) : [...post.likes,userId]; return {ok:true};
          }
          if (method === 'POST' && postAction[2] === 'comments') {
            post.comments.push({id:identifier(),authorId:userId,text:clean(body.text,'reply',1000),createdAt:isoNow()}); return {ok:true};
          }
        }
        const editEvent = route.match(/^events\/([^/]+)$/);
        if (method === 'POST' && route === 'events' || method === 'PATCH' && editEvent) {
          const existing = editEvent ? family.events.find(event => event.id === editEvent[1]) : null;
          if (editEvent && (!existing || !eventReadable(existing,userId))) fail(404,'Gathering not found.');
          if (existing && existing.authorId !== userId) fail(403,'Only the event organizer can change this gathering.');
          let details;
          try { details = EventData.normalize(body); } catch (error) { fail(400,error.message); }
          const scope = audience({...body,audience:body.audience ?? existing?.audience ?? 'family'},family,userId);
          if (existing) Object.assign(existing,details,scope,{updatedAt:isoNow()});
          else family.events.push({id:identifier(),authorId:userId,...details,...scope,responses:[],createdAt:isoNow(),updatedAt:isoNow()});
          return {ok:true};
        }
        const eventAction = route.match(/^events\/([^/]+)\/rsvp$/);
        if (method === 'POST' && eventAction) {
          const event = family.events.find(event => event.id === eventAction[1]);
          if (!event || !eventReadable(event,userId)) fail(404,'Gathering not found.');
          if (event.status === 'cancelled') fail(409,'This gathering has been cancelled.');
          if (!['Going','Maybe','Not going'].includes(body.response)) fail(400,'Choose a response.');
          event.responses = event.responses.filter(response => response.userId !== userId);
          event.responses.push({userId,response:body.response}); return {ok:true};
        }
        fail(404,'Not found.');
      });
      respond(response,200,result); return true;
    } catch (error) {
      if (!error.status) console.error('Circle API:',error.message);
      respond(response,error.status || 500,{error:error.status ? error.message : 'The change could not be saved. Please try again.'});
      return true;
    }
  };
  circleApi.close = async () => { await queue; await storage.close(); };
  return circleApi;
}
