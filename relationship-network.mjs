import { sharedPersonIds } from './tree-sharing.mjs';

export function relationshipNetwork(database,userId) {
  const trees = [], records = [], connections = [], identities = new Map();
  const key = (familyId,personId) => JSON.stringify([familyId,personId]);
  for (const family of database.families) {
    const member = family.members.some(item => item.userId === userId);
    const shares = (family.treeShares || []).filter(share => share.status === 'approved' && share.recipientId === userId);
    if (!member && !shares.length) continue;
    const visible = new Set(member ? family.people.map(person => person.id) : shares.flatMap(share => sharedPersonIds(family,share)));
    trees.push({id:family.id,name:family.name});
    family.people.filter(person => visible.has(person.id)).forEach(person => records.push({id:key(family.id,person.id),name:person.name,treeId:family.id,birthYear:''}));
    family.links.filter(link => visible.has(link.from) && visible.has(link.to)).forEach(link => connections.push({id:key(family.id,link.id),from:key(family.id,link.from),to:key(family.id,link.to),type:link.type,label:link.label || '',...(link.kind ? {kind:link.kind} : {}),...(link.union ? {union:link.union} : {}),treeId:family.id,sources:[{treeId:family.id,linkId:key(family.id,link.id),...(member && link.description ? {description:link.description} : {})}]}));
    const claims = member ? family.members : family.members.filter(item => item.userId === family.ownerId);
    const approvedClaims = [...claims,...shares.filter(share => share.recipientPersonId).map(share => ({userId:share.recipientId,personId:share.recipientPersonId}))];
    for (const claim of approvedClaims) {
      if (!visible.has(claim.personId)) continue;
      if (!identities.has(claim.userId)) identities.set(claim.userId,new Set());
      identities.get(claim.userId).add(key(family.id,claim.personId));
    }
  }
  const aliases = new Map(records.map(person => [person.id,person.id]));
  let conflicts = 0;
  const valid = mapping => {
    const children = new Map([...new Set(mapping.values())].map(id => [id,[]]));
    const incoming = new Map([...children.keys()].map(id => [id,0]));
    for (const link of connections) {
      const from = mapping.get(link.from), to = mapping.get(link.to);
      if (from === to && ['parent','partner'].includes(link.type)) return false;
      if (link.type === 'parent') { children.get(from).push(to); incoming.set(to,incoming.get(to)+1); }
    }
    const queue = [...incoming].filter(([,count]) => !count).map(([id]) => id);
    for (let index=0; index<queue.length; index++) for (const child of children.get(queue[index])) { incoming.set(child,incoming.get(child)-1); if (!incoming.get(child)) queue.push(child); }
    return queue.length === children.size;
  };
  for (const ids of identities.values()) {
    const list = [...ids].sort();
    for (const other of list.slice(1)) {
      const candidate = new Map(aliases), first = candidate.get(list[0]), second = candidate.get(other);
      candidate.forEach((value,id) => { if (value === second) candidate.set(id,first); });
      if (valid(candidate)) candidate.forEach((value,id) => aliases.set(id,value)); else conflicts++;
    }
  }
  const merged = new Map();
  records.forEach(person => {
    const id = aliases.get(person.id);
    if (!merged.has(id)) merged.set(id,{...person,id,treeIds:[],recordNames:[]});
    const entry = merged.get(id);
    if (!entry.treeIds.includes(person.treeId)) entry.treeIds.push(person.treeId);
    entry.recordNames.push({treeId:person.treeId,name:person.name});
  });
  const seen = new Map();
  const links = connections.flatMap(link => {
    const from = aliases.get(link.from), to = aliases.get(link.to);
    const endpoints = link.type === 'partner' ? [from,to].sort() : [from,to];
    const signature = JSON.stringify([link.type,...endpoints,link.kind,link.label,link.union || 'partner']);
    if (from === to) return [];
    if (seen.has(signature)) { seen.get(signature).sources.push(...link.sources); return []; }
    const mergedLink={...link,from,to};
    seen.set(signature,mergedLink); return [mergedLink];
  });
  return {trees,people:[...merged.values()],links,warnings:conflicts ? ['Conflicting identity links were kept separate. Review the recorded parents and person cards.'] : [],selfId:aliases.get([...(identities.get(userId) || [])].sort()[0]) || null};
}
