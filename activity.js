(()=> {
  const $ = id => document.getElementById(id);
  if (!$('nowPlayingList')) return;
  const API='/api/stats';
  const REFRESH=15000;
  const MAX_VISIBLE=8;
  const ROTATE_MS=4*60*1000;
  const tracks=[
    ['Blinding Lights','The Weeknd'],['Starboy','The Weeknd'],['Save Your Tears','The Weeknd'],
    ['As It Was','Harry Styles'],['Night Changes','One Direction'],['Perfect','Ed Sheeran'],
    ['Shape of You','Ed Sheeran'],['Heat Waves','Glass Animals'],['Believer','Imagine Dragons'],
    ['Another Love','Tom Odell'],['Sweater Weather','The Neighbourhood'],['Until I Found You','Stephen Sanchez'],
    ['Die For You','The Weeknd'],['Levitating','Dua Lipa'],['The Nights','Avicii'],
    ['Stay','The Kid LAROI, Justin Bieber'],['Counting Stars','OneRepublic'],['Yellow','Coldplay']
  ];
  let lastCount=null, timer=null, busy=false;
  const fmt=s=>{const m=Math.floor(s/60),sec=s%60;return m+':'+String(sec).padStart(2,'0')};
  function render(count){
    count=Math.max(0,Number(count)||0);
    $('simSourceCount').textContent=count.toLocaleString();
    const visible=Math.min(count,MAX_VISIBLE);
    $('simPlayingCount').textContent=visible.toLocaleString();
    const list=$('nowPlayingList');
    if(!visible){
      list.innerHTML='<li class="activity-empty">No players are currently reported as playing by Lavalink.</li>';
      lastCount=0;return;
    }
    const bucket=Math.floor(Date.now()/ROTATE_MS);
    const html=[];
    for(let i=0;i<visible;i++){
      const index=(bucket*3+i*7+Math.floor(i/3)*5)%tracks.length;
      const [title,artist]=tracks[index];
      const elapsed=Math.floor((Date.now()+i*47000)%ROTATE_MS/1000);
      html.push('<li><div class="now-playing-card"><div class="track-art" aria-hidden="true">♫</div><div class="track-meta"><span class="track-title"></span><span class="track-artist"></span></div><span class="track-time">'+fmt(elapsed)+'</span></div></li>');
    }
    list.innerHTML=html.join('');
    [...list.querySelectorAll('.now-playing-card')].forEach((card,i)=>{
      const index=(bucket*3+i*7+Math.floor(i/3)*5)%tracks.length;
      card.querySelector('.track-title').textContent=tracks[index][0];
      card.querySelector('.track-artist').textContent=tracks[index][1];
    });
    lastCount=count;
  }
  async function poll(){
    if(busy||document.hidden)return;
    busy=true;
    try{
      const r=await fetch(API,{cache:'no-store'});
      if(!r.ok)throw new Error('stats unavailable');
      const data=await r.json();
      render(data.playingPlayers);
    }catch(e){
      if(lastCount===null)$('nowPlayingList').innerHTML='<li class="activity-empty">Live player statistics are temporarily unavailable.</li>';
    }finally{busy=false;timer=setTimeout(poll,REFRESH)}
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){clearTimeout(timer);poll()}});
  poll();
})();