"use strict";
const { configured, command } = require("./_store");
const KEY = "vl:incident:active";
const HISTORY = "vl:incidents";
const RETENTION_MS = 90 * 86400000;

async function notify(message, severity) {
  const hook = process.env.DISCORD_ALERT_WEBHOOK_URL;
  if (!hook) return;
  try {
    await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Lavalink Node Monitor",
        allowed_mentions: { parse: [] },
        embeds: [{ title: "Lavalink node " + severity, description: message,
          color: severity === "recovered" ? 5763719 : severity === "degraded" ? 16753920 : 15548997,
          timestamp: new Date().toISOString() }]
      }),
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) { console.error("Discord alert failed:", error.message); }
}

async function updateIncident(status, reason, now = Date.now()) {
  if (!configured()) return;
  let active = null;
  try { active = JSON.parse(await command("GET", KEY) || "null"); } catch {}
  const unhealthy = status === "outage" || status === "degraded";
  if (unhealthy && !active) {
    active = { id: String(now), startedAt: now, status, severity: status, reason: reason || (status === "outage" ? "Node unreachable" : "Health score degraded") };
    await command("SET", KEY, JSON.stringify(active));
    await command("ZADD", HISTORY, String(now), JSON.stringify({ ...active, resolvedAt: null, durationMs: null }));
    await notify("Incident started: " + active.reason, status);
  } else if (unhealthy && active && active.status !== status) {
    active.status = status;
    active.severity = status;
    active.reason = reason || active.reason;
    await command("SET", KEY, JSON.stringify(active));
    await command("ZREMRANGEBYSCORE", HISTORY, String(active.startedAt), String(active.startedAt));
    await command("ZADD", HISTORY, String(active.startedAt), JSON.stringify({ ...active, resolvedAt: null, durationMs: null }));
    await notify("Incident severity changed: " + active.reason, status);
  } else if (!unhealthy && active) {
    const resolved = { ...active, resolvedAt: now, durationMs: Math.max(0, now - active.startedAt), status: "resolved" };
    await command("ZREMRANGEBYSCORE", HISTORY, String(active.startedAt), String(active.startedAt));
    await command("ZADD", HISTORY, String(active.startedAt), JSON.stringify(resolved));
    await command("DEL", KEY);
    await notify("Node recovered. Incident duration: " + Math.round(resolved.durationMs / 60000) + " minutes.", "recovered");
  }
  await command("ZREMRANGEBYSCORE", HISTORY, "-inf", String(now - RETENTION_MS));
}

module.exports = { updateIncident };
