(()=>{
  const $ = id => document.getElementById(id);
  const canvas = $("historyChart");
  const ctx = canvas.getContext("2d");
  let range = "24h";
  let samples = [];
  const fmt = value => Number(value || 0).toLocaleString();
  const dateTime = value => value ? new Date(value).toLocaleString() : "—";
  const shortTime = (timestamp) => {
    const date = new Date(timestamp);
    return range === "24h"
      ? date.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})
      : date.toLocaleDateString([], {month:"short", day:"numeric"});
  };

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (!width || !height) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const valid = samples.filter(s => Number.isFinite(s.players) && Number.isFinite(s.playingPlayers));
    if (!valid.length) return;
    const pad = {left:34, right:12, top:14, bottom:30};
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const max = Math.max(5, ...valid.map(s => Math.max(s.players, s.playingPlayers)));
    ctx.font = "11px Space Grotesk, sans-serif";
    ctx.fillStyle = "#8d9aa2";
    ctx.strokeStyle = "rgba(141,154,162,.16)";
    ctx.lineWidth = 1;

    for (let tick = 0; tick <= 4; tick++) {
      const y = pad.top + plotH * tick / 4;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(width-pad.right, y); ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round(max * (4-tick) / 4)), pad.left-8, y+4);
    }

    const xAt = i => pad.left + (valid.length <= 1 ? plotW/2 : plotW * i/(valid.length-1));
    const yAt = value => pad.top + plotH * (1 - value/max);
    const line = (key, color) => {
      ctx.beginPath();
      valid.forEach((sample, i) => i ? ctx.lineTo(xAt(i), yAt(sample[key])) : ctx.moveTo(xAt(i), yAt(sample[key])));
      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.stroke();
      // Markers keep a single sample visible before a line can form.
      valid.forEach((sample, i) => {
        ctx.beginPath();
        ctx.arc(xAt(i), yAt(sample[key]), valid.length === 1 ? 5 : 3, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#101722";
        ctx.stroke();
      });
    };
    line("players", "#75e4d0");
    line("playingPlayers", "#c4f36b");
    const labels = [0, Math.floor((valid.length-1)/2), valid.length-1].filter((v,i,a)=>a.indexOf(v)===i);
    ctx.fillStyle = "#8d9aa2"; ctx.textAlign = "center";
    labels.forEach(i => ctx.fillText(shortTime(valid[i].timestamp), xAt(i), height-8));
  }

  async function load(nextRange = range) {
    range = nextRange;
    document.querySelectorAll("[data-range]").forEach(button => button.classList.toggle("active", button.dataset.range === range));
    $("chartMessage").textContent = "Loading historical samples…";
    try {
      const response = await fetch("/api/history?range=" + encodeURIComponent(range), {cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load historical data");
      samples = data.samples || [];
      $("peakPlaying").textContent = fmt(data.summary.peakPlaying);
      $("averagePlaying").textContent = fmt(data.summary.averagePlaying);
      $("peakConnected").textContent = fmt(data.summary.peakConnected);
      $("averageConnected").textContent = fmt(data.summary.averageConnected);
      $("successfulRate").textContent = data.summary.successfulCheckRate == null ? "—" : data.summary.successfulCheckRate.toFixed(1) + "%";
      $("operationalSamples").textContent = fmt(data.summary.operationalSamples);
      $("degradedSamples").textContent = fmt(data.summary.degradedSamples);
      $("outageSamples").textContent = fmt(data.summary.outageSamples);
      $("lastSample").textContent = dateTime(data.summary.lastSampleAt);
      $("sampleWindow").textContent = data.summary.firstSampleAt ? "From " + dateTime(data.summary.firstSampleAt) : "No sample window available.";
      $("dataCoverage").textContent = data.summary.sampleCount ? `Coverage: ${dateTime(data.summary.firstSampleAt)} to ${dateTime(data.summary.lastSampleAt)} · ${fmt(data.summary.sampleCount)} recorded checks in this range.` : "No monitoring samples are available for this range yet.";
      $("sampleCount").textContent = fmt(data.summary.sampleCount);
      $("chartMessage").textContent = samples.length
        ? "Showing " + samples.length.toLocaleString() + " real monitoring samples. Outage intervals are recorded separately."
        : "No historical samples yet. Data will appear after the monitor has been configured and its first scheduled run completes.";
      draw();
    } catch (error) {
      samples = [];
      draw();
      $("chartMessage").textContent = error.message;
      ["peakPlaying","averagePlaying","peakConnected","averageConnected","successfulRate","operationalSamples","degradedSamples","outageSamples","sampleCount","lastSample","sampleWindow","dataCoverage"].forEach(id => $(id).textContent = "—");
    }
  }

  document.querySelectorAll("[data-range]").forEach(button => button.addEventListener("click", () => load(button.dataset.range)));
  new ResizeObserver(draw).observe(canvas);
  load();
})();