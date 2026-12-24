(()=>{
const $=id=>document.getElementById(id);
const cfg=window.DASHBOARD_CONFIG||{};
const API=cfg.playersUrl||'/api/stats',EVERY=Math.max(1000,Number(cfg.refreshInterval)||5000),MAX=Math.round(15*60000/EVERY),KEY='vl-history';
const demo=new URLSearchParams(location.search).has('demo');
let busy=false,hist=[],fails=0,last=null,lastAt=0,timer=null,state='init';
try{hist=JSON.parse(sessionStorage.getItem(KEY)||'[]').slice(-MAX)}catch(e){}

const num=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
const dur=ms=>{let s=Math.floor(ms/1000),d=Math.floor(s/86400);s%=86400;const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return d?`${d}d ${h}h`:h?`${h}h ${m}m`:`${m}m`};

function norm(j){return window.VinsterHealth.normalizeStats(j);}
function fake(){
 const t=Date.now()/1000,p=Math.round(40+25*Math.sin(t/40)+Math.random()*4);
 return{players:p+18,playing:p,uptime:3*864e5+(t%864e3)*1000,ping:38+Math.round(Math.random()*12),healthScore:96};
}
function status(d){const result=window.VinsterHealth.classify(d);return[result.state,result.reason];}

async function poll(){
 clearTimeout(timer);
 if(document.hidden||busy)return;
 if(demo){apply(fake());return schedule()}
 busy=true;
 const c=new AbortController(),to=setTimeout(()=>c.abort(),8000),t=performance.now();
 try{
  const r=await fetch(API,{cache:'no-store',signal:c.signal});
  if(!r.ok){let m='HTTP '+r.status;try{const j=await r.json();m+=': '+(j.error||'')+(j.reason?' ['+j.reason+']':'')}catch(e){}throw new Error(m)}
  const d=norm(await r.json());
  const health=window.VinsterHealth.classify(d);
  if(health.state==="down")throw new Error(health.reason);
  d.ping=Math.round(performance.now()-t);
  fails=0;lastErr='';apply(d);
 }catch(e){fails++;lastErr=e.name==='AbortError'?'request timed out':e.message;fail()}
 finally{clearTimeout(to);busy=false;schedule()}
}
const schedule=()=>{timer=setTimeout(poll,EVERY*Math.min(1+fails,3))};

function apply(d){
 last=d;lastAt=Date.now();
 hist.push({p:d.playing});hist=hist.slice(-MAX);
 try{sessionStorage.setItem(KEY,JSON.stringify(hist))}catch(e){}
 const[s,why]=status(d);setState(s);
 $('headline').textContent=s==='ok'?'Node is online':s==='warn'?'Node is under strain':'Node status unavailable';
 $('main').classList.remove('stale');
 $('players').textContent=num(d.players);$('playing').innerHTML=num(d.playing)+`<small>of ${num(d.players)}</small>`;if($('playingMetric'))$('playingMetric').textContent=num(d.playing);
 $('uptime').textContent=dur(d.uptime);
 $('ping').innerHTML=Number.isFinite(d.ping)?`${d.ping}<small>ms</small>`:'—';
 if($('healthScore'))$('healthScore').innerHTML=Number.isFinite(d.healthScore)?`${Math.round(d.healthScore)}<small>/100</small>`:'—';

 if(!demo)loadSharedActivity();
 const n=d.node;$('nodeBlock').hidden=!n;
 if(n){
  $('nVer').textContent=n.version||'—';
  $('nJvm').textContent=[n.jvm&&'JVM '+n.jvm,n.lavaplayer&&'Lavaplayer '+n.lavaplayer].filter(Boolean).join(' · ');
  const sources=Array.isArray(n.sources)?n.sources:[],plugins=Array.isArray(n.plugins)?n.plugins:[];
  $('nSrcCount').textContent=sources.length;$('nSrc').textContent=sources.join(', ')||'No source managers reported';
  $('nPlugCount').textContent=plugins.length;$('nPlug').textContent=plugins.map(p=>p.name+' '+p.version).join(', ')||'None installed';
 }
 sub(why);draw();
}


function fail(){
 if(fails<2&&last)return;
 setState('down');
 $('headline').textContent='Node is unreachable';renderEvents();
 $('main').classList.toggle('stale',!!last);
 sub();
}
function setState(s){
 state=s;document.documentElement.dataset.state=s;
 const t={ok:'Online',warn:'Degraded',down:'Offline',init:'Checking'}[s];
 $('pillText').textContent=t;document.title=`${t} – Vinster Lavalink status`;
}
let why='',lastErr='';const reason=()=>lastErr?` (${lastErr})`:'';
function sub(w){
 if(w!==undefined)why=w;
 const el=$('sub');
 if(state==='down'){
  el.textContent=last?`The last ${fails} checks failed${reason()}. Showing the final values from ${ago()}. Retrying automatically.`:`The stats endpoint did not respond${reason()}. Retrying automatically.`;return;
 }
 if(!last)return;
 el.textContent=`Updated ${ago()}.`+(Number.isFinite(last.ping)?` Responds in ${last.ping} ms.`:'')+(why?' '+why:'');
}
function ago(){const s=Math.round((Date.now()-lastAt)/1000);return s<3?'just now':s<90?s+' seconds ago':Math.round(s/60)+' minutes ago'}

function draw(){
 const cv=$('wave'),dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;
 if(!w)return;
 if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
 const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
 const step=w/MAX,bw=Math.max(1.5,step*.6),mid=h/2,peak=Math.max(5,...hist.map(s=>s.p));
 x.fillStyle='rgba(199,243,107,.14)';x.fillRect(0,mid-.5,w,1);
 hist.forEach((s,i)=>{
  const X=w-(hist.length-i)*step,a=Math.max(1.5,s.p/peak*(mid-8)),latest=i===hist.length-1;
  x.fillStyle=latest?'#c7f36b':'rgba(199,243,107,.5)';
  x.beginPath();x.roundRect?x.roundRect(X,mid-a,bw,a*2,bw/2):x.rect(X,mid-a,bw,a*2);x.fill();
 });
 if(hist.length>1){
  
 }
 const l=hist[hist.length-1];
 cv.setAttribute('aria-label',l?`Chart of the last ${Math.round(hist.length*EVERY/60000)} minutes. Now ${l.p} players playing.`:'Chart of playing players. No data yet.');
}

$('refresh').addEventListener('click',poll);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
new ResizeObserver(draw).observe($('wave'));
setInterval(()=>sub(),1000);
let sharedEvents=[];
const rel=t=>{const s=Math.round((Date.now()-t)/1000);return s<60?'just now':s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':Math.round(s/86400)+' d ago'};
async function loadSharedActivity(){
 try{
  const r=await fetch('/api/observability',{cache:'no-store'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const d=await r.json();
  $('idle').textContent=d.idlePlayers==null?'—':num(d.idlePlayers);
  $('peak').textContent=d.peakPlaying==null?'—':num(d.peakPlaying);
  $('avg').textContent=d.averagePlaying==null?'—':num(d.averagePlaying);
  $('busy').textContent=d.lastBusyAt?rel(d.lastBusyAt):'—';
  sharedEvents=Array.isArray(d.events)?d.events:[];
  renderEvents();
 }catch(e){
  $('idle').textContent=$('peak').textContent=$('avg').textContent=$('busy').textContent='—';
  const ul=$('events');ul.replaceChildren();
  const li=document.createElement('li');li.textContent='Shared observability is temporarily unavailable.';ul.appendChild(li);
 }
}
function renderEvents(){
 const ul=$('events');
 if(!ul)return;
 ul.replaceChildren();
 ul.hidden=false;
 ul.setAttribute('aria-label','Latest shared node incidents and activity');
 if(!sharedEvents.length){
  const li=document.createElement('li');
  li.className='event-empty';
  li.textContent='No shared activity recorded yet.';
  ul.appendChild(li);
  return;
 }
 sharedEvents.slice(0,8).forEach(e=>{
  const li=document.createElement('li');
  const time=document.createElement('time');
  const message=document.createElement('span');
  const stamp=Number(e.timestamp);
  time.className='event-time';
  time.dateTime=Number.isFinite(stamp)?new Date(stamp).toISOString():'';
  time.textContent=Number.isFinite(stamp)?rel(stamp):'Recent';
  message.className='event-message';
  message.textContent=String(e.message||'Node activity recorded');
  const m=message.textContent.toLowerCase();
  li.className='event-row '+(m.includes('offline')||m.includes('latency')||m.includes('cpu')||m.includes('frame')?'event-warning':m.includes('recover')?'event-recovery':'event-activity');
  li.append(time,message);
  ul.appendChild(li);
 });
}
async function route(){
 try{
  const r=await fetch('/api/routeplanner',{cache:'no-store'});if(!r.ok)return;
  const d=await r.json(),n=d.failingAddresses;
  $('nRoute').textContent=d.enabled?`IP rotation: ${d.planner}${d.ipBlock?`, ${d.ipBlock.type} block of ${d.ipBlock.size} addresses`:''}. ${n} failing address${n===1?'':'es'}.`:'';
 }catch(e){}
}
draw();poll();loadSharedActivity();route();setInterval(route,60000);setInterval(loadSharedActivity,15000);
})();
