(() => {
  'use strict';
  const key = 'infinitree-relationship-language';
  const languages = [{id:'en',name:'English',short:'EN'},{id:'te-Latn',name:'Telugu · English letters',short:'TE'}];
  let current = 'en';
  try { const saved = localStorage.getItem(key); if (languages.some(language=>language.id===saved)) current=saved; } catch {}
  const terms = {
    parent:{feminine:'Amma',masculine:'Nanna'},
    child:{feminine:'Kuthuru',masculine:'Koduku'},
    sibling:{neutral:'Tobuttuvu'},
    grandchild:{feminine:'Manavaralu',masculine:'Manavadu'},
    cousin:{neutral:'Bandhuvu'},
    'parents-sibling':{neutral:'Bandhuvu'},
    nibling:{neutral:'Bandhuvu'}
  };
  const spouseName = person => person?.kinshipTerms==='feminine' ? 'Wife' : person?.kinshipTerms==='masculine' ? 'Husband' : 'Spouse';
  const spouseTerm = person => person?.kinshipTerms==='feminine' ? 'Bharya' : person?.kinshipTerms==='masculine' ? 'Bhartha' : null;
  function marriageLabel(record,graph,language) {
    if (record.uncertain) return null;
    const relative = graph.people.find(person=>person.id===record.path?.at(-1));
    if (record.role==='partner' && record.label==='Spouse') {
      const english = spouseName(relative), term = spouseTerm(relative);
      return language==='te-Latn' && term ? term+' ('+english+')' : english;
    }
    if (record.role!=='affinity' || record.path?.length!==3 || record.links?.length!==2) return null;
    const links = record.links.map(id=>(graph.links || []).find(link=>link.id===id));
    if (links.some(link=>!link) || links.some(link=>link.kind==='unknown') || record.path.some(id=>graph.people.find(person=>person.id===id)?.unknown)) return null;
    const [first,second] = links;
    let role;
    if (first.type==='partner' && first.union==='married' && second.type==='parent' && second.to===record.path[1] && second.from===record.path[2]) role='parent';
    if (first.type==='parent' && first.from===record.path[0] && first.to===record.path[1] && second.type==='partner' && second.union==='married') role='child';
    if (!role) return null;
    const gender = relative?.kinshipTerms;
    const english = role==='parent' ? gender==='feminine' ? 'Mother-in-law' : gender==='masculine' ? 'Father-in-law' : 'Parent-in-law' : gender==='feminine' ? 'Daughter-in-law' : gender==='masculine' ? 'Son-in-law' : 'Child-in-law';
    const term = role==='parent' ? gender==='feminine' ? 'Attayya' : gender==='masculine' ? 'Mamayya' : null : gender==='feminine' ? 'Kodalu' : gender==='masculine' ? 'Alludu' : null;
    return language==='te-Latn' && term ? term+' ('+english+')' : english;
  }
  function label(record,graph,language=current) {
    const marriage = marriageLabel(record,graph,language);
    if (marriage) return marriage;
    const relativePerson = graph.people.find(entry=>entry.id===record.path?.at(-1));
    const specific = {
      parent:{feminine:['Parent','Mother'],masculine:['Parent','Father']},
      child:{feminine:['Child','Daughter'],masculine:['Child','Son']},
      sibling:{feminine:['Sibling','Sister'],masculine:['Sibling','Brother']},
      grandparent:{feminine:['Grandparent','Grandmother'],masculine:['Grandparent','Grandfather']},
      grandchild:{feminine:['Grandchild','Granddaughter'],masculine:['Grandchild','Grandson']},
      'parents-sibling':{feminine:['Parent’s sibling','Aunt'],masculine:['Parent’s sibling','Uncle']},
      nibling:{feminine:['Sibling’s child','Niece'],masculine:['Sibling’s child','Nephew']}
    }[record.role]?.[relativePerson?.kinshipTerms];
    const english = !record.uncertain && specific ? record.label.replace(new RegExp('\\b'+specific[0]+'\\b'),specific[1]) : record.label;
    if (language!=='te-Latn' || !record.role || record.uncertain) return english;
    if (record.role==='parents-sibling' && record.generationsFromFocus && record.generationsFromFocus!==2) return record.label;
    const person = id=>graph.people.find(entry=>entry.id===id);
    const relative = person(record.path.at(-1)), focus = person(record.path[0]);
    const gender = relative?.kinshipTerms || 'neutral';
    const parent = person(record.path[1]);
    const ageOrder = (first,second)=>{
      if (!/^\d{4}$/.test(first?.birthYear || '') || !/^\d{4}$/.test(second?.birthYear || '') || Number(first.birthYear)<1 || Number(second.birthYear)<1) return 0;
      return Math.sign(Number(second.birthYear)-Number(first.birthYear));
    };
    let term = terms[record.role]?.[gender] || terms[record.role]?.neutral;
    if (record.role==='sibling') {
      const age = ageOrder(relative,focus);
      if (age) term = gender==='feminine' ? age>0 ? 'Akka' : 'Chellelu' : gender==='masculine' ? age>0 ? 'Anna' : 'Thammudu' : term;
    }
    if (record.role==='grandparent') term = gender==='masculine' ? 'Thathayya' : gender==='feminine' ? parent?.kinshipTerms==='feminine' ? 'Ammamma' : parent?.kinshipTerms==='masculine' ? 'Nannamma' : null : null;
    if (record.role==='parents-sibling') {
      const age = ageOrder(relative,parent);
      if (parent?.kinshipTerms==='feminine') {
        if (gender==='masculine') term='Mamayya';
        if (gender==='feminine' && age) term=age>0 ? 'Peddamma' : 'Pinni';
      }
      if (parent?.kinshipTerms==='masculine') {
        if (gender==='feminine') term='Attayya';
        if (gender==='masculine' && age) term=age>0 ? 'Pedananna' : 'Babai';
      }
    }
    return term ? term+' ('+english+')' : english;
  }
  function connection(link,graph,from=link.from) {
    if (link.type==='partner') return label({role:'partner',label:link.union==='married' ? 'Spouse' : 'Partner',path:[from===link.from ? link.to : link.from,from],uncertain:graph.people.some(person=>[link.from,link.to].includes(person.id) && person.unknown)},graph);
    if (link.type!=='parent') return link.label || 'Other link';
    const forward=from===link.from;
    const uncertain=link.kind==='unknown' || graph.people.some(person=>[link.from,link.to].includes(person.id) && person.unknown);
    const kind=link.kind && !['birth','unknown'].includes(link.kind) ? link.kind[0].toUpperCase()+link.kind.slice(1)+' ' : '';
    const prefix=(uncertain ? 'Possible ' : '')+kind;
    return label({role:forward ? 'parent' : 'child',label:prefix+(forward ? 'Parent' : 'Child'),path:forward ? [link.to,link.from] : [link.from,link.to],uncertain},graph);
  }
  function controls() {
    return '<div class="relationship-language-switch" role="group" aria-label="Relationship names only"><span>Relationship names</span>'+languages.map(language=>'<button type="button" data-relationship-choice="'+language.id+'" aria-pressed="'+(current===language.id)+'">'+language.name+'</button>').join('')+'</div>';
  }
  function termChoices(value='neutral') {
    return '<fieldset class="kinship-term-choices"><legend>Relationship words · optional</legend>'+[['neutral','Not specified'],['feminine','Mother / Daughter / Wife'],['masculine','Father / Son / Husband']].map(([id,name])=>'<label><input type="radio" name="kinshipTerms" value="'+id+'"'+(value===id ? ' checked' : '')+'>'+name+'</label>').join('')+'<p class="hint">Uses Amma / Kuthuru / Bharya or Nanna / Koduku / Bhartha in Telugu. Choose with their permission; names alone never decide these words.</p></fieldset>';
  }
  function translate(records,graph) {
    const links = new Map((graph.links || []).map(link=>[link.id,link]));
    const equivalentLineage = (record,entries) => {
      if (record.category!=='affinity' || record.uncertain || record.path.length<3) return record;
      const path = [...record.path], route = record.links.map(id=>links.get(id));
      if (route.some(link=>!link)) return record;
      const sameKind = (first,second)=>(first.kind || 'unspecified')===(second.kind || 'unspecified') && first.kind!=='unknown';
      if (route[0].type==='partner' && route[1].type==='parent' && route[1].from===path[1]) {
        const direct = (graph.links || []).find(link=>link.type==='parent' && link.from===path[0] && link.to===path[2] && sameKind(link,route[1]));
        if (direct) { path.splice(1,1); route.splice(0,2,direct); }
      }
      const last = route.length-1;
      if (last>0 && route[last].type==='partner' && route[last-1].type==='parent' && route[last-1].to===path[last-1]) {
        const direct = (graph.links || []).find(link=>link.type==='parent' && link.from===path.at(-1) && link.to===path.at(-3) && sameKind(link,route[last-1]));
        if (direct) { path.splice(path.length-2,1); route.splice(last-1,2,direct); }
      }
      return entries.find(entry=>entry.category==='lineage' && !entry.uncertain && entry.path.length===path.length && entry.path.every((id,index)=>id===path[index]) && entry.links.every((id,index)=>id===route[index]?.id)) || record;
    };
    const translated = new Map([...records].map(([id,entries])=>[id,entries.map(record=>({...record,label:label(equivalentLineage(record,entries),graph)}))]));
    translated.limits=records.limits;
    return translated;
  }
  function refresh() {
    const button = document.getElementById('relationshipLanguageButton');
    if (button) {
      button.textContent=languages.find(language=>language.id===current).short;
      button.title='Relationship names only: '+languages.find(language=>language.id===current).name;
    }
    document.querySelectorAll('[data-relationship-language]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.relationshipLanguage===current)));
  }
  function select(language) {
    if (!languages.some(entry=>entry.id===language)) return;
    if (language===current) return;
    current=language;
    let saved=true;
    try { localStorage.setItem(key,current); } catch { saved=false; }
    refresh();
    const status=document.getElementById('relationshipLanguageStatus');
    if (status) status.textContent=saved ? 'Relationship names updated. App menus and family records are unchanged.' : 'Applied for this visit. This browser could not save the preference.';
    window.dispatchEvent(new Event('relationship-language-change'));
  }
  if (typeof window!=='undefined') {
    window.RelationshipLanguage={label,translate,connection,controls,termChoices,languages,get current(){return current;},select};
    document.addEventListener('click',event=>{
      const button=event.target.closest('[data-relationship-choice]');
      if (!button) return;
      const container=button.closest('.relationship-language-switch');
      const switches=[...document.querySelectorAll('.relationship-language-switch')];
      const index=switches.indexOf(container), language=button.dataset.relationshipChoice;
      select(language);
      document.querySelectorAll('.relationship-language-switch')[index]?.querySelector('[data-relationship-choice="'+language+'"]').focus({preventScroll:true});
    });
    document.getElementById('relationshipLanguageButton').onclick=()=>{
      const dialog=document.getElementById('relationshipLanguageDialog');
      document.getElementById('relationshipLanguageStatus').textContent='';
      refresh(); dialog.showModal();
    };
    document.querySelectorAll('[data-relationship-language]').forEach(button=>button.onclick=()=>select(button.dataset.relationshipLanguage));
    window.addEventListener('storage',event=>{
      if (event.key!==key && event.key!==null) return;
      current=languages.some(language=>language.id===event.newValue) ? event.newValue : 'en';
      refresh(); window.dispatchEvent(new Event('relationship-language-change'));
    });
    refresh();
  }
  if (typeof module!=='undefined' && module.exports) module.exports={label,translate,connection,languages};
})();
