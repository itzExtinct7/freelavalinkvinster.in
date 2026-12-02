(()=>{
const endpoints=[
{name:"GET /api/stats",url:"/api/stats",purpose:"Current Lavalink statistics and node information."},
{name:"GET /api/history?range=24h",url:"/api/history?range=24h",purpose:"Historical analytics samples."},
{name:"GET /api/routeplanner",url:"/api/routeplanner",purpose:"Read-only route-planner summary."}
];
const samples=[],latest=new Map();let running=false;
const $=id=>document.getElementById(id);
const fmt=n=>Number.isFinite(n)?Math.round(n)+" ms":"—";
function statusLabel(s){return s==="ok"?"Operational":s==="config"?"Not configured":"Unavailable"}
async function check(ep){
 const start=performance.now();
 try{
  const r=await fetch(ep.url,{cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
  const ms=Math.round(performance.now()-start);
  let body={};try{body=await r.json()}catch{}
  if(r.ok)return {state:"ok",ms,http:r.status,detail:"Endpoint responded successfully."};
  if(ep.url.startsWith("/api/history")&&(r.status===503||body.setupRequired))return {state:"config",ms,http:r.status,detail:body.error||"Historical storage is not configured."};
  return {state:"down",ms,http:r.status,detail:body.error||"Endpoint returned an HTTP error."};
 }catch(e){return {state:"down",ms:Math.round(performance.now()-start),http:null,detail:e.name==="TimeoutError"?"Request timed out":"Network request failed."}}
}
function render(){
 const values=[...latest.values()],ok=values.filter(x=>x.state==="ok"),avg=ok.length?ok.reduce((a,x)=>a+x.ms,0)/ok.length:null;
 const down=values.some(x=>x.state==="down"),config=values.some(x=>x.state==="config");
 $("overallStatus").textContent=down?"Some endpoints unavailable":config?"Operational · partial configuration":"All checked endpoints operational";
 $("overallStatus").className="health-state "+(down?"bad":config?"warn":"good");
 $("avgLatency").textContent=fmt(avg);$("successCount").textContent=ok.length+" / "+values.length;
 $("lastChecked").textContent="Last checked "+new Date().toLocaleTimeString();
 $("endpointList").replaceChildren();
 endpoints.forEach(ep=>{
  const x=latest.get(ep.url);const row=document.createElement("div");row.className="health-endpoint";
  const info=document.createElement("div"),name=document.createElement("strong"),desc=document.createElement("p");
  name.textContent=ep.name;desc.textContent=ep.purpose+(x?" "+x.detail:"");info.append(name,desc);
  const metric=document.createElement("div");metric.className="health-endpoint-meta";
  const badge=document.createElement("span");badge.className="health-badge "+(x?.state||"pending");badge.textContent=x?statusLabel(x.state):"Checking";
  const latency=document.createElement("strong");latency.textContent=x?(x.http?"HTTP "+x.http+" · ":"")+fmt(x.ms):"—";
  metric.append(badge,latency);row.append(info,metric);$("endpointList").append(row);
 });
 draw();
}
function draw(){
 const c=$("latencyChart"),w=c.clientWidth,h=c.clientHeight,dpr=window.devicePixelRatio||1;if(!w||!h)return;
 c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);const x=c.getContext("2d");x.scale(dpr,dpr);x.clearRect(0,0,w,h);
 const vals=samples.slice(-30);if(!vals.length)return;
 const max=Math.max(100,...vals.map(v=>v.ms)),step=w/Math.max(vals.length,1),base=h-12;
 x.strokeStyle="rgba(147,162,173,.22)";x.beginPath();x.moveTo(0,base);x.lineTo(w,base);x.stroke();
 vals.forEach((v,i)=>{const bh=Math.max(3,v.ms/max*(h-24));x.fillStyle=v.state==="ok"?"#c7f36b":"#ff7181";x.fillRect(i*step+step*.2,base-bh,Math.max(2,step*.6),bh)});
 $("historyNote").textContent="Showing "+vals.length+" recent checks from this browser session.";
}
async function run(){
 if(running||document.hidden)return;running=true;
 await Promise.all(endpoints.map(async ep=>{const x=await check(ep);latest.set(ep.url,x);samples.push(x);}));
 samples.splice(0,Math.max(0,samples.length-60));render();running=false;
}
run();setInterval(run,30000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)run()});new ResizeObserver(draw).observe($("latencyChart"));
})();