(() => {
  'use strict';
  const id = prefix => prefix + '-' + crypto.randomUUID();
  const copy = value => JSON.parse(JSON.stringify(value));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const text = (value, maximum = 1000) => typeof value === 'string' && value.length <= maximum;
  const validPhoto = value => typeof value === 'string' && value.length <= 65536 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value) && (value.length-23)%4 === 0;
  function sample() {
    const first = id('tree'), second = id('tree');
    return {
      version: 1,
      trees: [{ id: first, name: 'Reddy family', x: 40, y: 40 }, { id: second, name: 'Naidu family', x: 640, y: 40 }],
      people: [
        ['p1', first, 'Lakshmi Reddy', '1943', 'Nellore'],
        ['p2', first, 'Raman Reddy', '1938', 'Nellore'],
        ['p3', first, 'Suresh Reddy', '1968', 'Hyderabad'],
        ['p4', first, 'Meera Reddy', '1972', 'Hyderabad'],
        ['p5', first, 'Kethan Reddy', '1998', 'Hyderabad'],
        ['p6', second, 'Anitha Naidu', '1970', 'Vijayawada']
      ].map(([personId, treeId, name, birthYear, place]) => ({ id: personId, treeId, name, birthYear, place, living: true, story: '' })),
      links: [
        ['partner', 'p1', 'p2'], ['parent', 'p1', 'p3'], ['parent', 'p2', 'p3'],
        ['partner', 'p3', 'p4'], ['parent', 'p3', 'p5'], ['parent', 'p4', 'p5'],
        ['custom', 'p4', 'p6', 'childhood friend']
      ].map(([type, from, to, label = '']) => ({ id: id('link'), type, from, to, label })),
      community: { posts: [], gatherings: [], messages: [], drafts: [] },
      settings: { simple: false, calm: false }
    };
  }
  function validate(input) {
    assert(input && input.version === 1, 'This backup uses an unsupported format.');
    const garden = copy(input);
    if (garden.houses === undefined) garden.houses = [];
    if (garden.jointFamilies === undefined) garden.jointFamilies = [];
    for (const name of ['trees', 'people', 'links', 'houses', 'jointFamilies']) {
      assert(Array.isArray(garden[name]), 'The backup is missing ' + name + '.');
      const keys = new Set();
      for (const item of garden[name]) {
        assert(item && text(item.id, 150) && item.id.trim() && !keys.has(item.id), 'Duplicate or missing identifiers in ' + name + '.');
        keys.add(item.id);
      }
    }
    const trees = new Set(garden.trees.map(tree => tree.id));
    const people = new Set(garden.people.map(person => person.id));
    const attached = new Set();
    garden.jointFamilies.forEach(joint => {
      assert(text(joint.name,150) && joint.name.trim(), 'Give the joint family a name.');
      assert(Array.isArray(joint.treeIds) && joint.treeIds.length === 2 && joint.treeIds[0] !== joint.treeIds[1], 'Choose two different family trees.');
      joint.treeIds.forEach(treeId => {
        assert(trees.has(treeId), 'A joint family refers to a missing tree.');
        assert(!attached.has(treeId), 'A tree can belong to only one attached pair. Separate its current pair first.');
        attached.add(treeId);
      });
    });
    garden.trees.forEach(tree => {
      if (tree.history !== undefined) window.FamilyHistory.validateEntries(tree.history);
      assert(text(tree.name, 200) && tree.name.trim(), 'Every tree needs a name.');
      tree.x = Number.isFinite(tree.x) ? Math.max(0, tree.x) : 40;
      tree.y = Number.isFinite(tree.y) ? Math.max(0, tree.y) : 40;
    });
    garden.people.forEach(person => {
      assert(text(person.name, 200) && person.name.trim() && trees.has(person.treeId), 'A person has an invalid name or home tree.');
      for (const field of ['birthYear', 'deathYear', 'place', 'currentLocation', 'story', 'nickname', 'nativeName']) {
        if (person[field] === undefined) person[field] = '';
        assert(text(person[field], field === 'story' ? 10000 : 300), 'Invalid person details.');
      }
      person.living = typeof person.living === 'boolean' ? person.living : !person.deathYear;
      if (person.photo !== undefined && person.photo !== '') assert(validPhoto(person.photo), 'Choose a valid, compressed JPEG profile photo.');
      if (person.kinshipTerms !== undefined) assert(['neutral','feminine','masculine'].includes(person.kinshipTerms), 'Choose valid relationship terms.');
    });
    assert(garden.people.reduce((total,person)=>total+(person.photo?.length || 0),0) <= 1000000, 'Photo storage is full. Remove a photo before adding another.');
    garden.houses.forEach(house => {
      assert(trees.has(house.treeId), 'A house refers to a missing family.');
      assert(text(house.name, 150) && house.name.trim(), 'Every house needs a name.');
      for (const field of ['relationship', 'location']) {
        if (house[field] === undefined) house[field] = '';
        assert(text(house[field], 300), 'Invalid house details.');
      }
    });
    const linkKeys = new Set();
    const indegree = new Map(garden.people.map(person => [person.id, 0]));
    const descendants = new Map(garden.people.map(person => [person.id, []]));
    garden.links.forEach(link => {
      assert(['parent', 'partner', 'custom'].includes(link.type), 'Unsupported relationship type.');
      assert(people.has(link.from) && people.has(link.to), 'A relationship refers to a missing person.');
      assert(link.from !== link.to, 'A person cannot be linked to themselves.');
      link.label ||= '';
      assert(text(link.label, 100), 'A connection label is too long.');
      if (link.description !== undefined) assert(text(link.description,2000), 'A relationship description is too long.');
      if (link.kind !== undefined) assert(link.type === 'parent' && ['birth','adoptive','step'].includes(link.kind), 'Choose a valid parent relationship type.');
      if (link.union !== undefined) assert(link.type === 'partner' && ['partner','married'].includes(link.union), 'Choose a valid partnership type.');
      if (link.type === 'custom') assert(link.label.trim(), 'Give this custom connection a name.');
      const endpoints = link.type === 'partner' ? [link.from, link.to].sort() : [link.from, link.to];
      const key = JSON.stringify([link.type, ...endpoints, link.type === 'custom' ? link.label.trim().toLowerCase() : '']);
      assert(!linkKeys.has(key), 'That connection already exists.');
      linkKeys.add(key);
      if (link.type === 'parent') {
        indegree.set(link.to, indegree.get(link.to) + 1);
        descendants.get(link.from).push(link.to);
      }
    });
    const queue = [...indegree].filter(([, count]) => count === 0).map(([personId]) => personId);
    let visited = 0;
    while (visited < queue.length) {
      const parent = queue[visited++];
      descendants.get(parent).forEach(child => {
        indegree.set(child, indegree.get(child) - 1);
        if (indegree.get(child) === 0) queue.push(child);
      });
    }
    assert(visited === garden.people.length, 'This connection would make someone their own ancestor.');
    garden.community ||= {};
    for (const name of ['posts', 'gatherings', 'messages', 'drafts']) {
      garden.community[name] ||= [];
      assert(Array.isArray(garden.community[name]) && garden.community[name].every(item => item && typeof item === 'object'), 'Invalid community records.');
      const keys = new Set();
      garden.community[name].forEach(item => {
        assert(text(item.id,150) && item.id.trim() && !keys.has(item.id), 'Duplicate or missing identifiers in ' + name + '.');
        keys.add(item.id);
      });
    }
    garden.community.posts.forEach(post => {
      assert(text(post.text, 10000) && text(post.author || '', 200), 'Invalid update.');
      if (post.treeId === undefined) post.treeId = garden.trees.find(tree => tree.name === post.audience)?.id || null;
      assert(post.treeId === null || trees.has(post.treeId), 'An update refers to a missing family.');
    });
    garden.community.gatherings.forEach(event => {
      Object.assign(event, window.EventData.extras(event));
      assert(text(event.title, 300) && text(event.place || '', 300), 'Invalid gathering.');
      if (event.treeId === undefined) event.treeId = garden.trees.find(tree => event.title.includes(tree.name))?.id || null;
      assert(event.treeId === null || trees.has(event.treeId), 'A gathering refers to a missing family.');
      event.rsvp ||= '';
    });
    garden.community.drafts.forEach(draft => {
      assert(text(draft.text, 10000) && people.has(draft.personId), 'Invalid message draft.');
    });
    garden.settings = { simple: !!garden.settings?.simple, calm: !!garden.settings?.calm };
    return garden;
  }
  function layout(garden, familyId) {
    const members = garden.people.filter(person => person.treeId === familyId);
    const memberIds = new Set(members.map(person => person.id));
    const edges = garden.links.filter(link => link.type === 'parent' && memberIds.has(link.from) && memberIds.has(link.to));
    const groups = new Map(members.map(person => [person.id,person.id]));
    const partners = garden.links.filter(link => link.type === 'partner' && memberIds.has(link.from) && memberIds.has(link.to));
    partners.forEach(link => {
      const oldGroup = groups.get(link.to), newGroup = groups.get(link.from);
      groups.forEach((group,personId) => { if (group === oldGroup) groups.set(personId,newGroup); });
    });
    const arrangeRows = grouping => {
      const groupIds = [...new Set(grouping.values())];
      const remaining = new Map(groupIds.map(group => [group,0]));
      const levels = new Map(groupIds.map(group => [group,0]));
      const children = new Map(groupIds.map(group => [group,[]]));
      edges.forEach(link => {
        const from = grouping.get(link.from), to = grouping.get(link.to);
        remaining.set(to,remaining.get(to) + 1); children.get(from).push(to);
      });
      const queue = groupIds.filter(group => !remaining.get(group));
      for (let index = 0; index < queue.length; index++) {
        const parentId = queue[index];
        children.get(parentId).forEach(childId => {
          levels.set(childId,Math.max(levels.get(childId),levels.get(parentId) + 1));
          remaining.set(childId,remaining.get(childId) - 1);
          if (!remaining.get(childId)) queue.push(childId);
        });
      }
      return queue.length === groupIds.length ? new Map(members.map(person => [person.id,levels.get(grouping.get(person.id))])) : null;
    };
    const generationGroups = new Map(groups);
    const siblings = new Map();
    edges.forEach(link => {
      if (!siblings.has(link.from)) siblings.set(link.from, []);
      siblings.get(link.from).push(link.to);
    });
    siblings.forEach(children => children.slice(1).forEach(child => {
      const oldGroup = generationGroups.get(child), newGroup = generationGroups.get(children[0]);
      generationGroups.forEach((group,personId) => { if (group === oldGroup) generationGroups.set(personId,newGroup); });
    }));
    const rows = arrangeRows(generationGroups) || arrangeRows(groups) || arrangeRows(new Map(members.map(person => [person.id,person.id])));
    const tiers = new Map();
    members.forEach(person => {
      const row = rows.get(person.id);
      if (!tiers.has(row)) tiers.set(row, []);
      tiers.get(row).push(person);
    });
    const width = Math.max(240, ...[...tiers.values()].map(tier => tier.length * 240 - 50));
    const positions = new Map();
    [...tiers].sort(([first], [second]) => first - second).forEach(([row, entries]) => {
      const units = new Map();
      entries.forEach(person => {
        const group = groups.get(person.id);
        if (!units.has(group)) units.set(group, []);
        units.get(group).push(person);
      });
      const byAge = (first, second) => {
        const firstYear = Number(first.birthYear.match(/\d{3,4}/)?.[0]) || Infinity;
        const secondYear = Number(second.birthYear.match(/\d{3,4}/)?.[0]) || Infinity;
        return firstYear - secondYear || first.name.localeCompare(second.name);
      };
      const parentCenter = unit => {
        const ids = new Set(unit.map(person => person.id));
        const parents = edges.filter(link => ids.has(link.to)).map(link => positions.get(link.from)).filter(Boolean);
        return parents.length ? parents.reduce((sum, point) => sum + point.x + point.width / 2, 0) / parents.length : width / 2;
      };
      const clusters = [];
      [...units.values()].forEach(unit => {
        unit.sort(byAge);
        const ids = new Set(unit.map(person => person.id));
        const parents = new Set(edges.filter(link => ids.has(link.to)).map(link => link.from));
        const connected = clusters.filter(cluster => [...parents].some(parent => cluster.parents.has(parent)));
        const cluster = {units:[unit], parents};
        connected.forEach(previous => {
          cluster.units.push(...previous.units);
          previous.parents.forEach(parent => cluster.parents.add(parent));
          clusters.splice(clusters.indexOf(previous), 1);
        });
        clusters.push(cluster);
      });
      const ordered = clusters.map(cluster => cluster.units.sort((first,second) => byAge(first[0],second[0])).flat()).sort((first,second) => parentCenter(first) - parentCenter(second) || byAge(first[0],second[0])).flat();
      const offset = (width - (entries.length * 240 - 50)) / 2;
      ordered.forEach((person, index) => positions.set(person.id, { x: offset + index * 240, y: row * 280 + 34, width: 190, height: 168, generation: row + 1 }));
    });
    return { positions, width, height: Math.max(202, tiers.size * 280 - 78), generations: tiers.size };
  }
  function kinship(garden, focusId) {
    const persons = new Map(garden.people.map(person=>[person.id,person]));
    const result = new Map();
    const limits = {maxDepth:10,maxPaths:32,maxExpansions:16000,expanded:0,truncated:false};
    result.limits = limits;
    if (!persons.has(focusId)) return result;
    const adjacent = new Map(garden.people.map(person=>[person.id,[]]));
    garden.links.forEach(link=>{
      if (!persons.has(link.from) || !persons.has(link.to)) return;
      if (link.type==='parent') {
        adjacent.get(link.to).push({id:link.from,link,direction:'up'});
        adjacent.get(link.from).push({id:link.to,link,direction:'down'});
      }
      if (link.type==='partner') {
        adjacent.get(link.from).push({id:link.to,link,direction:'partner'});
        adjacent.get(link.to).push({id:link.from,link,direction:'partner'});
      }
    });
    const signatures = new Map();
    const add = (route,relationship,category='lineage')=>{
      const personId = route.path.at(-1);
      if (personId===focusId || new Set(route.path).size!==route.path.length) return;
      const uncertain = route.path.some(id=>persons.get(id).unknown);
      if (uncertain && relationship.role==='cousin') return;
      const label = uncertain && relationship.role==='sibling' ? 'Possible sibling' : relationship.label;
      const record = {...relationship,label,category,path:route.path,links:route.links.map(link=>link.id),uncertain,
        parentKinds:[...new Set(route.links.filter(link=>link.type==='parent').map(link=>link.kind || 'unspecified'))]};
      if (!result.has(personId)) { result.set(personId,[]); signatures.set(personId,new Set()); }
      const signature = JSON.stringify([record.role,record.links]);
      if (signatures.get(personId).has(signature)) return;
      if (result.get(personId).length>=limits.maxPaths) { limits.truncated=true; return; }
      signatures.get(personId).add(signature); result.get(personId).push(record);
    };
    const ordinal = degree=>['','First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth'][degree] || degree+'th';
    const lineage = (up,down,path)=>{
      if (!up && !down) return null;
      if (!down) return {role:up===1?'parent':up===2?'grandparent':'ancestor',label:up===1?'Parent':up===2?'Grandparent':'Great-'.repeat(up-2)+'grandparent'};
      if (!up) return {role:down===1?'child':down===2?'grandchild':'descendant',label:down===1?'Child':down===2?'Grandchild':'Great-'.repeat(down-2)+'grandchild'};
      const common = {commonAncestorId:path[up],generationsFromFocus:up,generationsFromRelative:down};
      if (up===1 && down===1) return {...common,role:'sibling',label:'Sibling'};
      if (down===1) return {...common,role:'parents-sibling',label:up===2?'Parent’s sibling':'Great-'.repeat(up-3)+'grandparent’s sibling'};
      if (up===1) return {...common,role:'nibling',label:down===2?'Sibling’s child':'Sibling’s '+'great-'.repeat(down-3)+'grandchild'};
      const degree = Math.min(up,down)-1, removed = Math.abs(up-down);
      return {...common,role:'cousin',cousinDegree:degree,removed,label:ordinal(degree)+' cousin'+(removed===1?' once removed':removed===2?' twice removed':removed?' '+removed+' times removed':'')};
    };
    const partners = adjacent.get(focusId).filter(edge=>edge.direction==='partner');
    partners.forEach(edge=>add({path:[focusId,edge.id],links:[edge.link]},{role:'partner',label:edge.link.union==='married'?'Spouse':'Partner'},'partnership'));
    const queue = [{path:[focusId],links:[],up:0,down:0,prefix:null,origin:0},...partners.map(edge=>({path:[focusId,edge.id],links:[edge.link],up:0,down:0,prefix:edge.link.union==='married'?'Spouse':'Partner',origin:1}))];
    for (let index=0; index<queue.length && limits.expanded<limits.maxExpansions; index++) {
      const route = queue[index], current = route.path.at(-1);
      limits.expanded++;
      const relationship = lineage(route.up,route.down,route.path.slice(route.origin));
      if (relationship) {
        if (route.prefix) add(route,{role:'affinity',label:route.prefix+'’s '+relationship.label.toLowerCase()},'affinity');
        else add(route,relationship);
      }
      for (const edge of adjacent.get(current)) {
        if (route.path.includes(edge.id) || edge.direction==='up' && route.down) continue;
        if (edge.direction==='partner' && !relationship) continue;
        if (route.links.length>=limits.maxDepth) { limits.truncated=true; continue; }
        const next = {...route,path:[...route.path,edge.id],links:[...route.links,edge.link]};
        if (edge.direction==='partner') {
          const prefix = route.prefix ? route.prefix+'’s ' : '';
          add(next,{role:'affinity',label:prefix+relationship.label+(edge.link.union==='married'?'’s spouse':'’s partner')},'affinity');
        } else {
          if (queue.length>=limits.maxExpansions) { limits.truncated=true; continue; }
          next[edge.direction]++;
          queue.push(next);
        }
      }
    }
    if (queue.length>limits.expanded) limits.truncated=true;
    return result;
  }
  function neighborhood(garden) {
    const owners = new Map(garden.people.map(person => [person.id, person.treeId]));
    const pairs = new Map();
    garden.links.forEach(link => {
      const from = owners.get(link.from), to = owners.get(link.to);
      if (from === to) return;
      const key = JSON.stringify([from, to].sort());
      if (!pairs.has(key)) pairs.set(key, { from, to, count: 0, people: new Map() });
      const pair = pairs.get(key);
      pair.count++;
      const personKey = JSON.stringify([link.from, link.to].sort());
      pair.people.set(personKey, Math.max(pair.people.get(personKey) || 0, link.type === 'custom' ? 1 : 3));
    });
    const edges = [...pairs.values()].map(pair => ({ from: pair.from, to: pair.to, count: pair.count, strength: [...pair.people.values()].reduce((sum, weight) => sum + weight, 0) }));
    const strength = (first, second) => edges.find(edge => edge.from === first && edge.to === second || edge.to === first && edge.from === second)?.strength || 0;
    const degree = treeId => edges.reduce((sum, edge) => sum + (edge.from === treeId || edge.to === treeId ? edge.strength : 0), 0);
    const remaining = garden.trees.map(tree => tree.id), order = [];
    while (remaining.length) {
      remaining.sort((first, second) => {
        const attraction = treeId => Math.max(0, ...order.map(placed => strength(treeId, placed)));
        return attraction(second) - attraction(first) || degree(second) - degree(first);
      });
      order.push(remaining.shift());
    }
    return { order, edges, strength };
  }
  function orchardLayout(garden, sizes, narrow = false) {
    const graph = neighborhood(garden), positions = new Map();
    const gap = strength => strength ? 24 + 72 / (1 + strength) : 140;
    const overlaps = (first, second) => first.x < second.x + second.width + 24 && first.x + first.width + 24 > second.x && first.y < second.y + second.height + 24 && first.y + first.height + 24 > second.y;
    graph.order.forEach((treeId, index) => {
      const size = sizes.get(treeId);
      if (!index) { positions.set(treeId, { x: 0, y: 0, ...size }); return; }
      if (narrow) {
        const previousId = graph.order[index - 1], previous = positions.get(previousId);
        positions.set(treeId, { x: 0, y: previous.y + previous.height + gap(graph.strength(treeId, previousId)), ...size });
        return;
      }
      const candidates = [];
      positions.forEach((placed, placedId) => {
        const spacing = gap(graph.strength(treeId, placedId));
        const centeredX = placed.x + (placed.width - size.width) / 2;
        const centeredY = placed.y + (placed.height - size.height) / 2;
        candidates.push({ x: placed.x + placed.width + spacing, y: centeredY }, { x: centeredX, y: placed.y + placed.height + spacing }, { x: placed.x - size.width - spacing, y: centeredY }, { x: centeredX, y: placed.y - size.height - spacing });
      });
      candidates.push({ x: Math.max(...[...positions.values()].map(point => point.x + point.width)) + 140, y: 0 });
      const score = point => {
        let weightedDistance = 0, totalWeight = 0;
        positions.forEach((placed, placedId) => {
          const weight = graph.strength(treeId, placedId);
          totalWeight += weight;
          weightedDistance += weight * Math.hypot(point.x + size.width / 2 - placed.x - placed.width / 2, point.y + size.height / 2 - placed.y - placed.height / 2);
        });
        return totalWeight ? weightedDistance / totalWeight : Math.hypot(point.x, point.y);
      };
      const available = candidates.map(point => ({ ...point, ...size })).filter(point => ![...positions.values()].some(placed => overlaps(point, placed)));
      available.sort((first, second) => score(first) - score(second));
      positions.set(treeId, available[0]);
    });
    const offsetX = Math.min(0, ...[...positions.values()].map(point => point.x));
    const offsetY = Math.min(0, ...[...positions.values()].map(point => point.y));
    positions.forEach(point => { point.x += 30 - offsetX; point.y += 20 - offsetY; });
    return { positions, edges: graph.edges };
  }
  function treeGrowth(garden, treeId) {
    const members = garden.people.filter(person => person.treeId === treeId);
    const ids = new Set(members.map(person => person.id));
    const branches = garden.links.filter(link => link.type === 'parent' && ids.has(link.from) && ids.has(link.to)).length;
    const structure = layout(garden, treeId);
    const generationCounts = Array.from({length:structure.generations},(_,index) => [...structure.positions.values()].filter(point => point.generation === index + 1).length);
    return { count: members.length, generations: structure.generations, branches, generationCounts, spread:Math.min(1.1,.8 + Math.sqrt(Math.max(1,...generationCounts)) * .09), trunk:Math.min(1.2,.8 + Math.log2(members.length + 1) * .08), scale: Math.min(1, .58 + Math.log2(members.length + 1) * .1) };
  }
  function orchardGroups(garden) {
    const used = new Set();
    return garden.trees.flatMap(tree => {
      if (used.has(tree.id)) return [];
      const joint = (garden.jointFamilies || []).find(item => item.treeIds.includes(tree.id));
      const treeIds = joint ? joint.treeIds.slice() : [tree.id];
      treeIds.forEach(treeId => used.add(treeId));
      return [{id:tree.id,treeIds,jointId:joint?.id || null,name:joint?.name || tree.name}];
    });
  }
  function groupedOrchardLayout(garden, sizes, narrow = false) {
    const groups = orchardGroups(garden);
    const owners = new Map(groups.flatMap(group => group.treeIds.map(treeId => [treeId,group.id])));
    return orchardLayout({...garden,trees:groups,people:garden.people.map(person => ({...person,treeId:owners.get(person.treeId)}))},sizes,narrow);
  }
  function timelineYear(value) {
    const match = String(value || '').trim().match(/^(?:(about|circa|c\.|~)\s*)?(\d{3,4})$/i);
    if (!match || Number(match[2]) < 1) return null;
    return {year:Number(match[2]),approximate:!!match[1]};
  }
  function compactLayout(garden, familyId) {
    const original = layout(garden,familyId);
    const positions = new Map([...original.positions].map(([personId,point]) => [personId,{...point,x:point.x * 184 / 240,y:(point.generation-1)*160+24,width:156,height:112}]));
    return {positions,width:Math.max(184,...[...positions.values()].map(point=>point.x+point.width)),height:Math.max(136,...[...positions.values()].map(point=>point.y+point.height)),generations:original.generations,rowStep:160};
  }
  function hillsideOrchardLayout(garden, sizes, grouping = 'decade', familyId = null) {
    const groups = orchardGroups(garden).filter(group=>!familyId || group.treeIds.includes(familyId));
    const allGroups = orchardGroups(garden);
    const owners = new Map(allGroups.flatMap(group=>group.treeIds.map(treeId=>[treeId,group.id])));
    const graph = neighborhood({...garden,trees:allGroups,people:garden.people.map(person=>({...person,treeId:owners.get(person.treeId)}))});
    groups.sort((first,second)=>graph.order.indexOf(first.id)-graph.order.indexOf(second.id));
    const generations = grouping === 'generation' && garden.people.length ? layout({...garden,people:garden.people.map(person=>({...person,treeId:'hillside'}))},'hillside').positions : null;
    const bands = new Map();
    groups.forEach(group=>{
      const members = garden.people.filter(person=>group.treeIds.includes(person.treeId));
      const years = members.map(person=>timelineYear(person.birthYear)).filter(Boolean);
      const value = grouping === 'generation' ? members.length ? Math.min(...members.map(person=>generations.get(person.id).generation)) : 'unknown' : years.length ? Math.floor(Math.min(...years.map(year=>year.year))/10)*10 : 'unknown';
      if (!bands.has(value)) bands.set(value,[]);
      bands.get(value).push({...group,approximate:years.some(year=>year.approximate)});
    });
    const ordered = [...bands.keys()].sort((first,second)=>first === 'unknown' ? 1 : second === 'unknown' ? -1 : first-second);
    const rows = [];
    ordered.forEach(value=>{
      let entries = [], used = 0;
      for (const group of bands.get(value)) {
        const size = sizes.get(group.id);
        if (entries.length && used+size.width > 1080) { rows.push({value,entries}); entries=[]; used=0; }
        entries.push(group); used+=size.width+40;
      }
      if (entries.length) rows.push({value,entries});
    });
    const width = Math.max(960,...rows.map(row=>row.entries.reduce((sum,group)=>sum+sizes.get(group.id).width+40,0)+120));
    const positions = new Map();
    let top = 60;
    const occupied = [];
    const terraces = rows.map(({value,entries},index)=>{
      const bandWidth = entries.reduce((sum,group)=>sum+sizes.get(group.id).width+40,0)-40;
      const height = Math.max(...entries.map(group=>sizes.get(group.id).height))+76;
      const bandLeft = index && bandWidth < width*.42 ? index%2 ? 70 : width-bandWidth-70 : (width-bandWidth)/2;
      for (const previous of occupied) {
        if (bandLeft < previous.x+previous.width+24 && bandLeft+bandWidth+24 > previous.x && top < previous.y+previous.height+24) top=previous.y+previous.height+24;
      }
      let left = bandLeft;
      entries.forEach(group=>{
        positions.set(group.id,{x:left,y:top+52,...sizes.get(group.id)});
        left += sizes.get(group.id).width+40;
      });
      const continued = rows.slice(0,index).filter(row=>row.value===value).length;
      const band = {id:String(value)+(continued ? '-'+continued : ''),value,x:Math.max(28,bandLeft-12),y:top,height,undated:value === 'unknown',label:(value === 'unknown' ? 'Roots to discover' : grouping === 'generation' ? 'Root generation '+value : value+'s · earliest recorded births')+(continued ? ' · continued' : ''),entries};
      occupied.push({x:bandLeft,y:top,width:bandWidth,height});
      top += 190;
      return band;
    });
    return {positions,bands:terraces,edges:graph.edges.filter(edge=>positions.has(edge.from) && positions.has(edge.to)),width,height:Math.max(360,...terraces.map(band=>band.y+band.height+80))};
  }
  function hillsideTimeline(garden, familyId = null, grouping = 'decade') {
    const shown = garden.people.filter(person => !familyId || person.treeId === familyId);
    const groups = new Map();
    const generationLayout = grouping === 'generation' && garden.people.length ? layout({...garden,people:garden.people.map(person => ({...person,treeId:'timeline'}))},'timeline') : null;
    shown.forEach(person => {
      const birth = timelineYear(person.birthYear);
      const key = grouping === 'generation' ? generationLayout.positions.get(person.id).generation : birth ? Math.floor(birth.year / 10) * 10 : 'unknown';
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push({personId:person.id,birth});
    });
    const keys = [...groups.keys()].sort((first,second) => first === 'unknown' ? 1 : second === 'unknown' ? -1 : first-second);
    const bands = keys.map((key,index) => ({id:String(key),value:key,label:key === 'unknown' ? 'Dates to discover' : grouping === 'generation' ? 'Generation ' + key : key + 's',undated:key === 'unknown',gap:grouping === 'decade' && key !== 'unknown' && index && keys[index-1] !== 'unknown' ? Math.max(0,key-keys[index-1]-10) : 0,entries:groups.get(key).slice().sort((first,second)=>(first.birth?.year ?? Infinity)-(second.birth?.year ?? Infinity) || String(first.personId).localeCompare(String(second.personId)))}));
    const visible = new Set(shown.map(person=>person.id));
    const conflicts = garden.links.filter(link=>link.type === 'parent' && visible.has(link.from) && visible.has(link.to)).filter(link=>{
      const parent = timelineYear(garden.people.find(person=>person.id === link.from).birthYear);
      const child = timelineYear(garden.people.find(person=>person.id === link.to).birthYear);
      return parent && child && child.year <= parent.year;
    }).map(link=>link.id);
    return {bands,conflicts,count:shown.length};
  }
  window.GardenData = { id, copy, sample, validate, validPhoto, layout, compactLayout, kinship, neighborhood, orchardLayout, treeGrowth, orchardGroups, groupedOrchardLayout, timelineYear, hillsideTimeline, hillsideOrchardLayout };
})();
