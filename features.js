'use strict';
const crypto=require('crypto');
const path=require('path');
const hash=v=>crypto.createHash('sha256').update(String(v)).digest('hex');
const same=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y);};
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
function createFeatures(c){
 const db=new Proxy({}, {get:(_,k)=>c.getDb()[k],set:(_,k,v)=>(c.getDb()[k]=v,true)});
 const {save,send,readJson,clean,emailOk,id,now,sessionUser,createSession,setSessionCookie,isAdmin,SERVERLESS,limited,ipOf}=c;
 const collections=['staff','staffSessions','otpCodes','comments','scores','roadmap','betaApplications','media','newsletterLogs','mailDrafts','teamMembers'];
 const ensure=()=>{collections.forEach(k=>{if(!Array.isArray(db[k]))db[k]=[];});if(!db.teamMembers.length&&db.studio?.founder)db.teamMembers.push({id:'founder-profile',name:db.studio.founder,role:'Founder & Studio Lead',bio:'Leading the creative direction and development of Chaos Games.',visible:true,createdAt:now()});};
 const cookie=(req,n)=>{const x=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(n+'='));return x?decodeURIComponent(x.slice(n.length+1)):'';};
 const staffFor=req=>{const t=cookie(req,'cg_staff'),s=db.staffSessions.find(x=>x.tokenHash===hash(t)&&new Date(x.expiresAt)>new Date());return s?db.staff.find(x=>x¶»§q«^