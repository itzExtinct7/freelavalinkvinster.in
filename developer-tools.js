(()=>{"use strict";
const $=id=>document.getElementById(id);
let latestResponse="";
const endpoints={
 "/api/stats":{title:"Node statistics",description:"Current Lavalink statistics and optional node information."},
 "/api/routeplanner":{title:"Route planner summary",description:"Read-only route-planner status summary."},
 "/api/info":{title:"Node information",description:"Lavalink version, runtime, build and installed plugins."},
 "/api/capabilities":{title:"Node capabilities",description:"Available source managers, plugins and audio library."},
 "/api/health":{title:"Health check",description:"Checks Lavalink reachability and stats response."},
 "/api/latency":{title:"REST latency",description:"Single REST round-trip measurement to Lavalink."},
 "/api/history?range=24h":{title:"Historical samples",description:"Shared monitoring history for the last 24 hours."}
};
function pretty(value){return JSON.stringify(value,null,2)}
async function request(path){
 const meta=endpoints[path];if(!meta)return;
 $("responseTitle").textContent=meta.title;
 $("responseStatus").className="response-status loading";$("responseStatus").textContent="Requesting";
 $("responseMeta").textContent="Sending GET "+path+" …";
 $("responseBody").textContent="Loading…";$("copyResponse").disabled=true;
 const start=performance.now();
 try{
  const response=await fetch(path,{method:"GET",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
  const elapsed=Math.round(performance.now()-start);
  const raw=await response.text();let body;
  try{body=JSON.parse(raw)}catch{body={rawResponse:raw.slice(0,12000)}}
  latestResponse=pretty(body);$("responseBody").textContent=latestResponse;
  const ok=response.ok;
  $("responseStatus").className="response-status "+(ok?"success":"error");
  $("responseStatus").textContent="HTTP "+response.status+(ok?" · OK":" · Error");
  $("responseMeta").textContent=elapsed+" ms · "+new Date().toLocaleTimeString()+" · "+meta.description;
  $("copyResponse").disabled=false;
 }catch(error){
  const body={error:error.name==="TimeoutError"?"Request timed out":error.message};
  latestResponse=pretty(body);$("responseBody").textContent=latestResponse;
  $("responseStatus").className="response-status error";$("responseStatus").textContent="Request failed";
  $("responseMeta").textContent="No response received · "+new Date().toLocaleTimeString();
  $("copyResponse").disabled=false;
 }
}
document.querySelectorAll("[data-run]").forEach(button=>button.addEventListener("click",()=>request(button.dataset.run)));
$("runAll").addEventListener("click",async()=>{
 const button=$("runAll");button.disabled=true;button.textContent="Running…";
 for(const path of Object.keys(endpoints))await request(path);
 button.disabled=false;button.textContent="Run all checks";
});
function config(){
 const secure=$("connectionProfile").value==="secure";
 const port=secure?443:9018,protocol=secure?"true":"false";
 $("jsConfig").textContent=`{\n  host: "freelavalinkvinster.in",\n  port: ${port},\n  password: process.env.LAVALINK_PASSWORD,\n  secure: ${protocol}\n}`;
 $("envConfig").textContent="LAVALINK_HOST=freelavalinkvinster.in\nLAVALINK_PORT="+port+"\nLAVALINK_PASSWORD=your_node_password\nLAVALINK_SECURE="+protocol;
}
$("connectionProfile").addEventListener("change",config);config();
document.querySelectorAll("[data-copy]").forEach(button=>button.addEventListener("click",async()=>{
 const target=$(button.dataset.copy);if(!target)return;
 try{await navigator.clipboard.writeText(target.textContent);const old=button.textContent;button.textContent="Copied";setTimeout(()=>button.textContent=old,1400)}catch{button.textContent="Copy unavailable"}
}));
$("copyResponse").addEventListener("click",async()=>{if(!latestResponse)return;try{await navigator.clipboard.writeText(latestResponse);$("copyResponse").textContent="Copied";setTimeout(()=>$("copyResponse").textContent="Copy JSON",1400)}catch{$("copyResponse").textContent="Copy unavailable"}});
})();