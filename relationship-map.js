(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g,character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const button = (action,label,value = '') => '<button type="button" class="secondary" data-map-action="'+action+'" data-value="'+escape(value)+'">'+escape(label)+'</button>';
  function mount(root,source,initialFocus) {
    root.relationshipResize?.disconnect();
    root.relationshipLanguageDispose?.();
    let graph = source, focus = initialFocus || source.selfId || source.people[0]?.id, target = null, mode = 'people', zoom = 1, pathLimit = 12;
    let fitMode=true, mapBounds={x:0,y:0,width:1,height:1};
    const minimumZoom=()=>{
      const viewport=root.querySelector('.map-viewport');
      return viewport ? window.RelationshipDiagram.minimumScale(mapBounds,{width:viewport.clientWidth,height:viewport.clientHeight}) : 1;
    };
    function applyViewport(center=false) {
      const viewport=root.querySelector('.map-viewport'),world=root.querySelector('.map-world');
      if (!viewport || !viewport.clientWidth || !viewport.clientHeight) return;
      const maximumHeight=parseFloat(getComputedStyle(viewport).getPropertyValue('--map-max-height')) || 420;
      const heightAtFit=Math.min(1,Math.max(1,viewport.clientWidth-40)/mapBounds.width)*mapBounds.height+40;
      viewport.style.height=Math.max(180,Math.min(maximumHeight,heightAtFit))+'px';
      const minimum=minimumZoom();
      zoom=fitMode ? minimum : Math.max(minimum,Math.min(2,zoom));
      const width=mapBounds.width*zoom,height=mapBounds.height*zoom;
      const left=Math.max(0,(viewport.clientWidth-width)/2),top=Math.max(0,(viewport.clientHeight-height)/2);
      Object.assign(root.querySelector('.map-size').style,{width:Math.max(viewport.clientWidth,width)+'px',height:Math.max(viewport.clientHeight,height)+'px'});
      Object.assign(world.style,{left:left+'px',top:top+'px',transform:'scale('+zoom+') translate('+(-mapBounds.x)+'px,'+(-mapBounds.y)+'px)'});
      if (center) {
        const card=root.querySelector('.map-focus');
        if (card) {viewport.scrollLeft=left+(card.offsetLeft+78-mapBounds.x)*zoom-viewport.clientWidth/2;viewport.scrollTop=top+(card.offsetTop+56-mapBounds.y)*zoom-viewport.clientHeight/2;}
      }
      root.querySelector('[data-map-action="zoom-out"]').disabled=zoom<=minimum+.00001;
      root.querySelector('[data-map-action="zoom-in"]').disabled=zoom>=2;
      root.querySelector('.map-zoom-level').textContent=Math.round(zoom*100)+'%';
    }
    function zoomMap(next,point) {
      const viewport=root.querySelector('.map-viewport'),world=root.querySelector('.map-world');
      if (!viewport) return;
      point ||= {x:viewport.clientWidth/2,y:viewport.clientHeight/2};
      const anchor={x:mapBounds.x+(viewport.scrollLeft+point.x-parseFloat(world.style.left || 0))/zoom,y:mapBounds.y+(viewport.scrollTop+point.y-parseFloat(world.style.top || 0))/zoom};
      zoom=Math.max(minimumZoom(),Math.min(2,next));fitMode=zoom<=minimumZoom()+.00001;
      applyViewport();
      viewport.scrollLeft=parseFloat(world.style.left)+(anchor.x-mapBounds.x)*zoom-point.x;
      viewport.scrollTop=parseFloat(world.style.top)+(anchor.y-mapBounds.y)*zoom-point.y;
    }
    const person = id => graph.people.find(entry => entry.id === id);
    const familyNames = entry => (entry.treeIds || [entry.treeId]).map(id => graph.trees.find(tree => tree.id === id)?.name).filter(Boolean).join(' · ');
    const connectionName = link => link.type==='partner' ? link.union==='married' ? 'Recorded marriage' : 'Partnership' : link.type==='parent' ? (link.kind && link.kind!=='birth' ? link.kind+' ' : '')+'Parent → child' : link.label || 'Other recorded link';
    const parentalBranches = records => new Set(records.filter(record=>record.role==='cousin' && record.cousinDegree===1 && !record.removed).map(record=>JSON.stringify([record.path[1],record.path.at(-2)]))).size;
    const notes = link => !link ? '' : (link.sources || [{description:link.description}]).filter(source=>source.description).map(source=>'<p class="map-connection-note"><strong>'+escape(source.treeId ? graph.trees.find(tree=>tree.id===source.treeId)?.name || 'Source tree' : 'Relationship note')+'</strong> '+escape(source.description)+'</p>').join('');
    function analyse() {
      const relations = window.RelationshipLanguage.translate(window.GardenData.kinship(graph,focus),graph);
      const adjacent = new Map(graph.people.map(entry => [entry.id,[]]));
      graph.links.forEach(link => { adjacent.get(link.from)?.push({id:link.to,link}); adjacent.get(link.to)?.push({id:link.from,link}); });
      const distances = new Map([[focus,0]]), paths = new Map([[focus,{path:[focus],links:[]}]]), queue = [focus];
      for (let index=0; index<queue.length; index++) {
        const current = queue[index];
        for (const neighbor of adjacent.get(current) || []) {
          if (distances.has(neighbor.id)) continue;
          distances.set(neighbor.id,distances.get(current)+1);
          paths.set(neighbor.id,{path:[...paths.get(current).path,neighbor.id],links:[...paths.get(current).links,neighbor.link.id]});
          queue.push(neighbor.id);
        }
      }
      return {relations,distances,paths,queue};
    }
    function render(center = true) {
      const previousViewport = root.querySelector('.map-viewport');
      const previousScroll = previousViewport ? {scrollLeft:previousViewport.scrollLeft,scrollTop:previousViewport.scrollTop} : null;
      if (!person(focus)) focus = graph.selfId || graph.people[0]?.id;
      root.classList.add('relationship-map');
      if (!focus) { root.innerHTML = '<p class="hint">No shared people to show yet.</p>'; return; }
      const {relations,distances,paths,queue} = analyse();
      const visible = queue.slice(0,80), ids = new Set(visible);
      const local = {...graph,people:graph.people.filter(entry => ids.has(entry.id)).map(entry => ({...entry,birthYear:entry.birthYear || '',treeId:'formation'})),links:graph.links.filter(link => ids.has(link.from) && ids.has(link.to))};
      const layout = window.GardenData.compactLayout(local,'formation');
      const rows = new Map();
      layout.positions.forEach((point,id)=>{ if (!rows.has(point.y)) rows.set(point.y,[]); rows.get(point.y).push(id); });
      rows.forEach(members=>{
        const groups = new Map(members.map(id=>[id,id]));
        local.links.filter(link=>link.type==='partner' && groups.has(link.from) && groups.has(link.to)).forEach(link=>{
          const old=groups.get(link.to), next=groups.get(link.from); groups.forEach((group,id)=>{if(group===old)groups.set(id,next);});
        });
        const units = new Map();
        members.sort((first,second)=>layout.positions.get(first).x-layout.positions.get(second).x).forEach(id=>{const group=groups.get(id);if(!units.has(group))units.set(group,[]);units.get(group).push(id);});
        const ordered=[];
        [...units.values()].sort((first,second)=>Math.min(...first.map(id=>distances.get(id)))-Math.min(...second.map(id=>distances.get(id)))).forEach((unit,index)=>{if(index%2)ordered.unshift(unit);else ordered.push(unit);});
        const left=Math.min(...members.map(id=>layout.positions.get(id).x));
        ordered.flat().forEach((id,index)=>{layout.positions.get(id).x=left+index*184;});
      });
      window.RelationshipDiagram.space(layout);
      let width = Math.max(360,layout.width+140), height = layout.height+72;
      const relationLabel = id => id === focus ? '' : [...new Set((relations.get(id) || []).map(record => record.label+(record.uncertain && !record.label.startsWith('Possible') ? ' · unconfirmed' : '')))].join(' / ') || 'Recorded connection';
      const wire = (link,index) => {
        const from = layout.positions.get(link.from), to = layout.positions.get(link.to);
        if (!from || !to) return '';
        const startX = from.x+78+24, endX = to.x+78+24, startY = from.y+112+24, endY = to.y+24;
        let path;
        if (from.y === to.y && Math.abs(from.x-to.x) <= 304) path='M'+(from.x+24+(from.x<to.x?156:0))+' '+(from.y+80)+' H'+(to.x+24+(from.x<to.x?0:156));
        else if (from.y === to.y) path='M'+startX+' '+(from.y+24)+' V'+(from.y+12)+' H'+endX+' V'+(to.y+24);
        else if (link.type === 'parent' && to.y-from.y === 196) path='M'+startX+' '+startY+' V'+(startY+20)+' H'+endX+' V'+endY;
        else path='M'+startX+' '+startY+' V'+(startY+14)+' H'+(layout.width+50+index%6*10)+' V'+(endY-12)+' H'+endX+' V'+endY;
        return '<path data-link="'+escape(link.id)+'" class="map-wire '+escape(link.type)+'" d="'+path+'"><title>'+escape(person(link.from).name+' → '+person(link.to).name)+'</title></path>';
      };
      const node = entry => {
        const point = layout.positions.get(entry.id), records = relations.get(entry.id) || [];
        const roles = new Set(records.map(record=>record.label)).size;
        const branches = parentalBranches(records);
        return '<button type="button" class="map-person circle-person'+(entry.id === focus ? ' map-focus' : '')+(roles>1 || branches>1 ? ' map-multiple-roles' : '')+'" data-map-action="focus" data-value="'+escape(entry.id)+'" aria-pressed="'+(entry.id===focus)+'" aria-label="View relationships for '+escape(entry.name)+'" title="'+escape([entry.name,relationLabel(entry.id),familyNames(person(entry.id))].filter(Boolean).join(' · '))+'" style="left:'+(point.x+24)+'px;top:'+(point.y+24)+'px"><strong>'+escape(entry.name)+'</strong>'+(entry.id===focus ? '' : '<small>'+escape(relationLabel(entry.id))+'</small>')+'</button>';
      };
      const treeEdges = [];
      for (let first=0; first<graph.trees.length; first++) for (let second=first+1; second<graph.trees.length; second++) {
        const left = graph.trees[first], right = graph.trees[second];
        const belongs = (id,treeId) => (person(id)?.treeIds || [person(id)?.treeId]).includes(treeId);
        const shared = graph.people.filter(entry => belongs(entry.id,left.id) && belongs(entry.id,right.id)).length;
        const links = graph.links.filter(link => belongs(link.from,left.id) && belongs(link.to,right.id) || belongs(link.to,left.id) && belongs(link.from,right.id));
        if (shared || links.length) treeEdges.push('<section class="map-family-connection"><strong>'+escape(left.name)+' ↔ '+escape(right.name)+'</strong><span>'+shared+' confirmed shared people · '+links.length+' visible connections</span>'+links.slice(0,6).map(link=>button('bridge',person(link.from).name+' ↔ '+person(link.to).name+' · '+connectionName(link),JSON.stringify([link.from,link.to]))).join('')+(links.length>6 ? '<span>And '+(links.length-6)+' more connections in the people map.</span>' : '')+'</section>');
      }
      const treeCards = graph.trees.map(tree => {
        const members = graph.people.filter(entry => (entry.treeIds || [entry.treeId]).includes(tree.id));
        return '<button type="button" class="map-family" data-map-action="family" data-value="'+escape(tree.id)+'"><img src="assets/family-tree.svg" alt=""><strong>'+escape(tree.name)+'</strong><span>'+members.length+' visible people</span></button>';
      }).join('');
      const selectedRecords = relations.get(target) || (paths.has(target) ? [{...paths.get(target),label:'Recorded path — relationship not classified',uncertain:true}] : []);
      const proof = target && person(target) ? '<section class="map-proof" tabindex="-1"><h3>'+escape(person(target).name)+' · '+selectedRecords.length+' recorded '+(selectedRecords.length === 1 ? 'path' : 'paths')+'</h3><p>'+escape(person(focus).name)+' → '+escape(person(target).name)+'</p><div class="map-role-badges">'+[...new Set(selectedRecords.map(record=>record.label))].map(label=>'<span>'+escape(label)+'</span>').join('')+'</div>'+selectedRecords.slice(0,pathLimit).map((record,index) => '<article class="map-proof-path '+escape(record.category || 'recorded')+'"><h4>Path '+(index+1)+' · '+escape(record.label)+'</h4>'+(record.commonAncestorId ? '<p class="map-common-ancestor">Shared ancestor: <strong>'+escape(person(record.commonAncestorId)?.name)+'</strong> · '+escape(familyNames(person(record.commonAncestorId)))+'<br>'+record.generationsFromFocus+' generation(s) from '+escape(person(focus).name)+'; '+record.generationsFromRelative+' from '+escape(person(target).name)+'.</p>' : '')+(record.parentKinds?.length ? '<p class="hint">Parent links: '+escape(record.parentKinds.map(kind=>kind==='unspecified' ? 'type not specified' : kind).join(', '))+'.</p>' : '')+(record.uncertain ? '<p class="hint">Not a confirmed kinship conclusion; check the recorded steps.</p>' : '')+'<ol>'+record.path.map((id,step) => {
        const link = graph.links.find(item => item.id === record.links[step-1]);
        const relation = !link ? '' : link.type === 'parent' ? (link.to === id ? 'child' : 'parent')+(link.kind && link.kind !== 'birth' ? ' ('+link.kind+')' : '') : link.type === 'partner' ? link.union==='married' ? 'spouse · recorded marriage' : 'partner · marriage not specified' : 'recorded link: '+link.label;
        return '<li><strong>'+escape(person(id)?.name)+'</strong><span class="map-path-family">'+escape(familyNames(person(id)))+'</span>'+(relation ? ' <small>— '+escape(relation)+'</small>' : '')+notes(link)+'</li>';
      }).join('')+'</ol></article>').join('')+(selectedRecords.length>pathLimit ? button('more-paths','Show more paths') : '')+button('focus','Make this person the focus',target)+'</section>' : '';
      root.innerHTML = window.RelationshipLanguage.controls()+'<div class="map-heading"><div><h3>Connections around '+escape(person(focus).name)+'</h3><p class="hint">Tap a person to see everyone from their point of view. Line labels describe the directly linked people.</p></div><div class="event-actions">'+button('people','People')+button('families','Families')+'</div></div><label class="map-search-label">Find someone<input type="search" class="map-search" placeholder="Search visible people" aria-label="Search people in relationship map"></label><div class="map-search-results"></div>'+(graph.warnings || []).map(warning=>'<p class="local-note">'+escape(warning)+'</p>').join('')+
        (mode === 'families' ? '<div class="map-families">'+treeCards+'</div><div>'+treeEdges.join('')+(treeEdges.length ? '' : '<p class="hint">No confirmed cross-tree connection in the records you can see. Matching names alone do not connect trees.</p>')+'</div>' : '<div class="map-legend"><span>Teal: parent / child</span><span>Purple: partner</span><span>Amber: other recorded link</span></div><div class="map-viewport" tabindex="0" aria-label="Relationship diagram. Scroll to explore."><div class="map-size" style="width:'+width*zoom+'px;height:'+height*zoom+'px"><div class="map-world" style="width:'+width+'px;height:'+height+'px;transform:scale('+zoom+')"><svg width="'+width+'" height="'+height+'" aria-hidden="true">'+local.links.map(wire).join('')+'</svg>'+local.people.map(node).join('')+'</div></div></div><div class="map-actions">'+button('zoom-out','Zoom out')+'<output class="map-zoom-level" aria-label="Zoom level">'+Math.round(zoom*100)+'%</output>'+button('zoom-in','Zoom in')+button('fit','Fit everyone')+button('center','Center person')+'</div><p class="hint">'+visible.length+' of '+queue.length+' connected people shown'+(queue.length>80 ? ' · search or select another person to explore further' : '')+'. '+(graph.people.length-queue.length)+' people have no recorded path to this focus.</p><div class="map-relative-list">'+visible.filter(id => id!==focus).map(id => '<div><strong>'+escape(person(id).name)+'</strong><span>'+escape(relationLabel(id))+'</span>'+button('paths','Details',id)+'</div>').join('')+'</div>'+proof);
      if (mode==='people') {
        const svg=root.querySelector('.map-world svg');
        const items=[...svg.querySelectorAll('path[data-link]')].map(line=>({line,links:[local.links.find(link=>link.id===line.dataset.link)]}));
        const bounds=window.RelationshipDiagram.annotate(svg,items,[...layout.positions.values()].map(point=>({...point,x:point.x+24,y:point.y+24})),graph);
        mapBounds={x:bounds.left-12,y:bounds.top-12,width:bounds.right-bounds.left+24,height:bounds.bottom-bounds.top+24};
        width=bounds.right+12;height=bounds.bottom+12;
        Object.assign(root.querySelector('.map-world').style,{width:width+'px',height:height+'px'});
        Object.assign(root.querySelector('.map-size').style,{width:width*zoom+'px',height:height*zoom+'px'});
      }
      root.querySelectorAll('[data-map-action="'+mode+'"]').forEach(item => item.setAttribute('aria-pressed','true'));
      if (target && parentalBranches(selectedRecords)>1) root.querySelector('.map-role-badges')?.insertAdjacentHTML('afterend','<p class="map-branch-summary">'+parentalBranches(selectedRecords)+' recorded parental branches connect these first cousins. Each shared-ancestor path is shown separately below.</p>');
      root.insertAdjacentHTML('beforeend','<details class="map-rules"><summary>How these relationships are calculated</summary><p>Based only on recorded parent and partner links. A person may have more than one relationship. Two grandparent paths alone do not mean double cousins. Cousin degree uses the shared ancestor; “removed” means a generation difference. Adoption, step links and unspecified parent types stay visible. Notes and family names do not establish kinship. Marriage is shown only when explicitly recorded.</p><p>Explores up to 10 links per path, 32 paths per person and 16,000 search steps. Paths may include a partnership at either end; other complex routes remain unclassified.</p></details>'+(relations.limits?.truncated ? '<p class="local-note" role="status">Some paths exceed the exploration limit. These results are not a complete list; select a closer focus to explore further.</p>' : ''));
      applyViewport(center);
      if (!center && previousScroll && root.querySelector('.map-viewport')) Object.assign(root.querySelector('.map-viewport'),previousScroll);
      if (target) root.querySelector('.map-proof')?.focus({preventScroll:true});
    }
    root.onclick = event => {
      const item = event.target.closest('[data-map-action]');
      if (!item || !root.contains(item)) return;
      const action = item.dataset.mapAction, value = item.dataset.value;
      const oldCard = action==='focus' ? [...root.querySelectorAll('.map-person')].find(card=>card.dataset.value===value) : null;
      const oldViewport = root.querySelector('.map-viewport');
      const cardBounds = oldCard?.getBoundingClientRect(), viewportBounds = oldViewport?.getBoundingClientRect();
      const anchor = cardBounds && viewportBounds ? {x:cardBounds.x+cardBounds.width/2-viewportBounds.x,y:cardBounds.y+cardBounds.height/2-viewportBounds.y} : null;
      if (action==='focus' && value===focus) return;
      if (anchor) fitMode=false;
      if (action === 'focus') { focus = value; target = null; mode = 'people'; }
      if (action === 'family') { focus = graph.people.find(entry => (entry.treeIds || [entry.treeId]).includes(value))?.id; target = null; mode = 'people'; }
      if (action === 'paths') { target = value; pathLimit=12; }
      if (action === 'bridge') { [focus,target]=JSON.parse(value); mode='people'; pathLimit=12; }
      if (action === 'more-paths') pathLimit+=12;
      if (['families','people'].includes(action)) { mode = action; target = null; }
      if (action === 'zoom-in' || action === 'zoom-out') {zoomMap(zoom*(action==='zoom-in' ? 1.2 : 1/1.2));return;}
      if (action === 'fit') {fitMode=true;applyViewport();return;}
      if (action === 'center') {fitMode=false;zoom=Math.max(1,minimumZoom());applyViewport(true);return;}
      render(action !== 'paths' && !anchor);
      if (anchor) {
        const viewport=root.querySelector('.map-viewport'),card=root.querySelector('.map-focus');
        const bounds=card.getBoundingClientRect(),area=viewport.getBoundingClientRect();
        viewport.scrollLeft+=bounds.x+bounds.width/2-area.x-anchor.x;
        viewport.scrollTop+=bounds.y+bounds.height/2-area.y-anchor.y;
      }
      if (action==='focus') [...root.querySelectorAll('[data-map-action="focus"]')].find(button=>button.dataset.value===focus)?.focus({preventScroll:true});
      if (['paths','bridge','more-paths'].includes(action)) root.querySelector('.map-proof')?.scrollIntoView({block:'nearest'});
    };
    root.oninput = event => {
      if (!event.target.matches('.map-search')) return;
      const query = event.target.value.trim().toLocaleLowerCase();
      const results = graph.people.filter(entry => (entry.name+' '+familyNames(entry)).toLocaleLowerCase().includes(query)).slice(0,20);
      root.querySelector('.map-search-results').innerHTML = query ? results.map(entry => button('focus',entry.name+' · '+familyNames(entry),entry.id)).join('') || '<p>No visible people match.</p>' : '';
    };
    root.onwheel=event=>{
      const viewport=event.target.closest('.map-viewport');
      if (!viewport || !event.deltaY) return;
      event.preventDefault();
      const rect=viewport.getBoundingClientRect(),delta=event.deltaY*(event.deltaMode===1 ? 16 : event.deltaMode===2 ? viewport.clientHeight : 1);
      zoomMap(zoom*Math.exp(-Math.max(-200,Math.min(200,delta))*.003),{x:event.clientX-rect.left,y:event.clientY-rect.top});
    };
    root.onkeydown=event=>{
      if (!event.target.matches('.map-viewport') || event.ctrlKey || event.metaKey || event.altKey || !['+','=','-','0'].includes(event.key)) return;
      event.preventDefault();
      if (event.key==='0') {fitMode=true;applyViewport();}
      else zoomMap(zoom*(event.key==='-' ? 1/1.2 : 1.2));
    };
    render();
    let previousWidth = root.clientWidth;
    const resize = new ResizeObserver(()=>{
      if (root.clientWidth === previousWidth) return;
      previousWidth = root.clientWidth;
      applyViewport(false);
    });
    resize.observe(root); root.relationshipResize=resize;
    const languageChanged = ()=>render(false);
    window.addEventListener('relationship-language-change',languageChanged);
    const disposeLanguage = ()=>window.removeEventListener('relationship-language-change',languageChanged);
    root.relationshipLanguageDispose=disposeLanguage;
    return {dispose() { resize.disconnect(); disposeLanguage();root.onwheel=null;root.onkeydown=null; },update(next) { graph=next; if (!person(target)) target=null; render(false); }};
  }
  window.RelationshipMap = {mount};
})();
