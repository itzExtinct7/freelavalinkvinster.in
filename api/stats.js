const { HISTORY_KEY, configured, command } = require("./_store");
const { calculateHealthScore, statusForScore } = require("./_health");
const { updateIncident } = require("./_incidents");

async function recordObservation(stats, latencyMs) {
  if (!configured()) return;
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const lock = await command("SET", "vl:obs:lock:" + minute, "1", "NX", "EX", "120");
  if (lock !== "OK") return;

  const players = Number(stats.players) || 0;
  const playing = Number(stats.playingPlayers) || 0;
  const cpu = stats.cpu || {};
  const frameStats = stats.frameStats || {};
  const systemLoad = Number(cpu.systemLoad);
  const lavalinkLoad = Number(cpu.lavalinkLoad);
  const frameDeficit = Number(frameStats.deficit);
  const healthScore = calculateHealthScore(stats, latencyMs);
  const status = statusForScore(healthScore);
  const active = {
    highCpu: (Number.isFinite(systemLoad) && systemLoad >= 0.85) || (Number.isFinite(lavalinkLoad) && lavalinkLoad >= 0.85),
    frameDeficit: Number.isFinite(frameDeficit) && frameDeficit > 0,
    highLatency: Number.isFinite(latencyMs) && latencyMs >= 1000
  };
  const sample = {
    timestamp: now, players, playingPlayers: playing, status, healthScore,
    latencyMs: Number.isFinite(latencyMs) ? latencyMs : null
  };
  const sampleKey = "vl:obs:samples", eventKey = "vl:obs:events", lastKey = "vl:obs:last";
  let previous = null;
  try { previous = JSON.parse(await command("GET", lastKey) || "null"); } catch {}
  const addEvent = async (message, severity = "info") =>
    command("ZADD", eventKey, String(now), JSON.stringify({ timestamp: now, message, severity }));
  const labels = {
    highCpu: "High CPU load detected",
    frameDeficit: "Audio frame deficits detected",
    highLatency: "High Lavalink response latency detected"
  };
  for (const key of Object.keys(active)) {
    const wasActive = Boolean(previous && previous.active && previous.active[key]);
    if (active[key] && !wasActive) await addEvent(labels[key], "warning");
    if (!active[key] && wasActive) await addEvent(labels[key].replace(" detected", " recovered"), "success");
  }
  if (previous) {
    if (previous.status === "outage") await addEvent("Node recovered and is back online", "success");
    if (Number.isFinite(previous.playingPlayers) && Math.abs(playing - previous.playingPlayers) >= Math.max(3, Math.round(previous.playingPlayers * 0.25))) {
      await addEvent("Playing players " + (playing > previous.playingPlayers ? "rose" : "fell") + " from " + previous.playingPlayers + " to " + playing);
    }
    if (Number.isFinite(previous.healthScore) && Math.abs(healthScore - previous.healthScore) >= 15) {
      await addEvent("Node health score changed from " + previous.healthScore + " to " + healthScore, healthScore < previous.healthScore ? "warning" : "success");
    }
  }
  await command("ZADD", sampleKey, String(now), JSON.stringify(sample));
  await command("ZREMRANGEBYSCORE", sampleKey, "-inf", String(now - 30 * 86400000));
  await command("ZREMRANGEBYRANK", sampleKey, "0", "-10001");
  // Keep the public analytics history in step with the shared observability samples.
  await command("ZADD", HISTORY_KEY, String(now), JSON.stringify(sample));
  await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - 90 * 86400000));
  await command("ZREMRANGEBYRANK", HISTORY_KEY, "0", "-10001");
  const busyAt = playing > 0 ? now : Number(previous && previous.busyAt) || 0;
  await command("SET", lastKey, JSON.stringify({ ...sample, busyAt, active }));
  await command("ZREMRANGEBYSCORE", eventKey, "-inf", String(now - 30 * 86400000));
  await command("ZREMRANGEBYRANK", eventKey, "0", "-2001");
}

// GET /api/stats — public Lavalink v4 statistics plus node info (version, sources, plugins).
// The password never leaves this function. Successful responses are edge-cached for a few
// seconds so many open dashboards cause only a handful of requests to the node.
const REST = (process.env.LAVALINK_REST_URL || "https://freelavalinkvinster.in").replace(/\/+$/, "");
const STATS_URL = process.env.LAVALINK_STATS_URL || `${REST}/v4/stats`; // legacy override still honoured

async function getJson(url, ms) {
  const r = await fetch(url, {
    headers: { Authorization: process.env.LAVALINK_PASSWORD, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(ms)
  });
  if (!r.ok) {
    const err = new Error(`HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!process.env.LAVALINK_PASSWORD) {
    return res.status(500).json({ error: "LAVALINK_PASSWORD environment variable is missing" });
  }

  try {
    const statsStarted = Date.now();
    const statsRequest = getJson(STATS_URL, 6000).then(value => ({
      value,
      latencyMs: Date.now() - statsStarted
    }));
    const [statsResult, info] = await Promise.all([
      statsRequest,
      getJson(`${REST}/v4/info`, 6000).catch(() => null) // node info is optional
    ]);
    const stats = statsResult.value;
    const statsLatency = statsResult.latencyMs;
    const healthScore = calculateHealthScore(stats, statsLatency);
    const healthStatus = statusForScore(healthScore);

    const totalPlayers = Number(stats.players) || 0;
    try { await updateIncident(healthStatus, healthStatus === "degraded" ? "Node health score " + healthScore + "/100" : null); } catch (incidentError) { console.error("Incident update failed:", incidentError.message); }
    try { await recordObservation(stats, statsLatency); }
    catch (storageError) { console.error("Observability sample failed:", storageError.message); }
    return res.setHeader("Cache-Control", "public, max-age=0, s-maxage=4, stale-while-revalidate=10"),
      res.status(200).json({
        // Lavalink v4's players count is the number of active player instances on this node.
        totalConnections: totalPlayers,
        totalPlayers,
        players: totalPlayers,
        playingPlayers: Number(stats.playingPlayers) || 0,
        uptime: stats.uptime,
        latencyMs: statsLatency,
        healthScore,
        healthStatus,
        cpu: stats.cpu ?? null,
        memory: stats.memory ?? null,
        frameStats: stats.frameStats ?? null,
        node: info ? {
          version: (info.version && info.version.semver) || null,
          jvm: info.jvm || null,
          lavaplayer: info.lavaplayer || null,
          sources: Array.isArray(info.sourceManagers) ? info.sourceManagers.map(String) : [],
          plugins: Array.isArray(info.plugins) ? info.plugins.map((p) => ({ name: String(p.name), version: String(p.version) })) : []
        } : null
      });
  } catch (error) {
    console.error("Lavalink stats request failed:", error.message);
    try {
      if (configured()) {
        const now = Date.now(), minute = Math.floor(now / 60000);
        const lock = await command("SET", "vl:obs:lock:" + minute, "1", "NX", "EX", "120");
        if (lock === "OK") {
          const last = JSON.parse(await command("GET", "vl:obs:last") || "null");
          const outageSample = { timestamp: now, players: null, playingPlayers: null, status: "outage", healthScore: 0, latencyMs: null };
          try { await updateIncident("outage", "Lavalink stats endpoint unreachable", now); } catch (incidentError) { console.error("Incident update failed:", incidentError.message); }
          await command("ZADD", "vl:obs:samples", String(now), JSON.stringify(outageSample));
          await command("ZREMRANGEBYSCORE", "vl:obs:samples", "-inf", String(now - 30 * 86400000));
          await command("ZREMRANGEBYRANK", "vl:obs:samples", "0", "-10001");
          await command("ZADD", HISTORY_KEY, String(now), JSON.stringify(outageSample));
          await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - 90 * 86400000));
          await command("ZREMRANGEBYRANK", HISTORY_KEY, "0", "-10001");
          if (!last || last.status !== "outage") await command("ZADD", "vl:obs:events", String(now), JSON.stringify({ timestamp: now, message: "Node went offline", severity: "warning" }));
          await command("ZREMRANGEBYRANK", "vl:obs:events", "0", "-2001");
          await command("SET", "vl:obs:last", JSON.stringify({ ...outageSample, busyAt: Number(last && last.busyAt) || 0 }));
        }
      }
    } catch (storageError) { console.error("Observability outage record failed:", storageError.message); }
    if (error.status) {
      return res.status(error.status === 401 ? 502 : error.status).json({
        error: "Lavalink upstream rejected the request",
        upstreamStatus: error.status
      });
    }
    const reason = error.name === "TimeoutError" ? "timeout" : (error.cause && (error.cause.code || (error.cause.errors && error.cause.errors[0] && error.cause.errors[0].code))) || "network error";
    return res.status(502).json({ error: "Could not reach the Lavalink upstream endpoint", reason });
  }
};
