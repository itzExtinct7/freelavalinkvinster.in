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
    const lines = [
      "📬 **FreeLavalinkVinster — Delivery report**",
      "Successful notification deliveries: " + entryCount,
      "Delivered: " + counts.delivered,
      "Failed: " + counts.failed,
      "Rate limited: " + counts.rate_limited,
      "Inactive webhooks removed: " + counts.disabled
    ];
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: lines.join("\n"), allowed_mentions: { parse: [] } }),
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
      if (previousIndex < 0) {
        data.lastId = newestId;
        await command("HSET", SUBSCRIBERS_KEY, key, JSON.stringify(data));
        return;
      }
      const pending = entries.slice(0, previousIndex).reverse();
      for (const entry of pending) {
        const lines = [
          "**FreeLavalinkVinster — New update**",
          "**" + String(entry.title || "Project update").slice(0, 180) + "**",
          entry.category ? "Category: " + String(entry.category).slice(0, 80) : "",
          entry.description ? String(entry.description).slice(0, 900) : "",
          "Published: " + String(entry.date || "Date not specified"),
          "Read more: https://freelavalinkvinster.in/changelog"
        ].filter(Boolean);
        try {
          const response = await fetch(data.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: lines.join("\n"), allowed_mentions: { parse: [] } }),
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
