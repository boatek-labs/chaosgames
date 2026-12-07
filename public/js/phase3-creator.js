(() => {
  const box = document.getElementById('creatorBox');
  if (!box) return;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(path) {
    const r = await fetch(path,{credentials:'same-origin'});
    const j = await r.json().catch(()=>({}));
    if(!r.ok){const e=new Error(j.error||'Could not load creator data.');e.status=r.status;throw e;}
    return j;
  }
  const stat = (label,value) => '<div class="creator-stat"><span class="fine">'+esc(label)+'</span><strong>'+esc(value || 0)+'</strong></div>';
  async function boot(){
    try{
      const data=await api('/api/creator/me');
      const p=data.profile,s=data.stats,r=data.referrals;
      box.innerHTML='<h2>'+esc(p.display_name)+'</h2><p class="muted">'+esc(p.title)+' · @'+esc(p.handle)+'</p><p>'+esc(p.bio)+'</p>'+
        '<div class="creator-link"><div style="flex:1;min-width:180px"><strong>Your referral link</strong><div>'+esc(r.url)+'</div><small class="fine">Share this link to attribute new account sign-ups.</small></div>'+
        '<button class="btn btn--outline" id="copyReferral" type="button">Copy link</button></div>'+
        '<div class="creator-stats">'+stat('Published devlogs',s.posts)+stat('Devlog views',s.post_views)+stat('Comments',s.comments)+
        stat('Event registrations',s.event_entries)+stat('Event wins',s.event_wins)+stat('Downloads for assigned games',s.game_downloads)+
        stat('Referral visits',r.visits)+stat('Sign-ups',r.signups)+stat('Verified referrals',r.verifiedSignups)+'</div>'+
        '<h2>Content you own</h2><div id="creatorPosts">'+(data.posts.length?data.posts.map(x=>'<div class="creator-post"><strong>'+esc(x.title)+'</strong><div class="fine">'+esc(x.date||'')+' · <a href="/devlog/'+encodeURIComponent(x.id)+'">Open devlog</a></div></div>').join(''):'<p class="muted">No creator-owned devlogs have been attributed to this account yet.</p>')+'</div>';
      document.getElementById('copyReferral').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(r.url);document.getElementById('copyReferral').textContent='Copied';}catch{document.getElementById('copyReferral').textContent='Copy unavailable';}});
    }catch(e){
      box.innerHTML='<p class="muted">'+esc(e.message)+'</p><p><a class="btn btn--ink" href="/account">Sign in to your account</a></p>';
    }
  }
  boot();
})();