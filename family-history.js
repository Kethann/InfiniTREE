(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const labels = {memory:'Family memory',documented:'Source recorded',uncertain:'Needs checking'};
  const limits = {title:150,text:10000,period:100,place:200,source:1000,recordedBy:150};
  function validateEntries(entries) {
    if (!Array.isArray(entries) || entries.length > 300) throw new Error('A family can keep up to 300 history notes.');
    const ids = new Set();
    for (const entry of entries) {
      if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > 150 || ids.has(entry.id)) throw new Error('Invalid family-history identifier.');
      ids.add(entry.id);
      for (const [key, maximum] of Object.entries(limits)) {
        if (typeof entry[key] !== 'string' || entry[key].length > maximum || (['title','text'].includes(key) && !entry[key].trim())) throw new Error('Enter valid family-history ' + key + '.');
      }
      if (entry.year !== null && (!Number.isInteger(entry.year) || entry.year < 1 || entry.year > 9999)) throw new Error('Enter a year from 1 to 9999, or leave it blank.');
      if (!Object.hasOwn(labels,entry.certainty)) throw new Error('Choose how this history is known.');
      if (entry.certainty === 'documented' && !entry.source.trim()) throw new Error('Add the source for this history note.');
      for (const key of ['createdAt','updatedAt']) if (typeof entry[key] !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(entry[key]) || !Number.isFinite(Date.parse(entry[key]))) throw new Error('Invalid history recording date.');
    }
    return entries;
  }
  function body(values) {
    const result = Object.fromEntries(Object.keys(limits).map(key => [key,String(values.get(key) ?? '').trim()]));
    const year = String(values.get('year') ?? '').trim();
    if (year && !/^\d{1,4}$/.test(year)) throw new Error('Enter a whole year, or leave it blank.');
    result.year = year === '' ? null : Number(year);
    result.certainty = values.get('certainty');
    return result;
  }
  function fields(entry = {}) {
    const input = (name,label,attributes = '') => '<label>'+label+'<input name="'+name+'" value="'+escape(entry[name])+'" '+attributes+'></label>';
    return input('title','Story title','required maxlength="150" placeholder="A move, a tradition, a turning point…"')+
      '<div class="form-row history-date-fields">'+input('year','Year · optional','type="number" min="1" max="9999" step="1"')+input('period','Period or approximate date · optional','maxlength="100" placeholder="Around 1960, or my grandmother’s childhood"')+'</div>'+
      input('place','Place · optional','maxlength="200"')+
      '<label>The story<textarea name="text" required maxlength="10000" rows="8" placeholder="Who was involved? What happened, and why did it matter? Explain names and traditions for someone reading years from now.">'+escape(entry.text)+'</textarea></label>'+
      '<fieldset class="history-certainty"><legend>How do we know?</legend>'+Object.entries(labels).map(([value,label])=>'<label><input type="radio" name="certainty" value="'+value+'"'+((entry.certainty || 'memory')===value ? ' checked' : '')+' required>'+label+'</label>').join('')+'</fieldset>'+
      input('recordedBy','Written down by · optional','maxlength="150"')+
      '<label>Who told this story, or where is it recorded?<textarea name="source" maxlength="1000" rows="3" placeholder="For example: told by Lakshmi in 2025, or a letter dated 12 June 1972. Include where the original is kept.">'+escape(entry.source)+'</textarea></label>';
  }
  const ordered = entries => entries.slice().sort((first,second)=>(first.year ?? Infinity)-(second.year ?? Infinity) || first.createdAt.localeCompare(second.createdAt) || first.id.localeCompare(second.id));
  const recordedDate = value => '<time datetime="'+escape(value)+'">'+new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})+'</time>';
  function cards(entries, actions = () => '', author = entry => entry.recordedBy) {
    if (!entries.length) return '<div class="history-empty"><h3>Every family has a story.</h3><p>Start with where your family came from, a tradition, or a memory you want the next generation to keep.</p></div>';
    return '<div class="history-timeline">'+ordered(entries).map(entry=>'<article class="history-entry"><p class="eyebrow">'+escape([entry.year,entry.period].filter(value=>value!==null && value!=='').join(' · ') || 'Date not yet known')+'</p><h3>'+escape(entry.title)+'</h3>'+(entry.place ? '<p class="hint">'+escape(entry.place)+'</p>' : '')+'<span class="history-badge">'+labels[entry.certainty]+'</span><p class="history-story">'+escape(entry.text)+'</p>'+(entry.source ? '<div class="history-source"><strong>Story source</strong><p>'+escape(entry.source)+'</p></div>' : '')+'<p class="hint">'+(author(entry) ? 'Recorded by '+escape(author(entry))+' · ' : '')+'Saved '+recordedDate(entry.createdAt)+(entry.updatedAt!==entry.createdAt ? ' · Edited '+recordedDate(entry.updatedAt) : '')+'</p>'+actions(entry)+'</article>').join('')+'</div>';
  }
  function plainText(name,entries) {
    return name+' — Family history\n\n'+ordered(entries).map(entry=>[entry.title,[entry.year,entry.period,entry.place].filter(value=>value!==null && value!=='').join(' · '),labels[entry.certainty],entry.text,entry.source ? 'Source: '+entry.source : '',entry.recordedBy ? 'Recorded by: '+entry.recordedBy : '', 'Saved: '+entry.createdAt+'\nLast edited: '+entry.updatedAt].filter(Boolean).join('\n\n')).join('\n\n--------------------\n\n');
  }
  const api = {validateEntries,body,fields,cards,ordered,plainText};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.FamilyHistory = api;
})();
