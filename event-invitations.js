(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const input = (event,name,label,type = 'text',maximum = 300) => '<label>' + label + '<input name="' + name + '" type="' + type + '" maxlength="' + maximum + '" value="' + escape(event[name] || '') + '"></label>';
  const area = (event,name,label) => '<label>' + label + '<textarea name="' + name + '" maxlength="2000">' + escape(event[name] || '') + '</textarea></label>';
  const date = value => window.EventData.validDate(value || '') ? new Date(value + 'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'}) : 'Date to be confirmed';
  function fields(event = {}) {
    if (event.timeZone === undefined) event = {...event,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone};
    return input(event,'timeZone','Venue city / time zone · verify for your venue','text',100) +
      '<details class="occasion-fields"><summary>Hosts, ceremony details & family memories</summary>' +
      input(event,'occasion','Type of occasion · e.g. wedding, naming ceremony','text',80) + input(event,'hosts','Hosted by') + input(event,'celebrating','Who are we celebrating?') +
      area(event,'familyContext','How the hosts and honorees connect to the family') + area(event,'schedule','Schedule & important instructions') + area(event,'tradition','Why this ceremony matters · a memory for future generations') +
      input(event,'contact','RSVP contact · optional, shared with the event audience') + input(event,'replyBy','Please respond by','date',10) + '</details>' +
      '<label>Event status<select name="status"><option value="scheduled"' + (event.status !== 'cancelled' ? ' selected' : '') + '>Scheduled</option><option value="cancelled"' + (event.status === 'cancelled' ? ' selected' : '') + '>Cancelled</option></select></label>';
  }
  function body(values) {
    return window.EventData.normalize(Object.fromEntries(['title','date','time','place','note','status',...Object.keys(window.EventData.fields)].map(name => [name,values.get(name) || (name === 'status' ? 'scheduled' : '')])));
  }
  function details(event) {
    const rows = [['Occasion',event.occasion],['Hosts',event.hosts],['Celebrating',event.celebrating],['Family connection',event.familyContext],['Schedule & instructions',event.schedule],['Tradition & memories',event.tradition],['RSVP contact',event.contact],['Respond by',event.replyBy ? date(event.replyBy) : '']];
    return (event.status === 'cancelled' ? '<p class="form-error">Cancelled · please contact the hosts for updates.</p>' : '') +
      '<dl class="occasion-details">' + rows.filter(([,value]) => value).map(([label,value]) => '<div><dt>' + label + '</dt><dd>' + escape(value) + '</dd></div>').join('') + '</dl>';
  }
  function content(event, included = {}) {
    const rows = [['Date',date(event.date)],['Time',event.time ? event.time + ' · ' + (event.timeZone || 'Confirm local time with the host') : 'To be confirmed'],['Venue',event.place || 'To be confirmed']];
    if (event.occasion) rows.push(['Occasion',event.occasion]);
    if (event.hosts) rows.push(['Hosted by',event.hosts]);
    if (event.celebrating) rows.push(['Celebrating',event.celebrating]);
    if (event.schedule) rows.push(['Schedule & instructions',event.schedule]);
    if (event.note) rows.push(['A note from the family',event.note]);
    if (event.replyBy) rows.push(['Please respond by',date(event.replyBy)]);
    if (included.contact && event.contact) rows.push(['RSVP contact',event.contact]);
    if (included.familyContext && event.familyContext) rows.push(['How we are connected',event.familyContext]);
    if (included.tradition && event.tradition) rows.push(['Our tradition & memories',event.tradition]);
    return rows;
  }
  function text(event,included = {}) {
    return (event.status === 'cancelled' ? 'CANCELLED — ' : 'YOU ARE INVITED — ') + event.title + '\n\n' + content(event,included).map(([label,value]) => label + ': ' + value).join('\n\n') + '\n\nNo app or account is needed to read this invitation. Reply directly to the host; this copy does not submit an RSVP.\nThis is a static copy. Confirm changes with the host. Share only with intended guests.';
  }
  function html(event,included = {}) {
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>' + escape(event.title) + ' · Family invitation</title><style>body{margin:0;background:#f4f1e8;color:#284336;font:16px/1.6 Georgia,serif;padding:24px}main{max-width:680px;margin:auto;background:#fffdf6;border:1px solid #cbd4bd;border-top:8px solid #567451;border-radius:18px;padding:32px;overflow-wrap:anywhere}h1{font-size:36px;line-height:1.2}header{text-align:center;border-bottom:1px solid #ded7c3;padding-bottom:20px}header p{font:12px sans-serif;letter-spacing:.15em;color:#79653f}dt{font:bold 12px sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#647855;margin-top:24px}dd{margin:8px 0;white-space:pre-wrap}footer{margin-top:28px;padding-top:18px;border-top:1px solid #ded7c3;font:13px/1.6 sans-serif;color:#5e6d61}@media(max-width:420px){body{padding:12px}main{padding:20px}h1{font-size:28px}}@media print{body{padding:0;background:white}main{max-width:none;border:0;padding:0}div{break-inside:avoid}}</style></head><body><main><header><p>' + (event.status === 'cancelled' ? 'EVENT CANCELLED' : 'TOGETHER, AS FAMILY') + '</p><h1>' + escape(event.title) + '</h1></header><dl>' + content(event,included).map(([label,value]) => '<div><dt>' + escape(label) + '</dt><dd>' + escape(value) + '</dd></div>').join('') + '</dl><footer>No app or account is needed. Reply directly to the host; this file does not submit an RSVP.<br>This is a static copy. Confirm changes with the host. Share only with intended guests.<br>Keep this invitation as a family memory. You can print it from your browser.</footer></main></body></html>';
  }
  function download(value,type,extension) {
    const url = URL.createObjectURL(new Blob([value],{type}));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'family-invitation.' + extension; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function open(event) {
    const dialog = document.querySelector('#invitationDialog');
    document.querySelectorAll('dialog[open]').forEach(item => item.close());
    document.querySelector('#invitationTitle').textContent = 'Invitation for guests without the app';
    document.querySelector('#invitationOptions').innerHTML = ['contact','familyContext','tradition'].filter(name => event[name]).map(name => '<label class="check"><input type="checkbox" name="' + name + '"> Include ' + ({contact:'RSVP contact',familyContext:'family connection details',tradition:'tradition & memories'}[name]) + '</label>').join('');
    const consent = document.querySelector('#invitationConsent'); consent.checked = false;
    const output = document.querySelector('#invitationText'), status = document.querySelector('#invitationStatus');
    const included = () => Object.fromEntries([...document.querySelectorAll('#invitationOptions input')].map(input => [input.name,input.checked]));
    const update = () => { output.value = text(event,included()); status.textContent = ''; document.querySelectorAll('[data-invitation-export]').forEach(button => { button.disabled = !consent.checked; }); };
    dialog.onchange = update; update();
    dialog.onclick = async click => {
      const action = click.target.closest('[data-invitation-export]');
      if (!action || !consent.checked) return;
      try {
        if (action.dataset.invitationExport === 'copy') {
          try { await navigator.clipboard.writeText(output.value); status.textContent = 'Copied. Paste into your chosen message or email. Nothing was sent by InfiniTREE.'; }
          catch { output.focus(); output.select(); status.textContent = 'Copy the selected invitation manually. Nothing has been sent.'; }
        } else {
          const printable = action.dataset.invitationExport === 'html';
          download(printable ? html(event,included()) : output.value,printable ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8',printable ? 'html' : 'txt');
          status.textContent = 'Download requested. Send the file yourself. Downloaded copies cannot be revoked or updated remotely.';
        }
      } catch { status.textContent = 'Export failed. You can select and copy the preview manually.'; }
    };
    dialog.onclose = () => { if (dialog.open) return; output.value = ''; dialog.onclick = null; dialog.onchange = null; };
    dialog.showModal();
  }
  const close = () => { const dialog = document.querySelector('#invitationDialog'); if (dialog?.open) dialog.close(); document.querySelector('#invitationText').value = ''; };
  window.EventInvitations = {fields,body,details,content,text,html,open,close};
})();
