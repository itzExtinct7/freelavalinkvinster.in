(()=>{
  const $ = id => document.getElementById(id);
  const canvas = $("historyChart");
  const ctx = canvas.getContext("2d");
  let range = "24h";
  let samples = [];
  const fmt = value => Number(value || 0).toLocaleString();
  const dateTime = value => value ? new Date(value).toLocaleString() : "—";
  const ms = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Math.round(Number(value)).toLocaleString() + " ms" : "—";
  const score = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Math.round(Number(value)) + " / 100" : "—";
  const shortTime = timestamp => {
    const date = new Date(timestamp);
    return range === "24h"
      ? date.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})
      : date.toLocaleDateString([], {month:"short", day:"numeric"});
  };

  function drawPlayers() {
    const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
    if (!width || !height) return;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
    const valid = samples.filter(s => Number.isFinite(s.players) && Number.isFinite(s.playingPlayers));
    if (!valid.length) return;
    const pad = {left:34, right:12, top:14, bottom:30};
    const plotW = width - pad.left - pad.right, plotH = height - pad.top - pad.bottom;
    const max = Math.max(5, ...valid.map(s => Math.max(Number(s.players), Number(s.playingPlayers))));
    ctx.font = "11px Space Grotesk, sans-serif"; ctx.fillStyle = "#8d9aa2";
    ctx.strokeStyle = "rgba(141,154,162,.16)"; ctx.lineWidth = 1;
    for (let tick = 0; tick <= 4; tick++) {
      const y = pad.top + plotH * tick / 4;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(width-pad.right, y); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(String(Math.round(max * (4-tick) / 4)), pad.left-8, y+4);
    }
    const xAt = i => pad.left + (valid.length <= 1 ? plotW/2 : plotW * i/(valid.length-1));
    const yAt = value => pad.top + plotH * (1 - value/max);
    const line = (key, color) => {
      ctx.beginPath();
      valid.forEach((sample, i) => i ? ctx.lineTo(xAt(i), yAt(Number(sample[key]))) : ctx.moveTo(xAt(i), yAt(Number(sample[key]))));
      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.stroke();
      valid.forEach((sample, i) => {
        ctx.beginPath(); ctx.arc(xAt(i), yAt(Number(sample[key])), valid.length === 1 ? 5 : 3, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#101722"; ctx.stroke();
      });
    };
    line("players", "#75e4d0"); line("playingPlayers", "#c4f36b");
    const labels = [0, Math.floor((valid.length-1)/2), valid.length-1].filter((v,i,a)=>a.indexOf(v)===i);
    ctx.fillStyle = "#8d9aa2"; ctx.textAlign = "center";
    labels.forEach(i => ctx.fillText(shortTime(valid[i].timestamp), xAt(i), height-8));
  }

  function drawMetricChart(canvasId, key, fixedMax, emptyMessageId) {
    const c = $(canvasId), w = c.clientWidth, h = c.clientHeight, ratio = window.devicePixelRatio || 1;
    if (!w || !h) return;
    c.width = Math.round(w * ratio); c.height = Math.round(h * ratio);
    const x = c.getContext("2d"); x.setTransform(ratio, 0, 0, ratio, 0, 0); x.clearRect(0, 0, w, h);
    const points = samples.filter(s => s[key] !== null && s[key] !== undefined && Number.isFinite(Number(s[key]))).sort((a,b)=>Number(a.timestamp)-Number(b.timestamp));
    if (!points.length) { $(emptyMessageId).textContent = "No " + (key === "latencyMs" ? "latency" : "health score") + " samples recorded for this period yet."; return; }
    const left = 42, right = 12, top = 14, bottom = 30, plotW = w-left-right, plotH = h-top-bottom;
    const max = fixedMax || Math.max(100, Math.ceil(Math.max(...points.map(p=>Number(p[key])))/100)*100);
    const min = 0;
    x.font = "11px Space Grotesk, sans-serif"; x.fillStyle = "#8d9aa2";
    x.strokeStyle = "rgba(141,154,162,.16)"; x.lineWidth = 1;
    for (let tick=0;tick<=4;tick++) {
      const value=max*(4-tick)/4, y=top+plotH*tick/4;
      x.beginPath();x.moveTo(left,y);x.lineTo(w-right,y);x.stroke();
      x.textAlign="right";x.fillText(String(Math.round(value)),left-8,y+4);
    }
    const xAt=i=>left+(points.length<=1?plotW/2:plotW*i/(points.length-1));
    const yAt=value=>top+plotH*(1-(value-min)/(max-min||1));
    x.beginPath();
    points.forEach((p,i)=>i?x.lineTo(xAt(i),yAt(Number(p[key]))):x.moveTo(xAt(i),yAt(Number(p[key]))));
    x.strokeStyle=key==="healthScore"?"#c7f36b":"#75e4d0";x.lineWidth=2.4;x.lineJoin="round";x.stroke();
    points.forEach((p,i)=>{
      x.beginPath();x.arc(xAt(i),yAt(Number(p[key])),points.length===1?5:2.8,0,Math.PI*2);
      x.fillStyle=p.status==="outage"?"#ff7181":key==="healthScore"&&Number(p[key])<85?"#f2b66d":key==="healthScore"?"#c7f36b":"#75e4d0";
      x.fill();
    });
    const labels=[0,Math.floor((points.length-1)/2),points.length-1].filter((v,i,a)=>a.indexOf(v)===i);
    x.fillStyle="#8d9aa2";x.textAlign="center";
    labels.forEach(i=>x.fillText(shortTime(points[i].timestamp),xAt(i),h-8));
    $(emptyMessageId).textContent="Showing " + points.length.toLocaleString() + " recorded samples.";
  }

  function drawAll() {
    drawPlayers();
    drawMetricChart("latencyHistoryChart","latencyMs",null,"latencyChartMessage");
    drawMetricChart("healthHistoryChart","healthScore",100,"healthChartMessage");
  }

  async function load(nextRange = range) {
    range = nextRange;
    document.querySelectorAll("[data-range]").forEach(button => button.classList.toggle("active", button.dataset.range === range));
    $("chartMessage").textContent = "Loading historical samples…";
    try {
      const response = await fetch("/api/history?range=" + encodeURIComponent(range), {cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load historical data");
      samples = Array.isArray(data.samples) ? data.samples : [];
      const summary = data.summary || {};
      $("peakPlaying").textContent = fmt(summary.peakPlaying);
      $("averagePlaying").textContent = fmt(summary.averagePlaying);
      $("peakConnected").textContent = fmt(summary.peakConnected);
      $("averageConnected").textContent = fmt(summary.averageConnected);
      $("successfulRate").textContent = summary.successfulCheckRate == null ? "—" : summary.successfulCheckRate.toFixed(1) + "%";
      $("operationalSamples").textContent = fmt(summary.operationalSamples);
      $("degradedSamples").textContent = fmt(summary.degradedSamples);
      $("outageSamples").textContent = fmt(summary.outageSamples);
      $("lastSample").textContent = dateTime(summary.lastSampleAt);
      $("sampleWindow").textContent = summary.firstSampleAt ? "From " + dateTime(summary.firstSampleAt) : "No sample window available.";
      $("dataCoverage").textContent = summary.sampleCount
        ? "Coverage: " + dateTime(summary.firstSampleAt) + " to " + dateTime(summary.lastSampleAt) + " · " + fmt(summary.sampleCount) + " recorded checks in this range."
        : "No monitoring samples are available for this range yet.";
      $("sampleCount").textContent = fmt(summary.sampleCount);
      $("averageLatency").textContent = ms(summary.averageLatency);
      $("p50Latency").textContent = ms(summary.p50Latency);
      $("p90Latency").textContent = ms(summary.p90Latency);
      $("p95Latency").textContent = ms(summary.p95Latency);
      $("p99Latency").textContent = ms(summary.p99Latency);
      $("minimumLatency").textContent = ms(summary.minimumLatency);
      $("maximumLatency").textContent = ms(summary.maximumLatency);
      $("latestHealthScore").textContent = score(summary.latestHealthScore);
      $("averageHealthScore").textContent = score(summary.averageHealthScore);
      $("healthScoreHeading").textContent = summary.latestHealthScore == null
        ? "Health score — / 100"
        : "Latest health score: " + Math.round(summary.latestHealthScore) + " / 100";
      $("chartMessage").textContent = samples.length
        ? "Showing " + samples.length.toLocaleString() + " real monitoring samples. Outage intervals are recorded separately."
        : "No historical samples yet. Samples will appear as the collector runs and visitors request live node stats.";
      drawAll();
    } catch (error) {
      samples = []; drawAll();
      $("chartMessage").textContent = error.message;
      ["peakPlaying","averagePlaying","peakConnected","averageConnected","successfulRate","operationalSamples","degradedSamples","outageSamples","sampleCount","lastSample","sampleWindow","dataCoverage","averageLatency","p50Latency","p90Latency","p95Latency","p99Latency","minimumLatency","maximumLatency","latestHealthScore","averageHealthScore"].forEach(id => $(id).textContent = "—");
      $("healthScoreHeading").textContent = "Health score — / 100";
    }
  }

  document.querySelectorAll("[data-range]").forEach(button => button.addEventListener("click", () => load(button.dataset.range)));
  new ResizeObserver(drawAll).observe(canvas);
  new ResizeObserver(drawAll).observe($("latencyHistoryChart"));
  new ResizeObserver(drawAll).observe($("healthHistoryChart"));
  async function loadIncidents() {
    const host = $("incidentList");
    if (!host) return;
    try {
      const response = await fetch("/api/incidents", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load incidents");
      host.replaceChildren();
      if (!data.incidents.length) { host.textContent = "No incidents recorded in the last 90 days."; return; }
      data.incidents.forEach(item => {
        const row = document.createElement("div"); row.className = "health-endpoint";
        const info = document.createElement("div"), title = document.createElement("strong"), detail = document.createElement("p");
        title.textContent = item.status === "resolved" ? "Resolved incident" : "Active " + item.severity + " incident";
        detail.textContent = item.reason + " · Started " + dateTime(item.startedAt);
        const meta = document.createElement("strong");
        meta.textContent = item.resolvedAt ? "Duration: " + ms(item.durationMs) : "Ongoing · " + ms(Date.now() - item.startedAt);
        info.append(title, detail); row.append(info, meta); host.append(row);
      });
    } catch (error) { host.textContent = error.message; }
  }
  loadIncidents();
  load();
})();