(()=>{
  const list=document.getElementById("musicFeed");
  const count=document.getElementById("musicFeedCount");
  if(!list)return;
  const esc=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const relative=(t)=>{
    const seconds=Math.max(0,Math.floor((Date.now()-Number(t))/1000));
    if(seconds<60)return "Just now";
    if(seconds<3600)return Math.floor(seconds/60)+" min ago";
    if(seconds<86400)return Math.floor(seconds/3600)+" hr ago";
    return Math.floor(seconds/86400)+" days ago";
  };
  const duration=(ms)=>{
    const seconds=Math.floor((Number(ms)||0)/1000);
    return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  };
  function render(items){
    list.replaceChildren();
    if(!items.length){
      const p=document.createElement("p");p.className="note";p.textContent="No music activity yet.";list.append(p);return;
    }
    items.forEach(item=>{
      const row=document.createElement("article");row.className="music-track";
      const art=document.createElement("img");art.className="music-art";art.loading="lazy";art.alt="";art.src=item.artworkUrl||"/favicon.ico";art.onerror=()=>{art.onerror=null;art.src="/favicon.ico";};
      const meta=document.createElement("div");meta.className="music-meta";
      const title=document.createElement("div");title.className="music-title";title.textContent=item.title||"Unknown track";
      const sub=document.createElement("div");sub.className="music-sub";sub.textContent=(item.author||"Unknown artist")+" · "+(item.source||"Unknown source")+(item.duration?" · "+duration(item.duration):"");
      const bot=document.createElement("div");bot.className="music-bot";bot.textContent=(item.botName||"Discord bot")+" · "+relative(item.timestamp);
      meta.append(title,sub,bot);
      const badge=document.createElement("span");badge.className="music-live";badge.innerHTML="<i></i> LIVE";
      row.append(art,meta,badge);list.append(row);
    });
  }
  async function poll(){
    try{
      const response=await fetch("/api/music",{cache:"no-store"});
      if(!response.ok)throw new Error("HTTP "+response.status);
      const data=await response.json();
      render(Array.isArray(data.items)?data.items:[]);
      if(count)count.textContent=(data.items||[]).length+" TRACKS";
    }catch(error){
      if(count)count.textContent="UNAVAILABLE";
      if(!list.childElementCount){const p=document.createElement("p");p.className="note";p.textContent="Music activity is temporarily unavailable.";list.append(p);}
    }
  }
  poll();setInterval(poll,5000);
})();