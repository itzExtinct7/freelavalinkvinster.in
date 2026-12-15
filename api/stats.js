const { configured, command } = require("./_store");

async function recordObservation(players, playing, status) {
  if (!configured()) return;
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const lock = await command("SET", "vl:obs:lock:" + minute, "1", "NX", "EX", "120");
  if (lock !== "OK") return;
  const sampleKey = "vl:obs:samples";
  const eventKey = "vl:obs:events";
  const lastKey = "vl:obs:last";
  let previous = null;
  try { previous = JSON.parse(await command("GET", lastKey) || "null"); } catch {}
  const sample = { timestamp: now, players, playingPlayers: playing, status };
  await command("ZADD", sampleKey, String(now), JSON.stringify(sample));
  await command("ZREMRANGEBYSCORE", sampleKey, "-inf", String(now - 30 * 86400000));
  const addEvent = async message => command("ZADD", eventKey, String(now), JSON.stringify({ timestamp: now, message }));
  if (previous) {
    if (previous.status !== status) await addEvent(status === "operational" ? "Node is back online" : status === "outage" ? "Node went offline" : "Node is degraded");
    if (status === "operational" && Number.isFinite(previous.playingPlayers) && Math.abs(playing - previous.playingPlayers) >= Math.max(3, Math.round(previous.playingPlayers * 0.25))) {
      await addEvent("Playing players " + (playing > previous.playingPlayers ? "rose" : "fell") + " from " + previous.playingPlayers + " to " + playing);
    }
  }
  const last = { ...sample, busyAt: playing > 0 ? now : Number(previous && previous.busyAt) || 0 };
  await command("SET", lastKey, JSON.stringify(last));
  await command("ZREMRANGEBYSCORE", eventKey, "-inf", String(now - 30 * 86400000));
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
    const [stats, info] = await Promise.all([
      getJson(STATS_URL, 6000),
      getJson(`${REST}/v4/info`, 6000).catch(() => null) // node info is optional
    ]);

    const totalPlayers = Number(stats.players) || 0;
    try { await recordObservation(totalPlayers, Number(stats.playingPlayers) || 0, "operational"); }
    catch (storageError) { console.error("Observability sample failed:", storageError.message); }
    return res.setHeader("Cache-Control", "public, max-age=0, s-maxage=4, stale-while-revalidate=10"),
      res.status(200).json({
        // Lavalink v4's players count is the number of active player instances on this node.
        // Expose it as totalConnections for dashboards that want a connected-player count.
        totalConnections: totalPlayers,
        totalPlayers,
        players: totalPlayers,
        playingPlayers: Number(stats.playingPlayers) || 0,
        uptime: stats.uptime,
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
          await command("ZADD", "vl:obs:samples", String(now), JSON.stringify({ timestamp: now, players: null, playingPlayers: null, status: "outage" }));
          await command("ZREMRANGEBYSCORE", "vl:obs:samples", "-inf", String(now - 30 * 86400000));
          if (!last || last.status !== "outage") await command("ZADD", "vl:obs:events", String(now), JSON.stringify({ timestamp: now, message: "Node went offline" }));
          await command("SET", "vl:obs:last", JSON.stringify({ status: "outage", players: null, playingPlayers: null, busyAt: Number(last && last.busyAt) || 0, timestamp: now }));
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
