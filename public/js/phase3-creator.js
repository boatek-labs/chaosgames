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
      box.innerHTML='<section class="creator-profile"><div class="creator-profile__identity"><span class="creator-profile__handle">@'+esc(p.handle)+'</span><h2>'+esc(p.display_name)+'</h2><p>'+esc(p.title)+'</p><p class="creator-profile__bio">'+esc(p.bio)+'</p></div></section>'+
        '<div class="creator-link"><div class="creator-link__copy"><strong>Your referral link</strong><div class="creator-link__url">'+esc(r.url)+'</div><small class="fine">Share this link to attribute eligible new sign-ups.</small></div>'+
        '<button class="btn btn--outline" id="copyReferral" type="button">Copy link</button></div>'+
        '<div class="creator-stats">'+stat('Published devlogs',s.posts)+stat('Devlog views',s.post_views)+stat('Comments',s.comments)+
        stat('Event registrations',s.event_entries)+stat('Event wins',s.event_wins)+stat('Downloads for assigned games',s.game_downloads)+
        stat('Referral visits',r.visits)+stat('Sign-ups',r.signups)+stat('Verified referrals',r.verifiedSignups)+'</div>'+
        '<section class="creator-section"><div class="creator-section__head"><h2>Content you own</h2><span class="fine">Your published work</span></div><div id="creatorPosts">'+(data.posts.length?data.posts.map(x=>'<div class="creator-post"><div><strong>'+esc(x.title)+'</strong><span class="fine">'+esc(x.date||'')+'</span></div><a href="/devlog/'+encodeURIComponent(x.id)+'">Open devlog</a></div>').join(''):'<p class="creator-empty">No creator-owned devlogs have been attributed to this account yet.</p>')+'</div></section>';
      document.getElementById('copyReferral').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(r.url);document.getElementById('copyReferral').textContent='Copied';}catch{document.getElementById('copyReferral').textContent='Copy unavailable';}});
    }catch(e){
      box.innerHTML='<p class="muted">'+esc(e.message)+'</p><p><a class="btn btn--ink" href="/account">Sign in to your account</a></p>';
    }
  }
  boot();
})();