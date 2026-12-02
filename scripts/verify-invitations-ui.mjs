import assert from 'node:assert/strict';

export async function verifyInvitationsUI({evaluate,viewport,capture,pause,send}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const url = await evaluate('location.href');
  try {
    await evaluate(`localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(GardenData.sample()))); location.reload()`);
    await pause(700);
    const checks = await evaluate(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => $(selector).click();
      click('[data-section="gatherings"]'); click('[data-action="gathering"]');
      const form = $('#editorForm');
      Object.entries({title:'Anu & Ravi’s wedding',date:'2027-05-16',time:'18:30',timeZone:'Asia/Kolkata',place:'The family garden hall',hosts:'Meera, Suresh and their families',celebrating:'Anu & Ravi',familyContext:'Anu is Suresh’s child. Kethan and Anu are first cousins.',schedule:['18:00 Welcome','18:30 Ceremony','20:00 Dinner'].join(String.fromCharCode(10)),tradition:'The elders will share the story behind the ceremony, for the children to remember.',contact:'Please call the host',replyBy:'2027-05-01',note:'Please arrive before the ceremony begins.'}).forEach(([key,value]) => { form.elements[key].value = value; });
      form.requestSubmit();
      if ($('#editorDialog').open) throw new Error($('#editorError').textContent);
      const stored = JSON.parse(localStorage.getItem('infinitree-garden-v1')).community.gatherings[0];
      const checks = {savedContext:stored.familyContext.includes('first cousins'),savedTradition:stored.tradition.includes('elders')};
      click('[data-action="share-gathering"]');
      checks.consentRequired = $('[data-invitation-export="html"]').disabled;
      checks.privateExtrasExcluded = !$('#invitationText').value.includes(stored.contact) && !$('#invitationText').value.includes(stored.familyContext) && !$('#invitationText').value.includes(stored.tradition);
      for (const node of document.querySelectorAll('#invitationOptions input')) {node.checked = true; node.dispatchEvent(new Event('change',{bubbles:true}));}
      checks.optInWorks = $('#invitationText').value.includes(stored.familyContext) && $('#invitationText').value.includes(stored.tradition);
      $('#invitationConsent').checked = true; $('#invitationConsent').dispatchEvent(new Event('change',{bubbles:true}));
      checks.exportEnabled = !$('[data-invitation-export="html"]').disabled;
      return checks;
    })()`);
    Object.entries(checks).forEach(([name,passed]) => assert.equal(passed,true,name));
    for (const width of [1440,390,320]) {
      await viewport(width,1100);
      assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('#invitationDialog').scrollWidth <= document.querySelector('#invitationDialog').clientWidth`),true);
      await capture('invitation-review-'+width);
    }
    const html = await evaluate(`(async () => {
      const originalClick = HTMLAnchorElement.prototype.click;
      let pending;
      HTMLAnchorElement.prototype.click = function() { pending = fetch(this.href).then(response => response.text()); };
      try { document.querySelector('[data-invitation-export="html"]').click(); return await pending; }
      finally { HTMLAnchorElement.prototype.click = originalClick; }
    })()`);
    assert(html.includes('first cousins'));
    assert(!html.includes('Lakshmi Reddy'));
    assert(!html.includes('localStorage'));
    await evaluate(`document.querySelector('#invitationDialog [data-close]').click(); document.querySelector('[data-action="edit-gathering"]').click(); document.querySelector('#editorForm').elements.status.value = 'cancelled'; document.querySelector('#editorForm').requestSubmit(); document.querySelector('[data-action="share-gathering"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#invitationText').value.startsWith('CANCELLED')`),true);
    await evaluate(`document.querySelector('#invitationDialog [data-close]').click(); location.reload()`); await pause(700);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('infinitree-garden-v1')).community.gatherings[0].status`),'cancelled');
    await send('Page.navigate',{url:'data:text/html;base64,'+Buffer.from(html).toString('base64')}); await pause(400);
    for (const width of [1440,390,320]) {
      await viewport(width,1100);
      assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth && document.scripts.length === 0`),true);
      await capture('invitation-standalone-'+width);
    }
    console.log('Guest invitation UI',checks,'exported standalone HTML, cancellation, persistence and mobile checks passed');
  } finally {
    await send('Page.navigate',{url}); await pause(700);
    await evaluate(`localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1',"+JSON.stringify(original)+")"}; location.reload()`);
    await pause(700);
  }
}
