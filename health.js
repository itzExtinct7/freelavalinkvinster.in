(function(root){"use strict";
function normalizeStats(payload){
 const s=(payload&&(payload.stats||payload.data||payload))||{},p=Number(s.players),q=Number(s.playingPlayers),u=Number(s.uptime),h=Number(s.healthScore),l=Number(s.latencyMs);
 return{players:Number.isFinite(p)&&p>=0?p:NaN,playing:Number.isFinite(q)&&q>=0?q:NaN,uptime:Number.isFinite(u)&&u>=0?u:0,healthScore:Number.isFinite(h)?h:NaN,latencyMs:Number.isFinite(l)?l:NaN,node:s.node&&typeof s.node==="object"?s.node:null,cpu:s.cpu&&typeof s.cpu==="object"?s.cpu:null,frameStats:s.frameStats&&typeof s.frameStats==="object"?s.frameStats:null};
}
function classify(s){
 if(!s||!Number.isFinite(s.players)||!Number.isFinite(s.playing))return{state:"down",reason:"Statistics are unavailable."};
 if(s.playing>s.players)return{state:"warn",reason:"The node returned inconsistent player counts."};
 if(Number.isFinite(s.healthScore)&&s.healthScore<=85)return{state:"warn",reason:"The node health score is below 85/100."};
 const load=s.cpu&&Number(s.cpu.systemLoad);
 if(Number.isFinite(load)&&load>=.9)return{state:"warn",reason:"CPU system load is at or above 90%."};
 const deficit=s.frameStats&&Number(s.frameStats.deficit);
 if(Number.isFinite(deficit)&&deficit>0)return{state:"warn",reason:"The node reports audio-frame deficits."};
 return{state:"ok",reason:"Live statistics are being received."};
}
const api={normalizeStats,classify};if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.VinsterHealth=api;
})(typeof window!=="undefined"?window:null);
