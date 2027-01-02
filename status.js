(()=>{"use strict";
const $=id=>document.getElementById(id);let range="30d",incidents=[];
const fmt=n=>Number(n||0).toLocaleString();
const date=v=>v?new Date(Number(v)).toLocaleString():"—";
const duration=ms=>{if(!Number.isFinite(Number(ms)))return"—";const m=Math.max(0,Math.round(Number(ms)/60000));if(m<60)return m+" min";const h=Math.floor(m/60),r=m%60;if(h<24)return h+"h "+r+"m";return Math.floor(h/24)+"d "+h%24+"h";};
function statusLabel(v){return v==="operational"?"Operational":v==="degraded"?"Degraded":v==="outage"?"Outage":"Unknown";}
function renderIncidents(){const root=$("incidentList");root.replaceChildren();const cutoff=Date.now()-({ "30d":30,"60d":60,"90d":90 }[range])*86400000;const list=incidents.filter(i=>Number(i.startedAt)>=cutoff).slice(0,30);$("incidentCount").textContent=fmt(list.length);if(!list.length){const empty=document.createElement("div");empty.className="status-empty";empty.textContent="No incidents recorded in this reporting period.";root.append(empty);return;}for(const item of list){const row=document.createElement("article");row.className="status-row";const main=document.createElement("div"),heading=document.createElement("strong"),desc=document.createElement("p"),meta=document.createElement("p"),tag=document.createElement("span");heading.textContent=item.status==="resolved"?"Service recovered":item.severity==="outage"?"Service outage":"Degraded performance";desc.textContent=String(item.reason||"Monitoring incident");meta.textContent="Started "+date(item.startedAt)+" · "+(item.resolvedAt?"Recovered "+date(item.resolvedAt):"Ongoing")+" · "+duration(item.durationMs??(item.resolvedAt?Number(item.resolvedAt)-Number(item.startedAt):Date.now()-Number(item.startedAt)));tag.className="status-tag "+(item.status==="resolved"?"operational":item.severity||"outage");tag.textContent=item.status==="resolved"?"Resolved":"Ongoing";main.append(heading,desc,meta);row.append(main,tag);root.append(row);}}
function renderMaintenance(items){const root=$("maintenanceList");root.replaceChildren();const now=Date.now();const upcoming=items.filter(x=>Number.isFinite(Date.parse(x.startAt))&&Date.parse(x.startAt)>=now).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt));if(!upcoming.length){root.textContent="No scheduled maintenance has been announced.";return;}for(const item of upcoming){const block=document.createElement("div"),title=document.createElement("strong"),detail=document.createElement("p");title.textContent=item.title||"Scheduled maintenance";detail.textContent=[new Date(item.startAt).toLocaleString(),item.endAt?"Until "+new Date(item.endAt).toLocaleString():"",item.description||""].filter(Boolean).join(" · ");block.append(title,detail);root.append(block);}}
function renderTrack(samples){const root=$("uptimeTrack");root.replaceChildren();const sorted=samples.slice().sort((a,b)=>Number(a.timestamp)-Number(b.timestamp)).slice(-60);for(const sample of sorted){const bar=document.createElement("span");bar.className="uptime-segment "+(sample.status==="operational"||sample.status==="degraded"||sample.status==="outage"?sample.status:"unknown");bar.title=statusLabel(sample.status)+" · "+date(sample.timestamp);root.append(bar);}if(!sorted.length){const empty=document.createElement("span");empty.className="status-empty";empty.textContent="No monitoring samples are available yet.";root.append(empty);}}
async function load(next=range){range=next;document.querySelectorAll("[data-range]").forEach(b=>b.classList.toggle("active",b.dataset.range===range));$("rangeTitle").textContent="Last "+range.replace("d"," days");$("uptimeValue").textContent="—";$("sampleCount").textContent="—";try{const [h,i,c]=await Promise.all([fetch("/api/history?range="+range,{cache:"no-store"}),fetch("/api/incidents",{cache:"no-store"}),fetch("/api/changelog",{cache:"no-store"})]);const hd=await h.json(),id=await i.json(),cd=await c.json();if(!h.ok)throw new Error(hd.error||"Historical data unavailable");const samples=Array.isArray(hd.samples)?hd.samples:[],s=hd.summary||{};const availability=s.successfulCheckRate;$("uptimeValue").textContent=availability==null?"—":Number(availability).toFixed(2)+"%";$("uptimeCaption").textContent="Operational + degraded samples ÷ all samples";$("sampleCount").textContent=fmt(s.sampleCount);$("sampleCoverage").textContent=s.firstSampleAt&&s.lastSampleAt?date(s.firstSampleAt)+" – "+date(s.lastSampleAt):"No sample window available";renderTrack(samples);incidents=Array.isArray(id.incidents)?id.incidents:[];renderIncidents();renderMaintenance(Array.isArray(cd.maintenance)?cd.maintenance:[]);const latest=samples.slice().sort((a,b)=>Number(b.timestamp)-Number(a.timestamp))[0];const fresh=latest&&Date.now()-Number(latest.timestamp)<3*60000;const label=fresh?statusLabel(latest.status):"Monitoring data stale";$("overallStatus").textContent=!latest?"Monitoring data unavailable":!fresh?"Latest monitoring sample is stale":label==="Operational"?"All systems operational":label==="Degraded"?"Service experiencing degraded performance":"Service outage detected";$("statusIndicator").className="status-indicator "+(fresh?latest.status:"");$("statusUpdated").textContent=latest?"Latest recorded check: "+date(latest.timestamp)+(fresh?"":" · Status cannot be confirmed until a fresh check arrives."):"No monitoring sample has been recorded yet.";}catch(e){$("overallStatus").textContent="Status data temporarily unavailable";$("statusUpdated").textContent=e.message;$("statusIndicator").className="status-indicator";$("uptimeCaption").textContent="Unable to retrieve monitoring samples";$("incidentList").textContent="Incident history is temporarily unavailable.";}}
document.querySelectorAll("[data-range]").forEach(b=>b.addEventListener("click",()=>load(b.dataset.range)));load();setInterval(()=>load(range),60000);

const apiEndpoints=[
{name:"GET /api/stats",url:"/api/stats",purpose:"Current Lavalink statistics and node information."},
{name:"GET /api/history?range=24h",url:"/api/history?range=24h",purpose:"Historical analytics samples."},
{name:"GET /api/routeplanner",url:"/api/routeplanner",purpose:"Read-only route-planner summary."}
];
const apiSamples=[],apiLatest=new Map();let apiRunning=false;
const api$=id=>document.getElementById(id);
const apiFmt=n=>Number.isFinite(n)?Math.round(n)+" ms":"—";
async function apiCheck(ep){
 const start=performance.now();
 try{
  const r=await fetch(ep.url,{cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
  const ms=Math.round(performance.now()-start);let body={};try{body=await r.json()}catch{}
  if(r.ok)return {state:"ok",ms,http:r.status,detail:"Endpoint responded successfully."};
  if(ep.url.startsWith("/api/history")&&(r.status===503||body.setupRequired))return {state:"config",ms,http:r.status,detail:body.error||"Historical storage is not configured."};
  return {state:"down",ms,http:r.status,detail:body.error||"Endpoint returned an HTTP error."};
 }catch(e){return {state:"down",ms:Math.round(performance.now()-start),http:null,detail:e.name==="TimeoutError"?"Request timed out":"Network request failed."};}
}
function drawApiHistory(){
 const c=api$("apiLatencyChart"),w=c.clientWidth,h=c.clientHeight,dpr=window.devicePixelRatio||1;if(!w||!h)return;
 c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);const x=c.getContext("2d");x.scale(dpr,dpr);x.clearRect(0,0,w,h);
 const vals=apiSamples.slice(-30);if(!vals.length)return;const max=Math.max(100,...vals.map(v=>v.ms)),step=w/Math.max(vals.length,1),base=h-12;
 x.strokeStyle="rgba(147,162,173,.22)";x.beginPath();x.moveTo(0,base);x.lineTo(w,base);x.stroke();
 vals.forEach((v,i)=>{const bh=Math.max(3,v.ms/max*(h-24));x.fillStyle=v.state==="ok"?"#8ed9df":"#ed858d";x.fillRect(i*step+step*.2,base-bh,Math.max(2,step*.6),bh);});
 api$("apiHistoryNote").textContent="Showing "+vals.length+" recent checks from this browser session.";
}
function renderApiHealth(){
 const values=[...apiLatest.values()],ok=values.filter(x=>x.state==="ok"),avg=ok.length?ok.reduce((a,x)=>a+x.ms,0)/ok.length:null;
 const down=values.some(x=>x.state==="down"),config=values.some(x=>x.state==="config"),overall=api$("apiOverallStatus");
 overall.textContent=down?"Some endpoints unavailable":config?"Operational · partial configuration":"All checked endpoints operational";
 overall.className=down?"bad":config?"warn":"good";
 api$("apiAvgLatency").textContent=apiFmt(avg);api$("apiSuccessCount").textContent=ok.length+" / "+values.length;
 api$("apiLastChecked").textContent="Last checked "+new Date().toLocaleTimeString();
 const root=api$("apiEndpointList");root.replaceChildren();
 apiEndpoints.forEach(ep=>{const x=apiLatest.get(ep.url),row=document.createElement("div");row.className="health-endpoint";
 const info=document.createElement("div"),name=document.createElement("strong"),desc=document.createElement("p");name.textContent=ep.name;desc.textContent=ep.purpose+(x?" "+x.detail:"");info.append(name,desc);
 const meta=document.createElement("div");meta.className="health-endpoint-meta";const badge=document.createElement("span");badge.className="health-badge "+(x?.state||"pending");badge.textContent=x?(x.state==="ok"?"Operational":x.state==="config"?"Not configured":"Unavailable"):"Checking";
 const latency=document.createElement("strong");latency.textContent=x?(x.http?"HTTP "+x.http+" · ":"")+apiFmt(x.ms):"—";meta.append(badge,latency);row.append(info,meta);root.append(row);});
 drawApiHistory();
}
async function runApiChecks(){if(apiRunning||document.hidden)return;apiRunning=true;await Promise.all(apiEndpoints.map(async ep=>{const x=await apiCheck(ep);apiLatest.set(ep.url,x);apiSamples.push(x);}));apiSamples.splice(0,Math.max(0,apiSamples.length-60));renderApiHealth();apiRunning=false;}
runApiChecks();setInterval(runApiChecks,30000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)runApiChecks();});new ResizeObserver(drawApiHistory).observe(api$("apiLatencyChart"));
})();