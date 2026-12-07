(() => {
  const gate=document.getElementById('phaseGate'),app=document.getElementById('phaseAdmin');
  if(!gate||!app)return;
  const KEY=sessionStorage.getItem('cg-admin')||'';
  const esc=(v)=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function A(path,method,body){
    const h={'x-cg':'1'};if(KEY)h['x-admin-key']=KEY;if(body)h['Content-Type']='application/json';
    const r=await fetch('/api/admin/'+path,{method:method||'GET',credentials:'same-origin',headers:h,body:body?JSON.stringify(body):undefined});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){const e=new Error(j.error||'Request failed');e.status=r.status;throw e;}return j;
  }
  const formData=(form)=>Object.fromEntries(new FormData(form).entries());
  function flash(form,text,error){const el=form.querySelector('.msg');if(el){el.textContent=text;el.classList.toggle('is-error',Boolean(error));}}
  function iso(v){return v?new Date(v).toISOString():null;}
  function today(){return new Date().toISOString().slice(0,10);}
  async function boot(){
    try{
      const who=await A('whoami');if(!who.admin)throw new Error('Full administrator access is required.');
      gate.hidden=true;app.hidden=false;
      const site=await fetch('/api/site').then(r=>r.json());
      document.getElementById('rewardGame').innerHTML='<option value="">Choose a game</option>'+(site.games||[]).map(g=>'<option value="'+esc(g.slug)+'">'+esc(g.title)+'</option>').join('');
      document.querySelector('#challengeForm [name=date]').value=today();
      await Promise.all([loadEvents(),loadCreators(),loadCreatorContent(),loadChallenges(),loadPush()]);
    }catch(e){gate.innerHTML='<p>'+esc(e.message)+'</p><a class="btn btn--ink" href="/admin">Open the main dashboard and sign in</a>';}
  }
  async function loadEvents(){
    const box=document.getElementById('adminEvents');const data=await A('events');
    box.innerHTML=(data.events||[]).map(e=>'<div class="phase-row"><div class="phase-row__head"><div><strong>'+esc(e.title)+'</strong><div class="phase-help">'+esc(e.status)+' · '+esc(e.participants)+' participants · '+esc(e.winners)+' winners</div></div>'+
      '<span><button class="btn btn--outline btn--sm" data-event="'+esc(e.slug)+'">Registrations</button> '+
      (e.status==='completed'?'':'<button class="btn btn--outline btn--sm" data-event-status="'+esc(e.slug)+'" data-next-status="'+(e.status==='open'?'closed':'open')+'">'+(e.status==='open'?'Close registration':'Open registration')+'</button>')+'</span></div><div id="event-'+esc(e.slug)+'" class="phase-detail"></div></div>').join('')||'<p class="muted">No events have been created.</p>';
  }
  async function showRegistrations(slug){
    const box=document.getElementById('event-'+slug);if(!box)return;
    const d=await A('events/'+encodeURIComponent(slug)+'/registrations');
    box.innerHTML='<h3>Participants</h3>'+(d.registrations||[]).map(r=>'<div class="phase-row"><strong>'+esc(r.name)+'</strong> · '+esc(r.email)+
      '<div class="phase-help">In-game: '+esc(r.in_game_name)+' · '+esc(r.team_name)+' · '+esc(r.status)+'</div>'+
      (r.status==='winner'?'':'<button class="btn btn--outline btn--sm" data-winner="'+esc(slug)+'" data-user="'+esc(r.user_id)+'">Select as winner</button>')+'</div>').join('')+
      '<h3>Non-cash rewards</h3>'+(d.awards||[]).map(a=>'<div class="phase-row"><strong>'+esc(a.reward_title)+'</strong><div class="phase-help">'+esc(a.name)+' · '+esc(a.status)+' · '+esc(a.reward_type)+'</div>'+
        (a.status==='pending'?'<button class="btn btn--ink btn--sm" data-grant="'+esc(slug)+'" data-award="'+esc(a.id)+'">Grant reward</button>':'')+
        (a.status==='granted'?'<button class="btn btn--outline btn--sm" data-revoke="'+esc(slug)+'" data-award="'+esc(a.id)+'">Revoke</button>':'')+'</div>').join('') ;
  }
  async function loadCreators(){
    const d=await A('creators');const box=document.getElementById('adminCreators');
    box.innerHTML=(d.creators||[]).map(c=>'<div class="phase-row"><strong>'+esc(c.display_name)+'</strong> · @'+esc(c.handle)+'<div class="phase-help">'+esc(c.email)+' · '+(c.active?'Active':'Disabled')+'</div>'+
      '<button class="btn btn--outline btn--sm" data-creator="'+esc(c.user_id)+'" data-active="'+(!c.active)+'">'+(c.active?'Disable':'Enable')+'</button> <a href="/creator">Creator dashboard</a></div>').join('')||'<p class="muted">No creator profiles yet.</p>';
  }
  async function loadCreatorContent(){
    const d=await A('creator-content');
    const creator=document.getElementById('creatorPostUser');
    const post=document.getElementById('creatorPostId');
    creator.innerHTML='<option value="">Not assigned</option>'+(d.creators||[]).map(c=>'<option value="'+esc(c.user_id)+'">'+esc(c.display_name)+' (@'+esc(c.handle)+')</option>').join('');
    post.innerHTML='<option value="">Choose a devlog</option>'+(d.posts||[]).map(x=>'<option value="'+esc(x.id)+'" data-owner="'+esc(x.owner_id||'')+'">'+esc(x.title||x.id)+'</option>').join('');
    if(!post.dataset.bound){
      post.dataset.bound='1';
      post.addEventListener('change',()=>{const selected=post.selectedOptions[0];creator.value=selected&&selected.dataset.owner||'';});
    }
    const form=document.getElementById('creatorContentForm');
    if(!form.dataset.bound){
      form.dataset.bound='1';
      form.addEventListener('submit',async e=>{
        e.preventDefault();const f=e.currentTarget;const id=post.value;
        if(!id){flash(f,'Choose a devlog first.',true);return;}
        try{await A('creator-content/'+encodeURIComponent(id),'PATCH',{userId:creator.value||null});flash(f,'Devlog ownership updated.');await loadCreatorContent();}
        catch(err){flash(f,err.message,true);}
      });
    }
  }
  async function loadChallenges(){
    const d=await A('challenges');const box=document.getElementById('adminChallenges');
    box.innerHTML=(d.challenges||[]).map(c=>'<div class="phase-row"><strong>'+esc(c.challenge_date)+'</strong> · '+esc(c.title)+'<div class="phase-help">'+esc(c.active?'Active':'Paused')+' · '+esc(c.body)+'</div>'+
      '<button class="btn btn--outline btn--sm" data-del-challenge="'+esc(c.challenge_date)+'">Delete</button></div>').join('');
  }
  async function loadPush(){
    const d=await A('push/stats');const s=d.stats||{};
    document.getElementById('pushStats').innerHTML='<div class="phase-row"><strong>Verified push devices:</strong> '+esc(s.verified_devices||0)+
      '<br><strong>Verified accounts:</strong> '+esc(s.verified_users||0)+'<br><strong>Deliveries accepted today:</strong> '+esc(s.delivered_today||0)+
      '<p class="phase-help">A successful push response confirms acceptance by the push service, not that a person opened the notification.</p></div>';
  }
  document.getElementById('eventForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget;const b=formData(f);
    ['registrationOpensAt','registrationClosesAt','startsAt','endsAt'].forEach(k=>b[k]=iso(b[k]));
    b.maxParticipants=b.maxParticipants?Number(b.maxParticipants):null;b.winnerCount=Number(b.winnerCount||1);
    try{await A('events','POST',b);f.reset();f.elements.status.value='draft';f.elements.winnerCount.value='1';flash(f,'Event created. Publish it by changing its status to Open.');await loadEvents();}
    catch(err){flash(f,err.message,true);}
  });
  document.getElementById('creatorForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget,b=formData(f);b.games=b.games?b.games.split(',').map(x=>x.trim()).filter(Boolean):[];
    try{await A('creators','POST',b);f.reset();flash(f,'Creator profile saved.');await Promise.all([loadCreators(),loadCreatorContent()]);}
    catch(err){flash(f,err.message,true);}
  });
  document.getElementById('challengeForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget,b=formData(f);b.active=f.elements.active.checked;
    try{await A('challenges','POST',b);flash(f,'Daily challenge scheduled. The daily job will send it at 12:00 UTC on that date.');await loadChallenges();}
    catch(err){flash(f,err.message,true);}
  });
  document.addEventListener('click',async e=>{
    const eventBtn=e.target.closest('[data-event]');const eventStatus=e.target.closest('[data-event-status]');const winner=e.target.closest('[data-winner]');const grant=e.target.closest('[data-grant]');
    const revoke=e.target.closest('[data-revoke]');const creator=e.target.closest('[data-creator]');const del=e.target.closest('[data-del-challenge]');
    try{
      if(eventBtn)await showRegistrations(eventBtn.dataset.event);
      if(eventStatus){await A('events/'+encodeURIComponent(eventStatus.dataset.eventStatus),'PATCH',{status:eventStatus.dataset.nextStatus});await loadEvents();}
      if(winner){await A('events/'+encodeURIComponent(winner.dataset.winner)+'/registrations/'+encodeURIComponent(winner.dataset.user),'PATCH',{status:'winner'});await showRegistrations(winner.dataset.winner);await loadEvents();}
      if(grant){await A('events/'+encodeURIComponent(grant.dataset.grant)+'/rewards/'+grant.dataset.award+'/grant','POST',{});await showRegistrations(grant.dataset.grant);}
      if(revoke){await A('events/'+encodeURIComponent(revoke.dataset.revoke)+'/rewards/'+revoke.dataset.award+'/revoke','POST',{note:'Revoked by administrator'});await showRegistrations(revoke.dataset.revoke);}
      if(creator){await A('creators/'+creator.dataset.creator,'PATCH',{active:creator.dataset.active==='true'});await Promise.all([loadCreators(),loadCreatorContent()]);}
      if(del){await A('challenges/'+del.dataset.delChallenge,'DELETE');await loadChallenges();}
    }catch(err){alert(err.message);}
  });
  boot();
})();