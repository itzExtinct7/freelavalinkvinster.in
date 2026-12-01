const {
  HISTORY_KEY, LAST_KEY, configured, command, addIncident, notifyDiscord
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

async function recordIncident(entry) {
  await addIncident(entry);
  try { await notifyDiscord(entry); }
  catch (error) { console.error("Discord notification failed:", error.message); }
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

  const executionId = String(req.headers["ce-id"] || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
  if (executionId) {
    const claimed = await command("SET", "vl:schedule:run:" + executionId, "1", "NX", "EX", "86400");
    if (claimed !== "OK") return res.status(200).json({ ok: true, duplicate: true });
  }

  const scheduledAt = Date.parse(req.headers["ce-vssscheduledat"] || "");
  const now = Number.isFinite(scheduledAt) ? scheduledAt : Date.now();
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

    if (previous && previous.online === true) {
      await recordIncident({
        id: "outage-" + now,
        timestamp: now,
        title: "Node connection issue detected",
        message: "The Lavalink statistics endpoint could not be reached: " + message,
        status: "investigating",
        impact: "major",
        source: "monitor"
      });
    }

    await command("ZADD", HISTORY_KEY, String(now), JSON.stringify({
      timestamp: now,
      status: "outage",
      players: null,
      playingPlayers: null,
      systemLoad: null,
      lavalinkLoad: null,
      memoryUsed: null,
      memoryReservable: null
    }));
    await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - RETENTION_MS));
    await command("SET", LAST_KEY, JSON.stringify({
      status: "outage",
      online: false,
      seenOnline: Boolean(previous && previous.seenOnline),
      timestamp: now
    }));
    return res.status(200).json({ ok: false, status: "outage", recorded: true });
  }

  try {
    const cpu = stats.cpu || {};
    const memory = stats.memory || {};
    const systemLoad = Number(cpu.systemLoad);
    const lavalinkLoad = Number(cpu.lavalinkLoad);
    const loadKnown = Number.isFinite(systemLoad) && Number.isFinite(lavalinkLoad);
    const highLoad = loadKnown && (systemLoad >= 0.85 || lavalinkLoad >= 0.85);
    const sample = {
      timestamp: now,
      status: highLoad ? "degraded" : "operational",
      players: Number(stats.players) || 0,
      playingPlayers: Number(stats.playingPlayers) || 0,
      systemLoad: loadKnown ? systemLoad : null,
      lavalinkLoad: loadKnown ? lavalinkLoad : null,
      memoryUsed: Number(memory.used) || 0,
      memoryReservable: Number(memory.reservable) || 0
    };

    await command("ZADD", HISTORY_KEY, String(now), JSON.stringify(sample));
    await command("ZREMRANGEBYSCORE", HISTORY_KEY, "-inf", String(now - RETENTION_MS));

    if (previous && previous.online === false && previous.seenOnline === true) {
      await recordIncident({
        id: "recovered-" + now,
        timestamp: now,
        title: "Node connection restored",
        message: "The Lavalink statistics endpoint is responding again.",
        status: "resolved",
        impact: "major",
        source: "monitor"
      });
    }

    if (highLoad) {
      const lastAlert = Number(await command("GET", "vl:alerts:high-load")) || 0;
      if (now - lastAlert >= 60 * 60 * 1000) {
        const entry = {
          id: "load-" + now,
          timestamp: now,
          title: "High resource load detected",
          message: "Lavalink process load is " + Math.round(sample.lavalinkLoad * 100) +
            "% and system load is " + Math.round(sample.systemLoad * 100) +
            "%. This alert is rate-limited to once per hour.",
          status: "monitoring",
          impact: "minor",
          source: "monitor"
        };
        await recordIncident(entry);
        await command("SET", "vl:alerts:high-load", String(now));
      }
    } else if (loadKnown && previous && previous.status === "degraded") {
      await recordIncident({
        id: "load-resolved-" + now,
        timestamp: now,
        title: "Resource load back to normal",
        message: "Lavalink and system CPU usage have returned below the high-load threshold.",
        status: "resolved",
        impact: "minor",
        source: "monitor"
      });
    }

    await command("SET", LAST_KEY, JSON.stringify({
      status: sample.status,
      online: true,
      seenOnline: true,
      timestamp: now
    }));

    return res.status(200).json({ ok: true, sample, stored: true });
  } catch (error) {
    console.error("Monitoring storage or processing failed:", error.message);
    return res.status(502).json({ error: "Could not persist monitoring sample" });
  }
};
