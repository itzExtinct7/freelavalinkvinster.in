const {
  HISTORY_KEY, LAST_KEY, configured, command
} = require("./_store");
const { calculateHealthScore, statusForScore } = require("./_health");
const { updateIncident } = require("./_incidents");

const REST = (process.env.LAVALINK_REST_URL || "https://freelavalinkvinster.in").replace(/\/+$/, "");
const STATS_URL = process.env.LAVALINK_STATS_URL || REST + "/v4/stats";
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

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

  // Keep the daily Vercel Cron idempotent; live /api/stats requests add minute-level samples.
  const now = Date.now();
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const claimed = await command("SET", "vl:schedule:run:" + dayKey, "1", "NX", "EX", "172800");
  if (claimed !== "OK") return res.status(200).json({ ok: true, duplicate: true });
  const previous = parseLast(await command("GET", LAST_KEY));

  let stats;
  let latencyMs = null;
  let upstreamError = null;
  try {
    const started = Date.now();
    stats = await getStats();
    latencyMs = Date.now() - started;
  } catch (error) {
    upstreamError = error;
  }

  if (upstreamError) {
    const message = String(upstreamError.message || "Unknown upstream error").slice(0, 300);
    console.error("Lavalink check failed:", message);
    try { await updateIncident("outage", "Scheduled Lavalink check failed", now); } catch (incidentError) { console.error("Incident update failed:", incidentError.message); }
    const outageSample = {
      timestamp: now,
      status: "outage",
      players: null,
      playingPlayers: null,
      healthScore: 0,
      latencyMs: null
    };

    await command("ZADD", HISTORY_KEY, String(now), JSON.stringify(outageSample));
    await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - RETENTION_MS));
    await command("ZREMRANGEBYRANK", HISTORY_KEY, "0", "-10001");
    await command("SET", LAST_KEY, JSON.stringify({
      ...outageSample,
      online: false,
      seenOnline: Boolean(previous && previous.seenOnline)
    }));
    const obsLock = await command("SET", "vl:obs:lock:" + Math.floor(now / 60000), "1", "NX", "EX", "120");
    if (obsLock === "OK") {
      const obsLast = parseLast(await command("GET", "vl:obs:last"));
      await command("ZADD", "vl:obs:samples", String(now), JSON.stringify(outageSample));
      await command("ZREMRANGEBYSCORE", "vl:obs:samples", "-inf", String(now - RETENTION_MS));
      await command("ZREMRANGEBYRANK", "vl:obs:samples", "0", "-10001");
      if (!obsLast || obsLast.status !== "outage") await command("ZADD", "vl:obs:events", String(now), JSON.stringify({ timestamp: now, message: "Node went offline", severity: "warning" }));
      await command("SET", "vl:obs:last", JSON.stringify({
        ...outageSample,
        busyAt: Number(obsLast && obsLast.busyAt) || 0
      }));
    }
    return res.status(200).json({ ok: false, status: "outage", recorded: true });
  }

  try {
    const healthScore = calculateHealthScore(stats, latencyMs);
    const status = statusForScore(healthScore);
    try { await updateIncident(status, status === "degraded" ? "Scheduled health score " + healthScore + "/100" : null, now); } catch (incidentError) { console.error("Incident update failed:", incidentError.message); }
    const sample = {
      timestamp: now,
      status,
      healthScore,
      latencyMs,
      players: Number(stats.players) || 0,
      playingPlayers: Number(stats.playingPlayers) || 0
    };

    await command("ZADD", HISTORY_KEY, String(now), JSON.stringify(sample));
    await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - RETENTION_MS));

    await command("SET", LAST_KEY, JSON.stringify({
      ...sample,
      online: true,
      seenOnline: true
    }));
    const obsLock = await command("SET", "vl:obs:lock:" + Math.floor(now / 60000), "1", "NX", "EX", "120");
    if (obsLock === "OK") {
      const obsLast = parseLast(await command("GET", "vl:obs:last"));
      await command("ZADD", "vl:obs:samples", String(now), JSON.stringify(sample));
      await command("ZREMRANGEBYSCORE", "vl:obs:samples", "-inf", String(now - RETENTION_MS));
      if (obsLast) {
        if (obsLast.status !== sample.status) await command("ZADD", "vl:obs:events", String(now), JSON.stringify({
          timestamp: now,
          message: sample.status === "operational" ? "Node is back online" : "Node is degraded"
        }));
        if (Number.isFinite(obsLast.playingPlayers) && Math.abs(sample.playingPlayers - obsLast.playingPlayers) >= Math.max(3, Math.round(obsLast.playingPlayers * 0.25))) {
          await command("ZADD", "vl:obs:events", String(now), JSON.stringify({
            timestamp: now,
            message: "Playing players " + (sample.playingPlayers > obsLast.playingPlayers ? "rose" : "fell") + " from " + obsLast.playingPlayers + " to " + sample.playingPlayers
          }));
        }
      }
      const busyAt = sample.playingPlayers > 0 ? now : Number(obsLast && obsLast.busyAt) || 0;
      await command("SET", "vl:obs:last", JSON.stringify({ ...sample, busyAt }));
      await command("ZREMRANGEBYSCORE", "vl:obs:events", "-inf", String(now - RETENTION_MS));
      await command("ZREMRANGEBYRANK", "vl:obs:events", "0", "-2001");
    }

    return res.status(200).json({ ok: true, sample, stored: true });
  } catch (error) {
    console.error("Monitoring storage or processing failed:", error.message);
    return res.status(502).json({ error: "Could not persist monitoring sample" });
  }
};
