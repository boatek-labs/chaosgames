(() => {
  const enable=document.getElementById('enablePush'),disable=document.getElementById('disablePush');
  if(!enable||!disable)return;
  const title=document.getElementById('pushState'),desc=document.getElementById('pushDescription'),msg=document.getElementById('pushMessage');
  const b64=(value)=>{const padding='='.repeat((4-value.length%4)%4);const raw=atob((value+padding).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));};
  async function api(path,method,body){
    const r=await fetch(path,{method:method||'GET',credentials:'same-origin',
      headers:body?{'Content-Type':'application/json','x-cg':'1'}:{},body:body?JSON.stringify(body):undefined});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){const e=new Error(j.error||'Request failed');e.status=r.status;throw e;}return j;
  }
  function show(text,error){msg.textContent=text;msg.classList.toggle('is-error',Boolean(error));}
  async function boot(){
    try{
      if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)){
        title.textContent='Push notifications are not supported in this browser';enable.disabled=true;return;
      }
      const config=await api('/api/push/config');
      if(!config.enabled){title.textContent='Notifications are not configured yet';desc.textContent='The site administrator must configure its push notification keys before devices can subscribe.';enable.disabled=true;return;}
      const reg=await navigator.serviceWorker.register('/sw.js');
      const sub=await reg.pushManager.getSubscription();
      title.textContent=sub?'This browser has a push subscription':'No push subscription on this browser';
      enable.textContent=sub?'Verify this device again':'Enable notifications';
    }catch(e){title.textContent='Unable to check notification settings';show(e.message,true);enable.disabled=true;}
  }
  enable.addEventListener('click',async()=>{
    enable.disabled=true;
    try{
      const config=await api('/api/push/config');
      if(!config.enabled||!config.publicKey)throw new Error('Push notifications are not configured yet.');
      if(Notification.permission==='denied')throw new Error('Notifications are blocked in browser settings. Change the site permission first.');
      const permission=await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Notification permission was not granted.');
      const reg=await navigator.serviceWorker.register('/sw.js');
      let sub=await reg.pushManager.getSubscription();
      if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(config.publicKey)});
      const result=await api('/api/push/subscription','POST',{subscription:sub.toJSON()});
      if(!result.verified)throw new Error('The push service did not verify this device.');
      title.textContent='This device is verified';
      show('A verification notification has been accepted by your browser push service. Daily challenge alerts are enabled.');
      enable.textContent='Verify this device again';
    }catch(e){show(e.message,true);if(e.status===401)location.href='/account?next=%2Fnotifications';}
    finally{enable.disabled=false;}
  });
  disable.addEventListener('click',async()=>{
    disable.disabled=true;
    try{
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=reg&&await reg.pushManager.getSubscription();
      await api('/api/push/subscription','DELETE',sub?{endpoint:sub.endpoint}:{});
      if(sub)await sub.unsubscribe();
      title.textContent='Push notifications turned off for this account';
      show('This account will no longer receive daily challenge push notifications on this device.');
    }catch(e){show(e.message,true);if(e.status===401)location.href='/account?next=%2Fnotifications';}
    finally{disable.disabled=false;}
  });
  boot();
})();