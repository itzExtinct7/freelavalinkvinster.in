const HISTORY_KEY = "vl:stats:history";
const INCIDENTS_KEY = "vl:incidents";
const LAST_KEY = "vl:node:last";

function configured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function command(...args) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Upstash Redis is not configured");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(7000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error || "Upstash request failed with HTTP " + response.status);
  }
  return payload.result;
}

async function addIncident(entry) {
  await command("LPUSH", INCIDENTS_KEY, JSON.stringify(entry));
  await command("LTRIM", INCIDENTS_KEY, "0", "99");
}

async function notifyDiscord(entry) {
  const webhook = process.env.DISCORD_WEBHOOK_URL;
  if (!webhook) return false;
  const title = String(entry.title || "Node update").slice(0, 180);
  const message = String(entry.message || "").slice(0, 1200);
  const labels = [entry.impact, entry.status].filter(Boolean).join(" · ");
  const response = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Vinster Lavalink Monitor",
      allowed_mentions: { parse: [] },
      embeds: [{
        title,
        description: message,
        color: entry.impact === "critical" || entry.status === "investigating" ? 0xff7181 : 0xc4f36b,
        fields: labels ? [{ name: "Impact / status", value: labels, inline: true }] : [],
        timestamp: new Date(entry.timestamp || Date.now()).toISOString(),
        footer: { text: "Vinster Lavalink status monitor" }
      }]
    }),
    signal: AbortSignal.timeout(7000)
  });
  if (!response.ok) throw new Error("Discord webhook returned HTTP " + response.status);
  return true;
}

module.exports = {
  HISTORY_KEY,
  INCIDENTS_KEY,
  LAST_KEY,
  configured,
  command,
  addIncident,
  notifyDiscord
};
