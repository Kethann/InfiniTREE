(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const initials = name => name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>[...part][0]).join('').toLocaleUpperCase();
  const groups = [['all','Everyone'],['older','Parents & elders'],['partners','Partners'],['peers','Siblings & cousins'],['younger','Children & descendants'],['multiple','Multiple relationships'],['extended','Other relatives'],['unknown','Relationship not known']];
  const classify = records => {
    if (!records.length) return 'unknown';
    const role=records.slice().sort((first,second)=>Number(first.uncertain)-Number(second.uncertain) || first.path.length-second.path.length || Number(first.category==='affinity')-Number(second.category==='affinity'))[0].role;
    if (['parent','grandparent','ancestor','parents-sibling'].includes(role)) return 'older';
    if (['child','grandchild','descendant','nibling'].includes(role)) return 'younger';
    if (role==='partner') return 'partners';
    if (['sibling','cousin'].includes(role)) return 'peers';
    return 'extended';
  };
  function mount(root,source,initialFocus,options={}) {
    const previous=root.relationshipReader?.viewState;
    root.relationshipReader?.dispose();
    let graph=source,focus=initialFocus,filter='all',query='',limit=60;
    if (previous && previous.focus===initialFocus && previous.scopeFamilyId===options.scopeFamilyId) {
      filter=previous.filter;query=previous.query;limit=previous.limit;
    }
    let relations,shown=[];
    const person = id=>graph.people.find(entry=>entry.id===id);
    const matchesGroup = (entry,key) => key==='all' || (key==='multiple' ? new Set((relations.get(entry.id) || []).map(record=>record.label)).size>1 : classify(relations.get(entry.id) || [])===key);
    const families = entry=>(entry?.treeIds || [entry?.treeId]).map(id=>graph.trees.find(tree=>tree.id===id)?.name).filter(Boolean).join(' · ');
    const button=(action,label,value='',style='secondary')=>'<button type="button" class="'+style+'" data-reader-action="'+action+'" data-value="'+escape(value)+'">'+escape(label)+'</button>';
    const stepName=(link,from)=>link.type==='custom' ? 'Other link: '+(link.label || 'not classified') : window.RelationshipLanguage.connection(link,graph,from)+' of';
    const personDetails=entry=>{
      const fields=[['Family',families(entry)],['Current location',entry.currentLocation],['Place',entry.place],['Born',entry.birthYear],['Died',entry.deathYear],['Also known as',entry.nativeName]].filter(([,value])=>value);
      return '<section class="reader-detail-section"><h4>About '+escape(entry.name)+'</h4>'+(fields.length ? '<dl class="reader-person-info">'+fields.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+escape(value)+'</dd></div>').join('')+'</dl>' : '<p class="hint">No personal details added yet.</p>')+(entry.story ? '<h5>Story & memories</h5><p class="reader-story">'+escape(entry.story)+'</p>' : '')+'</section>';
    };
    function route(record) {
      return '<ol class="reader-route" aria-label="Recorded relationship route">'+record.path.slice(0,-1).map((id,index)=>{
        const link=graph.links.find(entry=>entry.id===record.links[index]);
        return '<li><span>'+escape(person(id)?.name || 'Unknown person')+'</span> <small>'+escape(link ? stepName(link,id) : 'Connection not recorded')+'</small> <span>'+escape(person(record.path[index+1])?.name || 'Unknown person')+'</span></li>';
      }).join('')+'</ol>';
    }
    function explanation(record,relative) {
      if (record.uncertain) return 'Some information in this route is unconfirmed.';
      if (record.role==='cousin' && record.cousinDegree===1 && !record.removed) return person(focus).name+' and '+relative.name+' have parents, '+person(record.path[1]).name+' and '+person(record.path.at(-2)).name+', who share a recorded parent.';
      if (record.role==='cousin' && record.removed) return '“Removed” means a generation difference: '+record.removed+' '+(record.removed===1 ? 'generation' : 'generations')+' between their levels of descent from the shared ancestor.';
      if (record.role==='sibling') return 'They share at least one recorded parent. Full or half-sibling status is not assumed.';
      if (record.category==='affinity') return 'This relationship passes through a recorded partnership, not an additional parent–child link.';
      return '';
    }
    function card(entry) {
      const records=(relations.get(entry.id) || []).slice().sort((first,second)=>Number(first.category==='affinity')-Number(second.category==='affinity') || Number(first.uncertain)-Number(second.uncertain) || first.path.length-second.path.length);
      const roles=new Map();
      records.forEach(record=>{const key=record.label+'|'+Boolean(record.uncertain);if(!roles.has(key)) roles.set(key,[]);roles.get(key).push(record);});
      const ancestors=[...new Set(records.filter(record=>record.category==='lineage').map(record=>record.commonAncestorId).filter(Boolean))].map(id=>person(id)?.name).filter(Boolean);
      const branches=new Set(records.filter(record=>record.role==='cousin' && record.cousinDegree===1 && !record.removed).map(record=>JSON.stringify([record.path[1],record.path.at(-2)]))).size;
      const direct=graph.links.filter(link=>[link.from,link.to].includes(focus) && [link.from,link.to].includes(entry.id));
      const usedLinks=new Set(records.flatMap(record=>record.links));
      const notes=graph.links.filter(link=>usedLinks.has(link.id)).flatMap(link=>(link.sources || [{description:link.description}]).filter(item=>item.description).map(item=>'<p><strong>'+escape(item.treeId ? graph.trees.find(tree=>tree.id===item.treeId)?.name || 'Source tree' : 'Relationship note')+'</strong> · '+escape(item.description)+'</p>'));
      const photo = window.GardenData.validPhoto(entry.photo) ? entry.photo : '';
      const portrait = '<span class="reader-avatar person-avatar" aria-hidden="true">'+escape(entry.unknown ? '?' : initials(entry.name))+(photo ? '<img class="person-photo" src="'+photo+'" alt="" decoding="async">' : '')+'</span>';
      const photoSlot = options.onPhoto ? '<button type="button" class="reader-photo-button" data-reader-action="photo" data-value="'+escape(entry.id)+'" aria-label="'+(photo ? 'Change photo for ' : 'Add photo for ')+escape(entry.name)+'" title="'+(photo ? 'Change photo' : 'Add photo')+'">'+portrait+'<span class="photo-slot-plus" aria-hidden="true">+</span></button>' : portrait;
      const identity = '<button type="button" class="reader-name" data-reader-action="focus" data-value="'+escape(entry.id)+'" aria-label="View relationships for '+escape(entry.name)+'"><span class="reader-person-name">'+escape(entry.name)+'</span><svg class="reader-person-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m7 4 6 6-6 6"/></svg></button>';
      return '<article class="reader-person" data-reader-person="'+escape(entry.id)+'"><header class="reader-identity">'+photoSlot+'<h3>'+identity+'</h3></header>'+
        (records.length ? '<div class="reader-roles" aria-label="Relationship to '+escape(person(focus).name)+'">'+[...roles.values()].map(list=>{
          const kinds=[...new Set(list.flatMap(record=>record.parentKinds || []))].filter(kind=>['adoptive','step','unknown'].includes(kind));
          const qualifier=kinds.length ? ' ('+kinds.map(kind=>kind==='unknown' ? 'parent type unknown' : kind+' connection').join(', ')+')' : '';
          return '<span class="reader-role '+(list[0].uncertain ? 'uncertain' : list[0].category==='affinity' || list[0].category==='partnership' ? 'affinity' : '')+'">'+escape(list[0].label+qualifier)+(list[0].uncertain ? ' · unconfirmed' : '')+'</span>';
        }).join('<span class="reader-relation-separator"> / </span>')+'</div>' : '<p class="reader-unconfirmed">Relationship not known</p>')+
        '<details class="reader-evidence"><summary>Details<span class="visually-hidden"> for '+escape(entry.name)+'</span></summary><section class="reader-detail-section"><h4>How they’re connected</h4><p class="reader-detail-context">'+escape(entry.name)+' &amp; '+escape(person(focus).name)+'</p>'+
        (ancestors.length ? '<p class="reader-common">Shared '+(ancestors.length===1 ? 'ancestor' : 'ancestors')+': <strong>'+escape(ancestors.join(' · '))+'</strong></p>' : '')+
        (branches>1 ? '<p class="reader-common">'+branches+' recorded parental branches connect these cousins.</p>' : '')+
        [...roles.values()].map(list=>{
          const summary=explanation(list[0],entry);
          return '<section class="reader-explanation"><h5>'+escape(list[0].label)+(list[0].uncertain ? ' · unconfirmed' : '')+'</h5>'+(summary ? '<p class="reader-common">'+escape(summary)+'</p>' : '')+list.map((record,index)=>(list.length>1 ? '<p class="reader-route-label">Connection '+(index+1)+'</p>' : '')+route(record)).join('')+'</section>';
        }).join('')+
        (!records.length ? '<p class="reader-common">No family relationship established from the recorded links.</p>'+direct.map(link=>'<p class="reader-common">Other recorded link: '+escape(link.label || link.type)+'. This does not establish kinship.</p>').join('') : '')+'</section>'+personDetails(entry)+(notes.length ? '<section class="reader-detail-section"><h4>Relationship notes</h4>'+[...new Set(notes)].join('')+'</section>' : '')+
        (options.onProfile ? '<div class="reader-person-actions">'+button('profile','Profile / edit',entry.id,'text-button')+(options.onEditTerms && window.RelationshipLanguage.current==='te-Latn' ? button('terms','Edit relationship words',entry.id,'text-button') : '')+'</div>' : '')+'</details></article>';
    }
    function renderCards() {
      const opened=new Set([...root.querySelectorAll('.reader-evidence[open]')].map(details=>details.closest('[data-reader-person]').dataset.readerPerson));
      const matches=shown.filter(entry=>matchesGroup(entry,filter));
      const visible=matches.slice(0,limit);
      root.querySelector('.reader-result-count').textContent=matches.length+' '+(matches.length===1 ? 'person' : 'people');
      root.querySelector('.reader-groups').innerHTML=groups.slice(1).map(([key,label])=>{
        const members=visible.filter(entry=>classify(relations.get(entry.id) || [])===key);
        return members.length ? '<section class="reader-group"><h3>'+label+' <span>'+members.length+'</span></h3><div class="reader-cards">'+members.map(card).join('')+'</div></section>' : '';
      }).join('')+(!matches.length ? '<p class="reader-empty">No people in this group yet. Only recorded relationships are shown.</p>' : '')+(matches.length>limit ? button('more','Show more people ('+(matches.length-limit)+' remaining)') : '');
      root.querySelectorAll('[data-reader-action="filter"]').forEach(item=>item.setAttribute('aria-pressed',String(item.dataset.value===filter)));
      restoreDetails(opened);
    }
    function restoreDetails(opened) {
      root.querySelectorAll('[data-reader-person]').forEach(card=>{if(opened.has(card.dataset.readerPerson)) card.querySelector('.reader-evidence').open=true;});
    }
    function search() {
      if (options.searchable===false) return;
      const results=root.querySelector('.reader-search-results');
      const matches=graph.people.filter(entry=>(entry.name+' '+families(entry)).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
      results.hidden=!query;
      results.innerHTML=query ? '<p class="hint">Choose someone to read their relationships'+(matches.length>20 ? ' · first 20 matches, refine your search' : '')+'.</p>'+matches.slice(0,20).map(entry=>button('focus',entry.name+' · '+families(entry),entry.id)).join('')+(matches.length ? '' : '<p>No matching people in the records you can access.</p>') : '';
      root.querySelector('.reader-search').setAttribute('aria-expanded',String(Boolean(query)));
    }
    function render() {
      if (!person(focus)) focus=graph.people.find(entry=>!options.scopeFamilyId || (entry.treeIds || [entry.treeId]).includes(options.scopeFamilyId))?.id;
      const samePerson=root.dataset.readerFocus===focus;
      const opened=new Set(samePerson ? [...root.querySelectorAll('.reader-evidence[open]')].map(details=>details.closest('[data-reader-person]').dataset.readerPerson) : []);
      const filtersOpen=samePerson && Boolean(root.querySelector('.reader-filter-options')?.open);
      root.dataset.readerFocus=focus || '';
      root.classList.add('relationship-reader');
      if (!focus) {root.innerHTML='<p class="reader-empty">Add a person to begin reading this family’s relationships.</p>';return;}
      relations=window.RelationshipLanguage.translate(window.GardenData.kinship(graph,focus),graph);
      const home=options.scopeFamilyId || person(focus).treeId;
      shown=graph.people.filter(entry=>entry.id!==focus && (relations.has(entry.id) || (entry.treeIds || [entry.treeId]).includes(home) || options.includeAll));
      shown.sort((first,second)=>Number(!relations.has(first.id))-Number(!relations.has(second.id)) || Number((relations.get(first.id) || []).every(record=>record.uncertain))-Number((relations.get(second.id) || []).every(record=>record.uncertain)) || first.name.localeCompare(second.name) || first.id.localeCompare(second.id));
      root.innerHTML='<div class="reader-language-tools">'+window.RelationshipLanguage.controls()+(options.onWords ? button('words','Relationship words','','text-button') : '')+'</div><div class="reader-heading"><div><p class="reader-context">Relatives of</p><h2 tabindex="-1">'+escape(person(focus).name)+'</h2><p>'+escape(families(person(focus)))+'</p>'+(options.onProfile ? '<div class="reader-focus-actions">'+button('profile','View profile',focus,'text-button')+'</div>' : '')+'</div></div>'+(options.searchable===false ? '' : '<label class="reader-search-label">Find a person<input type="search" class="reader-search" aria-label="Find a person to view their relatives" aria-expanded="false" placeholder="Search a name or family…" value="'+escape(query)+'" autocomplete="off"></label><div class="reader-search-results" hidden></div>')+'<div class="reader-toolbar"><details class="reader-filter-options"><summary>Filter relatives</summary><div class="reader-filters" role="group" aria-label="Relationship groups">'+groups.filter(([key])=>key==='all' || shown.some(entry=>matchesGroup(entry,key))).map(([key,label])=>button('filter',label,key)).join('')+'</div></details><p class="reader-result-count" role="status"></p></div><div class="reader-groups"></div>'+(relations.limits?.truncated ? '<p class="local-note">Some routes exceed the search limit. These results are not exhaustive; choose a closer relative to explore further.</p>' : '')+'<details class="reader-method"><summary>About these relationships</summary><p>Select a name to see relationships from that person’s point of view. Based on recorded parent and partner links. Adoption, step relationships and uncertain information stay labelled. Names alone do not prove a relationship.</p></details>';
      renderCards();search();restoreDetails(opened);
      root.querySelector('.reader-filter-options').open=filtersOpen;
    }
    root.onclick=event=>{
      const card=event.target.closest('[data-reader-person]');
      const target=event.target.closest('[data-reader-action]') || (card && !event.target.closest('button,a,input,select,textarea,details,[contenteditable]') ? card.querySelector('[data-reader-action="focus"]') : null);
      if (!target || !root.contains(target)) return;
      const action=target.dataset.readerAction,value=target.dataset.value;
      if (action==='focus' && person(value)) {
        focus=value;filter='all';query='';limit=60;render();options.onFocus?.(value);
        const heading=root.querySelector('.reader-heading h2');heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'nearest'});
      }
      if (action==='filter') {filter=value;limit=60;renderCards();}
      if (action==='more') {
        const next=shown.filter(entry=>matchesGroup(entry,filter))[limit];
        limit+=60;renderCards();
        const heading=[...root.querySelectorAll('[data-reader-person]')].find(card=>card.dataset.readerPerson===next?.id)?.querySelector('h3');
        if (heading) {heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'});}
      }
      if (action==='profile') options.onProfile?.(value);
      if (action==='photo') options.onPhoto?.(value);
      if (action==='terms') options.onEditTerms?.(value);
      if (action==='words') options.onWords?.();
    };
    root.oninput=event=>{if(event.target.matches('.reader-search')){query=event.target.value.trim();search();}};
    root.onkeydown=event=>{if(event.key==='Escape' && event.target.matches('.reader-search')){event.preventDefault();event.stopPropagation();query='';event.target.value='';search();}};
    const languageChanged=()=>render();
    window.addEventListener('relationship-language-change',languageChanged);
    const controller={get viewState(){return {focus,filter,query,limit,scopeFamilyId:options.scopeFamilyId};},dispose(){window.removeEventListener('relationship-language-change',languageChanged);},update(next){graph=next;render();}};
    root.relationshipReader=controller;
    render();
    return controller;
  }
  window.RelationshipReader={mount};
})();
