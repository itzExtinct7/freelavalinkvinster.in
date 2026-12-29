(()=>{"use strict";const root=document.getElementById("releaseList");const date=v=>{const d=new Date(v);return Number.isNaN(d.getTime())?"Date not specified":d.toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"});};async function load(){try{const r=await fetch("/api/changelog",{cache:"no-store"}),data=await r.json();if(!r.ok)throw new Error(data.error||"Could not load updates");root.replaceChildren();const entries=Array.isArray(data.entries)?data.entries:[];if(!entries.length){const empty=document.createElement("div");empty.className="log-empty";empty.textContent="No public updates have been posted yet. Check back for release notes and maintenance announcements.";root.append(empty);return;}for(const entry of entries){const card=document.createElement("article");card.className="log-entry";const categoryKey=String(entry.category||"").toLowerCase();card.classList.add(categoryKey.includes("incident")?"incident":categoryKey.includes("maintenance")?"maintenance":categoryKey.includes("feature")?"feature":categoryKey.includes("improv")?"improvement":categoryKey.includes("fix")||categoryKey.includes("bug")?"fix":categoryKey.includes("security")?"security":"info");const head=document.createElement("div");head.className="log-entry-head";const version=document.createElement("span");version.className="log-version";version.textContent=entry.version||"UPDATE";const category=document.createElement("span");category.className="log-category";category.textContent=entry.category||"Update";head.append(version,category);const title=document.createElement("h2");title.textContent=entry.title||"Project update";const when=document.createElement("div");when.className="log-date";when.textContent=date(entry.date);const description=document.createElement("p");description.textContent=entry.description||"";card.append(head,title,when,description);for(const group of Array.isArray(entry.changes)?entry.changes:[]){const list=document.createElement("ul");for(const item of Array.isArray(group.items)?group.items:[]){const li=document.createElement("li");li.textContent=String(item);list.append(li);}if(group.items&&group.items.length){const label=document.createElement("p");label.textContent=group.label||"Changes";card.append(label,list);}}root.append(card);}}catch(e){root.replaceChildren();const empty=document.createElement("div");empty.className="log-empty";empty.textContent="Updates are temporarily unavailable: "+e.message;root.append(empty);}}
const subscribeForm=document.getElementById("notifySubscribeForm");
if(subscribeForm)subscribeForm.addEventListener("submit",async event=>{
 event.preventDefault();
 const input=document.getElementById("notifyWebhook"),button=document.getElementById("notifySubscribeButton"),result=document.getElementById("notifySubscribeResult");
 button.disabled=true;button.textContent="Verifying…";result.className="notify-result";result.textContent="Sending a test message to your Discord channel…";
 try{
  const response=await fetch("/api/changelog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"subscribe",webhook:input.value.trim()})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Could not subscribe.");
  result.textContent=data.message+" Save this unsubscribe token somewhere safe; it is shown only once:";
  const token=document.createElement("code");token.className="notify-token";token.textContent=data.unsubscribeToken;result.append(token);
  const copy=document.createElement("button");copy.type="button";copy.textContent="Copy unsubscribe token";copy.className="notify-copy";
  copy.style.cssText="margin-top:8px;padding:8px 11px;border:1px solid var(--line);border-radius:8px;background:transparent;color:var(--text);cursor:pointer";
  copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(data.unsubscribeToken);copy.textContent="Copied"}catch{copy.textContent="Copy unavailable"}});
  result.append(copy);input.value="";
 }catch(error){result.className="notify-result error";result.textContent=error.message}
 finally{button.disabled=false;button.textContent="Subscribe to updates"}
});
const unsubscribeForm=document.getElementById("notifyUnsubscribeForm");
if(unsubscribeForm)unsubscribeForm.addEventListener("submit",async event=>{
 event.preventDefault();
 const input=document.getElementById("notifyToken"),button=unsubscribeForm.querySelector("button"),result=document.getElementById("notifyUnsubscribeResult");
 button.disabled=true;result.className="notify-result";result.textContent="Removing subscription…";
 try{
  const response=await fetch("/api/changelog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"unsubscribe",token:input.value.trim()})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not unsubscribe.");
  result.textContent=data.message;input.value="";
 }catch(error){result.className="notify-result error";result.textContent=error.message}
 finally{button.disabled=false}
});
load();})();