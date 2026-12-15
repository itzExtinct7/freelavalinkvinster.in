const {
  HISTORY_KEY, LAST_KEY, configured, command
} = require("./_store");

const REST = (process.env.LAVALINK_REST_URL || "https://freelavalinkvinster.in").replace(/\/+$/, "");
const STATS_URL = process.env.LAVALINK_STATS_URL || REST + "/v4/stats";
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

async function getStats() {
  if (!process.env.LAVALINK_PASSWORD) throw new Error("LAVALINK_PASSWORD is not configured");
  const response = await fetch(STATS_URL, {
    headers: { Authorization: process.env.LAVALINK_PASSWORD, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new Error("Lavalink returned HTTP " + response.status);
  return response.json();
}

function parseLast(raw) {
  if (!raw) return null;
  try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== "Bearer " + secret) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  if (!configured()) {
    return res.status(503).json({ error: "Analytics storage is not configured" });
  }

  // Vercel Cron sends a normal GET with Authorization; it does not send CloudEvents IDs.
  // Use the UTC day as the idempotency key for the Hobby daily schedule.
  const now = Date.now();
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const claimed = await command("SET", "vl:schedule:run:" + dayKey, "1", "NX", "EX", "172800");
  if (claimed !== "OK") return res.status(200).json({ ok: true, duplicate: true });
  const previous = parseLast(await command("GET", LAST_KEY));

  let stats;
  let upstreamError = null;
  try {
    stats = await getStats();
  } catch (error) {
    upstreamError = error;
  }

  if (upstreamError) {
    const message = String(upstreamError.message || "Unknown upstream error").slice(0, 300);
    console.error("Lavalink check failed:", message);

    await command("ZADD", HISTORY_KEY, String(now), JSON.stringify({
      timestamp: now,
      status: "outage",
      players: null,
      playingPlayers: null,
    }));
    await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - RETENTION_MS));
    await command("SET", LAST_KEY, JSON.stringify({
      status: "outage",
      online: false,
      seenOnline: Boolean(previous && previous.seenOnline),
      timestamp: now
    }));
    const obsLock = await command("SET", "vl:obs:lock:" + Math.floor(now / 60000), "1", "NX", "EX", "120");
    if (obsLock === "OK") {
      const obsLast = parseLast(await command("GET", "vl:obs:last"));
      await command("ZADD", "vl:obs:samples", String(now), JSON.stringify({ timestamp: now, players: null, playingPlayers: null, status: "outage" }));
      await command("ZREMRANGEBYSCORE", "vl:obs:samples", "-inf", String(now - RETENTION_MS));
      if (!obsLast || obsLast.status !== "outage") await command("ZADD", "vl:obs:events", String(now), JSON.stringify({ timestamp: now, message: "Node went offline" }));
      await command("SET", "vl:obs:last", JSON.stringify({ status: "outage", players: null, playingPlayers: null, busyAt: Number(obsLast && obsLast.busyAt) || 0, timestamp: now }));
    }
    return res.status(200).json({ ok: false, status: "outage", recorded: true });
  }

  try {
    const cpu = stats.cpu || {};
    const systemLoad = Number(cpu.systemLoad);
    const lavalinkLoad = Number(cpu.lavalinkLoad);
    const loadKnown = Number.isFinite(systemLoad) && Number.isFinite(lavalinkLoad);
    const highLoad = loadKnown && (systemLoad >= 0.85 || lavalinkLoad >= 0.85);
    const sample = {
      timestamp: now,
      status: highLoad ? "degraded" : "operational",
      players: Number(stats.players) || 0,
      playingPlayers: Number(stats.playingPlayers) || 0,
    };

    await command("ZADD", HISTORY_KEY, String(now), JSON.stringify(sample));
    await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - RETENTION_MS));

    await command("SET", LAST_KEY, JSON.stringify({
      status: sample.status,
      online: true,
      seenOnline: true,
      timestamp: now
    }));
    const obsLock = await command("SET", "vl:obs:lock:" + Math.floor(now / 60000), "1", "NX", "EX", "120");
    if (obsLock === "OK") {
      const obsLast = parseLast(await command("GET", "vl:obs:last"));
      await command("ZADD", "vl:obs:samples", String(now), JSON.stringify(sample));
      await command("ZREMRANGEBYSCORE", "vl:obs:samples", "-inf", String(now - RETENTION_MS));
      if (obsLast) {
        if (obsLast.status !== sample.status) await command("ZADD", "vl:obs:events", String(now), JSON.stringify({ timestamp: now, message: sample.status === "operational" ? "Node is back online" : "Node is degraded" }));
        if (Number.isFinite(obsLast.playingPlayers) && Math.abs(sample.playingPlayers - obsLast.playingPlayers) >= Math.max(3, Math.round(obsLast.playingPlayers * 0.25))) {
          await command("ZADD", "vl:obs:events", String(now), JSON.stringify({ timestamp: now, message: "Playing players " + (sample.playingPlayers > obsLast.playingPlayers ? "rose" : "fell") + " from " + obsLast.playingPlayers + " to " + sample.playingPlayers }));
        }
      }
      const busyAt = sample.playingPlayers > 0 ? now : Number(obsLast && obsLast.busyAt) || 0;
      await command("SET", "vl:obs:last", JSON.stringify({ ...sample, busyAt }));
      await command("ZREMRANGEBYSCORE", "vl:obs:events", "-inf", String(now - RETENTION_MS));
    }

    return res.status(200).json({ ok: true, sample, stored: true });
  } catch (error) {
    console.error("Monitoring storage or processing failed:", error.message);
    return res.status(502).json({ error: "Could not persist monitoring sample" });
  }
};
