"use strict";
const crypto = require("crypto");
const { command } = require("./_store");

const SUBSCRIBERS_KEY = "vl:changelog:subscribers";
const LOCK_KEY = "vl:changelog:dispatch-lock";
const feedId = entry => crypto.createHash("sha256").update([
  entry.date || "", entry.version || "", entry.title || ""
].join("|")).digest("hex");

async function notifyNewEntries(entries) {
  if (!Array.isArray(entries) || !entries.length) return;
  const lock = await command("SET", LOCK_KEY, String(Date.now()), "NX", "EX", "45");
  if (lock !== "OK") return;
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
            await command("HDEL", SUBSCRIBERS_KEY, key);
            return;
          }
          if (!response.ok) {
            console.error("Changelog webhook delivery failed with HTTP", response.status);
            return;
          }
          data.lastId = feedId(entry);
          await command("HSET", SUBSCRIBERS_KEY, key, JSON.stringify(data));
        } catch (error) {
          console.error("Changelog webhook delivery failed:", error.message);
          return;
        }
      }
    }));
  } finally {
    await command("DEL", LOCK_KEY).catch(() => {});
  }
}

module.exports = { notifyNewEntries, feedId };
