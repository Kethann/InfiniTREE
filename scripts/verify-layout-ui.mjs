import assert from 'node:assert/strict';

export async function verifyLayoutUI({evaluate,viewport,capture,pause}) {
  const original = await evaluate(`localStorage.getItem('infinitree-garden-v1')`);
  const issues = [];
  let screens = 0;
  const inspect = async label => {
    screens++;
    const result = await evaluate(`(() => {
      const issues = [];
      const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
      const describe = node => node.id || node.className || node.tagName;
      const overlaps = (first,second) => Math.min(first.right,second.right) - Math.max(first.left,second.left) > 1 && Math.min(first.bottom,second.bottom) - Math.max(first.top,second.top) > 1;
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('Page overflows: ' + document.documentElement.scrollWidth + '/' + innerWidth);
      const containers = '.app-header,.app-nav,.page-heading,.workspace-context,.workspace-bar,.occasion-filters,.garden-stats,.guide-step,.garden-view-tabs,.timeline-control-grid,.timeline-actions,.timeline-terrace,.family-view-bar,.family-view-switch,.relationship-controls,.focus-actions,.people-list-heading,.directory-heading,.directory-actions,.garden-toolbar,.scene-top,.scene-bottom,#garden,.person-card,.person-top,.orchard-tree,.circle-account,.post-head,.event-top,.dialog-actions,.profile-actions,.circle-tabs,.reader-heading,.reader-cards,.reader-route,.reader-roles,.reader-person-actions,.reader-filters,.reader-toolbar,.search,.family-quick-actions,.reader-name,.reader-person,.reader-identity';
      document.querySelectorAll(containers).forEach(container => {
        if (!visible(container)) return;
        const children = [...container.children].flatMap(child => getComputedStyle(child).display === 'contents' ? [...child.children] : [child]).filter(visible);
        for (let first = 0; first < children.length; first++) for (let second = first + 1; second < children.length; second++) {
          if (overlaps(children[first].getBoundingClientRect(),children[second].getBoundingClientRect())) issues.push(describe(container) + ': ' + describe(children[first]) + ' overlaps ' + describe(children[second]));
        }
      });
      const trees = [...document.querySelectorAll('.neighborhood-plot')].filter(visible);
      for (let first = 0; first < trees.length; first++) for (let second = first + 1; second < trees.length; second++) {
        if (overlaps(trees[first].getBoundingClientRect(),trees[second].getBoundingClientRect())) issues.push('Illustrated trees overlap');
      }
      document.querySelectorAll('.person-card').forEach(card => {
        if (!visible(card)) return;
        const bounds = card.getBoundingClientRect();
        for (const child of card.children) {
          const rect = child.getBoundingClientRect();
          if (rect.right > bounds.right + 1 || rect.bottom > bounds.bottom + 1 || rect.left < bounds.left - 1) issues.push('Person-card text exceeds its card');
        }
      });
      document.querySelectorAll('.circle-tabs button').forEach(button => {
        if (visible(button) && button.scrollWidth > button.clientWidth + 1) issues.push('Circle tab label exceeds button');
      });
      document.querySelectorAll('dialog[open],.community-card,.circle-sidebar,.relationship-reader,.reader-person').forEach(node => {
        if (visible(node) && node.scrollWidth > node.clientWidth + 1) issues.push(describe(node) + ' has horizontal overflow');
      });
      return [...new Set(issues)];
    })()`);
    issues.push(...result.map(issue => label + ': ' + issue));
  };
  try {
    await evaluate(`(() => {
      const state = GardenData.validate(GardenData.sample());
      state.trees[0].name = 'The family of ' + 'VeryLongFamilyName'.repeat(10);
      state.people[0].name = 'LongNameWithoutSpaces'.repeat(8);
      state.people[0].place = 'LongPlaceWithoutSpaces'.repeat(12);
      state.people[0].currentLocation = 'LongCurrentLocation'.repeat(12);
      state.houses = Array.from({length:3}, (_,index) => ({id:'layout-home-'+index,treeId:state.trees[0].id,name:'VeryLongHouseholdName'.repeat(7),relationship:'LongRelationship'.repeat(12),location:'LongCityOrRegion'.repeat(12)}));
      for (let index = 0; index < 5; index++) state.trees.push({id:'layout-tree-' + index,name:'Another extended family ' + 'LongFamilyName'.repeat(9),x:40+index*700,y:40});
      state.community.posts = [{id:'layout-post',author:'LongAuthorName'.repeat(12),text:'A shared family memory. '.repeat(20),treeId:null}];
      state.community.gatherings = [{id:'layout-event',title:'LongGatheringName'.repeat(15),place:'LongGatheringPlace'.repeat(12),date:'2027-04-16',treeId:null,rsvp:''}];
      localStorage.setItem('infinitree-garden-v1',JSON.stringify(GardenData.validate(state))); location.reload();
    })()`);
    await pause(700);
    for (const width of [320,390,550,600,700,768,820,1024,1440]) {
      await viewport(width,1000);
      await evaluate(`document.querySelector('#gardenButton').click()`);
      await inspect(width + ' garden');
      await evaluate(`document.querySelector('[data-garden-view="timeline"]').click(); document.querySelector('[data-action="timeline-content"][data-value="people"]').click(); document.querySelector('#timelinePerson').value='p1'; document.querySelector('#timelinePerson').dispatchEvent(new Event('change'))`);
      await inspect(width + ' hillside timeline');
      await evaluate(`document.querySelector('[data-garden-view="garden"]').click()`);
      await evaluate(`document.querySelector('#sharingGuideButton').click()`);
      await inspect(width + ' sharing guide');
      await evaluate(`document.querySelector('#sharingGuideDialog [data-close]').click()`);
      if (width === 600) await capture('layout-tablet');
      await evaluate(`document.querySelector('.orchard-tree').click()`);
      await pause(400);
      await inspect(width + ' continuous map');
      await evaluate(`document.querySelector('#familyPanel [data-action="family-view"][data-value="read"]').click()`);
      await inspect(width + ' relationship reader');
      await evaluate(`document.querySelector('[data-mode="grow"]').click(); document.querySelector('[data-action="person"][data-value="p1"]').click()`);
      await inspect(width + ' family');
      await evaluate(`document.querySelector('[data-action="family-view"][data-value="list"]').click()`);
      await inspect(width + ' people list');
      await evaluate(`document.querySelector('[data-action="family-view"][data-value="tree"]').click()`);
      if (width === 390) await capture('layout-long-names');
      await evaluate(`document.querySelector('[data-action="profile"]').click()`);
      await inspect(width + ' profile');
      await evaluate(`document.querySelector('[data-action="edit-person"]').click()`);
      await inspect(width + ' editor');
      await evaluate(`document.querySelector('#editorDialog .dialog-actions [data-close]').click(); document.querySelector('[data-section="updates"]').click()`);
      await inspect(width + ' notes');
      await evaluate(`document.querySelector('[data-section="gatherings"]').click()`);
      await inspect(width + ' gatherings');
    }
    await evaluate(`(() => {
      window.layoutOriginalFetch = window.fetch;
      const user = {id:'layout-user',name:'VeryLongAccountName'.repeat(5),email:'long-email-address-'.repeat(8)+'@example.test'};
      const people = [{id:'layout-person',name:user.name},{id:'layout-relative',name:'AnotherVeryLongRelativeName'.repeat(5)}];
      const members = [{userId:user.id,name:user.name,personId:'layout-person',role:'owner',profile:{authorId:user.id,audience:'selected',recipients:['layout-member'],about:'A family story.',place:'LongPlace'.repeat(15),contact:'contact-'.repeat(20)}},{userId:'layout-member',name:'FamilyMemberName'.repeat(6),personId:'layout-relative',role:'member',profile:null}];
      const family = {id:'layout-circle',name:'ExtendedFamilyCircleName'.repeat(5),ownerId:user.id,people,links:[],members,posts:[{id:'layout-post',authorId:'layout-member',authorName:members[1].name,text:'A long family update. '.repeat(20),audience:'family',recipients:[],createdAt:new Date().toISOString(),likes:[],comments:[]}],events:[{id:'layout-event',title:'LongGatheringName'.repeat(9),date:'2027-04-16',place:'LongPlaceName'.repeat(15),note:'Remember the family gathering.',responses:[]}],invites:[{id:'layout-invite',personId:'layout-relative',email:'very-long-email-'.repeat(12)+'@example.test',status:'pending'}]};
      window.fetch = async (url,options) => {
        if (url === '/api/session') return new Response(JSON.stringify({user,csrf:'layout-only'}));
        if (url === '/api/families') return new Response(JSON.stringify({families:[{id:family.id,name:family.name,memberCount:2,peopleCount:2,owner:true}],requests:[]}));
        if (url === '/api/families/layout-circle') return new Response(JSON.stringify(family));
        if (url === '/api/relationship-network') return new Response(JSON.stringify({trees:[{id:family.id,name:family.name}],people:people.map(person=>({...person,treeId:family.id,birthYear:''})),links:[],warnings:[]}));
        if (url === '/api/tree-shares') return new Response(JSON.stringify({incoming:[{id:'layout-share',familyName:family.name,ownerName:user.name,relationship:'LongCousinConnection'.repeat(4),status:'approved',peopleCount:2}],outgoing:[{id:'layout-outgoing',familyId:family.id,familyName:family.name,email:user.email,personIds:people.map(person=>person.id),requesterName:user.name,status:'requested',peopleCount:2}]}));
        if (url === '/api/tree-shares/layout-share') return new Response(JSON.stringify({id:'layout-share',familyName:family.name,ownerName:user.name,people,links:[],status:'approved'}));
        return window.layoutOriginalFetch(url,options);
      };
      document.querySelector('[data-section="circle"]').click();
    })()`);
    await pause(200);
    for (const width of [320,390,550,600,700,768,820,1024,1440]) {
      await viewport(width,1000);
      for (const section of ['feed','tree','history','members','profile','gatherings','invite','shares','network','create']) {
        if (section === 'invite') await evaluate(`document.querySelector('[data-circle-action="view"][data-value="members"]').click()`);
        await evaluate(`document.querySelector('[data-circle-action="view"][data-value="${section}"]').click()`);
        if (section === 'history') await evaluate(`document.querySelector('.circle-composer').open = true`);
        if (section === 'feed') await evaluate(`document.querySelector('.circle-composer').open = true`);
        if (section === 'shares') { await evaluate(`document.querySelector('[data-circle-action="tree-share-open"]').click()`); await pause(100); }
        if (section === 'network') await pause(100);
        await inspect(width + ' circle ' + section);
        if (width === 390 && section === 'profile') await capture('layout-circle-phone');
        if (section === 'create') await evaluate(`document.querySelector('[data-circle-action="family"]').click()`);
      }
    }
    assert.deepEqual(issues,[],issues.join('\n'));
    console.log('Layout checks passed: ' + screens + ' screen/width combinations, 320–1440px, long names, emails, labels, dialogs, family cards, and separated map controls.');
  } finally {
    await evaluate(`if (window.layoutOriginalFetch) window.fetch = window.layoutOriginalFetch; localStorage.${original === null ? "removeItem('infinitree-garden-v1')" : "setItem('infinitree-garden-v1'," + JSON.stringify(original) + ")"}; location.reload();`);
    await pause(500);
  }
}
