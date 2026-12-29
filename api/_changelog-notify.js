"use strict";
const crypto = require("crypto");
const { command } = require("./_store");

const SUBSCRIBERS_KEY = "vl:changelog:subscribers";
const LOCK_KEY = "vl:changelog:dispatch-lock";
const STATS_KEY = "vl:changelog:delivery:stats";
const EVENTS_KEY = "vl:changelog:delivery:events";
const feedId = entry => crypto.createHash("sha256").update([
  entry.date || "", entry.version || "", entry.title || ""
].join("|")).digest("hex");

async function recordDelivery(status, httpStatus, subscriberKey) {
  const event = {
    status,
    httpStatus: httpStatus || null,
    subscriber: String(subscriberKey || "").slice(0, 12),
    at: new Date().toISOString()
  };
  const field = status.replace(/[^a-z_]/g, "_");
  await command("HINCRBY", STATS_KEY, field, 1);
  await command("LPUSH", EVENTS_KEY, JSON.stringify(event));
  await command("LTRIM", EVENTS_KEY, "0", "99");
}

async function sendAdminSummary(counts, entryCount) {
  const webhook = process.env.ADMIN_DISCORD_WEBHOOK_URL;
  if (!webhook) return;
  try {
    const url = new URL(webhook);
    if (url.protocol !== "https:" || !["discord.com", "discordapp.com"].includes(url.hostname.toLowerCase()) ||
        !/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(url.pathname)) return;
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [{
          title: "📬 Webhook delivery report",
          description: "Changelog notification delivery summary for FreeLavalinkVinster.",
          color: counts.failed || counts.rate_limited ? 0xF59E0B : 0x65DFCF,
          fields: [
            { name: "✅ Delivered", value: String(counts.delivered), inline: true },
            { name: "❌ Failed", value: String(counts.failed), inline: true },
            { name: "⏳ Rate limited", value: String(counts.rate_limited), inline: true },
            { name: "🧹 Inactive webhooks removed", value: String(counts.disabled), inline: true },
            { name: "Successful notification deliveries", value: String(entryCount), inline: true }
          ],
          footer: { text: "FreeLavalinkVinster • Private monitoring" },
          timestamp: new Date().toISOString()
        }],
        allowed_mentions: { parse: [] }
      }),
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) {
    console.error("Admin delivery report failed:", error.message);
  }
}

async function notifyNewEntries(entries) {
  if (!Array.isArray(entries) || !entries.length) return;
  const lock = await command("SET", LOCK_KEY, String(Date.now()), "NX", "EX", "45");
  if (lock !== "OK") return;
  const counts = { delivered: 0, failed: 0, rate_limited: 0, disabled: 0 };
  let processedEntries = 0;
  try {
    const raw = await command("HGETALL", SUBSCRIBERS_KEY);
    if (!Array.isArray(raw) || raw.length < 2) return;
    const newestId = feedId(entries[0]);
    const subscribers = [];
    for (let i = 0; i + 1 < raw.length; i += 2) {
      try { subscribers.push({ key: raw[i], data: JSON.parse(raw[i + 1]) }); } catch {}
    }
    await Promise.all(subscribers.map(async subscriber => {
      const { key, data } = subscriber;
      if (!data || typeof data.url !== "string") return;
      const previousIndex = entries.findIndex(item => feedId(item) === data.lastId);
      if (previousIndex === 0) return;
      // If the stored marker is no longer in the feed, deliver only the newest entry.
      // This lets existing subscribers receive a fresh announcement after an older test entry is removed.
      const pending = previousIndex < 0 ? [entries[0]] : entries.slice(0, previousIndex).reverse();
      for (const entry of pending) {
        const category = String(entry.category || "Project update").slice(0, 80);
        const palette = {
          "Service Incident": 0xEF4444, "Maintenance": 0xF59E0B,
          "Feature": 0xC7F36B, "Improvement": 0x65DFCF,
          "Fix": 0xF97316, "Security": 0xA78BFA, "General": 0x60A5FA
        };
        const changes = Array.isArray(entry.changes) ? entry.changes.slice(0, 5).map(group => {
          const items = Array.isArray(group.items) ? group.items.slice(0, 5).map(item => "• " + String(item).slice(0, 180)).join("\\n") : "";
          return items ? "**" + String(group.label || "Details").slice(0, 80) + "**\\n" + items : "";
        }).filter(Boolean).join("\\n\\n") : "";
        const embed = {
          author: { name: "FreeLavalinkVinster • Project updates" },
          title: String(entry.title || "Project update").slice(0, 256),
          url: "https://freelavalinkvinster.in/changelog",
          description: String(entry.description || "A new project update has been published.").slice(0, 1800),
          color: palette[category] || 0x65DFCF,
          fields: [
            { name: "📌 Category", value: category, inline: true },
            { name: "🏷️ Version", value: String(entry.version || "Update").slice(0, 80), inline: true },
            ...(changes ? [{ name: "What's changed", value: changes.slice(0, 1000), inline: false }] : [])
          ],
          footer: { text: "FreeLavalinkVinster • Changelog & announcements" },
          timestamp: new Date(String(entry.date || new Date().toISOString()) + "T12:00:00.000Z").toISOString()
        };
        try {
          const response = await fetch(data.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }),
            signal: AbortSignal.timeout(8000)
          });
          if (response.status === 401 || response.status === 403 || response.status === 404) {
            counts.disabled++;
            await recordDelivery("disabled", response.status, key);
            await command("HDEL", SUBSCRIBERS_KEY, key);
            return;
          }
          if (response.status === 429) {
            counts.rate_limited++;
            counts.failed++;
            await recordDelivery("rate_limited", response.status, key);
            return;
          }
          if (!response.ok) {
            counts.failed++;
            await recordDelivery("failed", response.status, key);
            console.error("Changelog webhook delivery failed with HTTP", response.status);
            return;
          }
          counts.delivered++;
          processedEntries++;
          await recordDelivery("delivered", response.status, key);
          data.lastId = feedId(entry);
          await command("HSET", SUBSCRIBERS_KEY, key, JSON.stringify(data));
        } catch (error) {
          counts.failed++;
          await recordDelivery("failed", 0, key).catch(() => {});
          console.error("Changelog webhook delivery failed:", error.message);
          return;
        }
      }
    }));
    if (Object.values(counts).some(value => value > 0)) {
      await sendAdminSummary(counts, processedEntries);
    }
  } finally {
    await command("DEL", LOCK_KEY).catch(() => {});
  }
}

module.exports = { notifyNewEntries, feedId };
