(()=>{
  const $ = id => document.getElementById(id);
  const list = $('nowPlayingList');
  if (!list) return;

  const API = '/api/stats';
  const REFRESH_MS = 15000;
  const ROTATE_MS = 22000;
  const MAX_VISIBLE = 8;

  // Fictional sample entries for presentation only; Lavalink does not provide track titles here.
  const tracks = [
    {title:'Neon Afterglow',artist:'City Echoes',genre:'Electronic',icon:'✦',tone:'electronic'},
    {title:'Blue Hour',artist:'Mira Sol',genre:'Dream pop',icon:'☾',tone:'dream'},
    {title:'Static Hearts',artist:'Paper Satellites',genre:'Indie',icon:'♫',tone:'indie'},
    {title:'Slow Motion',artist:'Velvet Season',genre:'R&B',icon:'♡',tone:'soul'},
    {title:'Somewhere New',artist:'The Northbound',genre:'Alternative',icon:'✧',tone:'alt'},
    {title:'Golden Lines',artist:'June Avenue',genre:'Pop',icon:'☼',tone:'pop'},
    {title:'After the Rain',artist:'Soft Focus',genre:'Lo-fi',icon:'☁',tone:'lofi'},
    {title:'Midnight Drive',artist:'Glass District',genre:'Synthwave',icon:'◈',tone:'synth'},
    {title:'Ocean Between Us',artist:'Low Tide Club',genre:'Chill',icon:'≈',tone:'chill'},
    {title:'Wildflower Season',artist:'Sunday Stories',genre:'Indie pop',icon:'❋',tone:'indie'},
    {title:'Runaway Lights',artist:'Parallel Youth',genre:'Electronic',icon:'⚡',tone:'electronic'},
    {title:'Almost Home',artist:'North of June',genre:'Acoustic',icon:'♪',tone:'acoustic'},
    {title:'Velvet Skies',artist:'Satellite Bloom',genre:'Dream pop',icon:'☾',tone:'dream'},
    {title:'City in Bloom',artist:'The Afterhours',genre:'Alternative',icon:'✧',tone:'alt'},
    {title:'Lunar Coast',artist:'Night Swim',genre:'Chill',icon:'☽',tone:'chill'},
    {title:'Golden Static',artist:'Stereo June',genre:'Pop',icon:'✦',tone:'pop'},
    {title:'Falling Upwards',artist:'April Arcade',genre:'Indie',icon:'♫',tone:'indie'},
    {title:'Softly, Slowly',artist:'Monochrome Sky',genre:'Lo-fi',icon:'☁',tone:'lofi'},
    {title:'Electric Daydream',artist:'Neon Harbour',genre:'Synthwave',icon:'◈',tone:'synth'},
    {title:'Better in the Blue',artist:'Marlow Lane',genre:'R&B',icon:'♡',tone:'soul'}
  ];

  let entries = [];
  let lastCount = null;
  let lastRotation = 0;
  let timer = null;
  let busy = false;

  function pickTrack(exclude = []) {
    const choices = tracks.filter(track => !exclude.includes(track.title));
    const pool = choices.length ? choices : tracks;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function makeEntry(exclude = []) {
    return {...pickTrack(exclude), id: Math.random().toString(36).slice(2)};
  }

  function makeCard(track, index) {
    const li = document.createElement('li');
    li.className = 'feed-item';
    li.style.setProperty('--item-order', index);

    const card = document.createElement('div');
    card.className = 'now-playing-card';

    const art = document.createElement('div');
    art.className = 'track-art tone-' + track.tone;
    art.setAttribute('aria-hidden', 'true');
    art.textContent = track.icon;

    const meta = document.createElement('div');
    meta.className = 'track-meta';

    const title = document.createElement('span');
    title.className = 'track-title';
    title.textContent = track.title;

    const artist = document.createElement('span');
    artist.className = 'track-artist';
    artist.textContent = track.artist;

    const genre = document.createElement('span');
    genre.className = 'track-genre';
    genre.textContent = track.genre;

    meta.append(title, artist);
    card.append(art, meta, genre);
    li.append(card);
    return li;
  }

  function render(count, force = false) {
    count = Math.max(0, Number(count) || 0);
    const visible = Math.min(count, MAX_VISIBLE);
    const now = Date.now();

    $('simSourceCount').textContent = count.toLocaleString();
    $('simPlayingCount').textContent = visible.toLocaleString();
    $('feedStatus').textContent = count > 0 ? 'Following live player count' : 'No active players';

    if (lastCount !== count || force) {
      const keep = entries.slice(0, visible);
      entries = keep;
      while (entries.length < visible) {
        entries.push(makeEntry(entries.map(item => item.title)));
      }
      lastCount = count;
      lastRotation = now;
    } else if (visible && now - lastRotation >= ROTATE_MS) {
      const slot = Math.floor(Math.random() * entries.length);
      const others = entries.filter((_, index) => index !== slot).map(item => item.title);
      entries[slot] = makeEntry(others);
      lastRotation = now;
    } else {
      return;
    }

    list.replaceChildren();
    if (!visible) {
      const empty = document.createElement('li');
      empty.className = 'activity-empty';
      empty.textContent = 'No players are currently reported as playing by Lavalink.';
      list.append(empty);
      return;
    }
    entries.forEach((entry, index) => list.append(makeCard(entry, index)));
  }

  async function poll() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch(API, {cache:'no-store'});
      if (!response.ok) throw new Error('Statistics temporarily unavailable');
      const data = await response.json();
      render(data.playingPlayers);
    } catch (error) {
      if (lastCount === null) {
        list.replaceChildren();
        const empty = document.createElement('li');
        empty.className = 'activity-empty';
        empty.textContent = 'Live player statistics are temporarily unavailable.';
        list.append(empty);
        $('feedStatus').textContent = 'Waiting for connection';
      }
    } finally {
      busy = false;
      timer = setTimeout(poll, REFRESH_MS);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      clearTimeout(timer);
      poll();
    }
  });
  poll();
})();