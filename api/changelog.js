"use strict";
const crypto = require("crypto");
const { configured, command } = require("./_store");
const { notifyNewEntries, feedId } = require("./_changelog-notify");

// Publish release notes by adding new entries at the TOP of this array. Keep dates in ISO 8601 format.
const maintenance = [];
const entries = [
  {
    version: "COMMUNITY ANNOUNCEMENT",
    date: "2027-01-01",
    category: "Announcement",
    title: "Happy New Year 2027!",
    description: "A new year, new opportunities, and bigger goals ahead! The FreeLavalinkVinster team wishes every developer and community member a very Happy New Year. Thank you to everyone who supported the project, used our Lavalink nodes, shared feedback and helped us grow throughout 2026.",
    changes: [
      { label: "Looking ahead to 2027", items: ["Infrastructure improvements, with a focus on capacity and reliability", "Continued work towards more stable connections and fewer interruptions", "Better monitoring of node health and service availability", "Improvements to the developer experience and the way you use the service", "More features and refinements as the project continues to grow"] },
      { label: "A note to our community", items: ["These are goals for the year ahead, not completed upgrades or guaranteed delivery dates. We will share further details as plans progress.", "Your support, patience and feedback mean a lot to us. Thank you for being part of the FreeLavalinkVinster journey."] }
    ]
  },
  {
    version: "INFRASTRUCTURE UPDATE",
    date: "2026-12-30",
    category: "Infrastructure",
    title: "Planning an infrastructure upgrade for 3,000+ concurrent connections",
    description: "FreeLavalinkVinster is consistently seeing around 800–900 concurrent connections. That level of support is far beyond what we initially planned for, so we're preparing an infrastructure upgrade to give the service more room to grow and handle the demand more reliably.",
    changes: [
      { label: "Upgrade plans", items: ["Targeting support for 3,000+ concurrent connections", "Focused on improving capacity, stability and reliability", "This upgrade is in the planning stage; further details will be shared as plans progress"] },
      { label: "Thank you", items: ["Thank you to everyone using and supporting FreeLavalinkVinster. We genuinely appreciate the overwhelming support that has brought the project this far."] }
    ]
  },
  {
    version: "SERVICE UPDATE",
    date: "2026-12-29",
    category: "Service Update",
    title: "Lavalink node is back online and operating normally",
    description: "The Lavalink node is back online and currently working properly. Connections and playback requests can resume. Thank you for your patience during the earlier disruption.",
    changes: [
      { label: "Current status", items: ["Lavalink node is online", "The service is currently operating normally", "You can reconnect your music bot and resume playback"] },
      { label: "Note", items: ["If your bot is still showing an old connection error, reconnect it or restart its Lavalink client."] }
    ]
  },
  {
    version: "INCIDENT",
    date: "2026-12-29",
    category: "Service Incident",
    title: "Ongoing AWS infrastructure issue",
    description: "The service has been affected by an AWS-related infrastructure issue. The disruption began at approximately 7:04 AM India Standard Time (IST), which is 01:34 UTC / 01:34 GMT, and was still ongoing at 12:00 PM IST (06:30 UTC / 06:30 GMT). This is an upstream infrastructure issue outside our direct control, so we are unable to resolve it ourselves and must wait for the provider-side issue to be addressed.",
    changes: [
      { label: "Incident details", items: ["Started: 7:04 AM IST / 01:34 UTC (01:34 GMT)", "Still ongoing at 12:00 PM IST / 06:30 UTC (06:30 GMT)", "Cause: AWS infrastructure issue", "Resolution: Awaiting recovery of the affected AWS infrastructure"] }
    ]
  },
  {
    version: "PLUGIN UPDATE",
    date: "2026-12-29",
    category: "Feature",
    title: "LavaLyrics plugin added and updated",
    description: "The LavaLyrics plugin has been added and updated on the Lavalink node, giving compatible music bots a unified way to retrieve lyrics for tracks.",
    changes: [
      { label: "What this enables", items: ["Fetch lyrics for the track currently playing through the Lavalink lyrics API", "Return plain-text lyrics or timestamped lines when the configured lyrics providers supply them", "Support live, line-by-line lyrics events for compatible clients", "Use configured lyrics sources and provider plugins, with availability depending on the sources enabled on the node"] }
    ]
  },
  {
    version: "1.1.0",
    date: "2026-12-29",
    category: "Feature",
    title: "Status page and changelog",
    description: "A clearer way to follow service reliability and project updates.",
    changes: [
      { label: "Added", items: ["Public service status page with 30, 60 and 90-day sampled availability", "Incident history with start, recovery and duration details", "Monitoring history visualization and coverage information", "Public changelog and announcements page"] },
      { label: "Improved", items: ["Reuses existing monitoring history and incident records", "Keeps the existing private Vercel traffic dashboard and analytics endpoints"] }
    ]
  }
];

function send(res, status, data) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(data);
}
function validWebhook(value) {
  if (typeof value !== "string" || value.length > 500) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && (host === "discord.com" || host.endsWith(".discord.com") || host === "discordapp.com") &&
      url.port === "" && !url.username && !url.password && !url.search && !url.hash &&
      /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(url.pathname);
  } catch { return false; }
}
async function notifyAdmin(event, details) {
  const webhook = process.env.ADMIN_DISCORD_WEBHOOK_URL;
  if (!webhook || !validWebhook(webhook)) return;
  try {
    const count = Number(await command("HLEN", "vl:changelog:subscribers")) || 0;
    const timestamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }).format(new Date());
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [{
          title: "🔔 Webhook activity",
          description: "A subscription event occurred on FreeLavalinkVinster.",
          color: event.toLowerCase().includes("failed") ? 0xEF4444 : 0x65DFCF,
          fields: [
            { name: "Event", value: event, inline: true },
            { name: "Active subscriptions", value: String(count), inline: true },
            ...(details ? [{ name: "Details", value: details.slice(0, 500) }] : []),
            { name: "Time (IST)", value: timestamp }
          ],
          footer: { text: "FreeLavalinkVinster • Private admin alerts" },
          timestamp: new Date().toISOString()
        }],
        allowed_mentions: { parse: [] }
      }),
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) { console.error("Admin webhook notification failed:", error.message); }
}
async function subscribe(req, res) {
  if (!configured()) return send(res, 503, { error: "Subscriptions are temporarily unavailable. Please try again later." });
  const webhook = typeof req.body?.webhook === "string" ? req.body.webhook.trim() : "";
  if (!validWebhook(webhook)) { await notifyAdmin("Failed subscription attempt", "Reason: Invalid Discord webhook URL."); return send(res, 400, { error: "Enter a valid Discord webhook URL." }); }
  try {
    const forwarded = req.headers["x-forwarded-for"];
    const ip = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") || req.socket?.remoteAddress || "unknown";
    const rateKey = "vl:changelog:subscribe-rate:" + crypto.createHash("sha256").update(ip).digest("hex").slice(0, 24);
    const attempts = Number(await command("INCR", rateKey)) || 0;
    if (attempts === 1) await command("EXPIRE", rateKey, 3600);
    if (attempts > 6) return send(res, 429, { error: "Too many subscription attempts. Please try again later." });
    const check = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [{
          author: { name: "FreeLavalinkVinster • Notifications" },
          title: "🎉 You're connected!",
          description: "This Discord channel is now subscribed to project updates. New changelog entries and announcements will appear here automatically.",
          color: 0x65DFCF,
          fields: [
            { name: "🔔 Notifications", value: "Changelog entries and service announcements", inline: true },
            { name: "⚙️ Delivery", value: "Automatic", inline: true }
          ],
          footer: { text: "FreeLavalinkVinster • Subscription confirmed" },
          timestamp: new Date().toISOString()
        }],
        allowed_mentions: { parse: [] }
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!check.ok) { await notifyAdmin("Failed subscription attempt", "Reason: Discord rejected the webhook test message."); return send(res, 400, { error: "Discord could not deliver the test message. Check the webhook URL and try again." }); }
    const key = crypto.createHash("sha256").update(webhook).digest("hex");
    const count = Number(await command("HLEN", "vl:changelog:subscribers")) || 0;
    const existing = await command("HGET", "vl:changelog:subscribers", key);
    if (!existing && count >= 100) return send(res, 503, { error: "The notification subscriber limit has been reached." });
    const unsubscribeToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(unsubscribeToken).digest("hex");
    await command("HSET", "vl:changelog:subscribers", key, JSON.stringify({
      url: webhook, tokenHash, lastId: entries.length ? feedId(entries[0]) : null
    }));
    await notifyAdmin(existing ? "Subscription refreshed" : "New subscription", "A Discord channel completed webhook verification.");
    return send(res, 201, {
      ok: true,
      message: "Webhook verified. This channel is subscribed to future changelog updates and announcements.",
      unsubscribeToken
    });
  } catch (error) {
    console.error("Changelog subscription failed:", error.message);
    return send(res, 502, { error: "Could not save the subscription. Please try again later." });
  }
}
async function unsubscribe(req, res) {
  if (!configured()) return send(res, 503, { error: "Subscriptions are temporarily unavailable." });
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  if (token.length < 32 || token.length > 100) return send(res, 400, { error: "Enter your unsubscribe token." });
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  try {
    const raw = await command("HGETALL", "vl:changelog:subscribers");
    if (Array.isArray(raw)) {
      for (let i = 0; i + 1 < raw.length; i += 2) {
        try {
          if (JSON.parse(raw[i + 1]).tokenHash === tokenHash) {
            await command("HDEL", "vl:changelog:subscribers", raw[i]);
            await notifyAdmin("Unsubscription", "A Discord channel removed its notification subscription.");
            return send(res, 200, { ok: true, message: "This Discord channel has been unsubscribed." });
          }
        } catch {}
      }
    }
    return send(res, 404, { error: "No subscription matched that token." });
  } catch (error) {
    console.error("Changelog unsubscribe failed:", error.message);
    return send(res, 502, { error: "Could not remove the subscription. Please try again later." });
  }
}

module.exports = async function handler(req, res) {
  if (req.method === "POST") {
    const action = req.body?.action;
    if (action === "subscribe") return subscribe(req, res);
    if (action === "unsubscribe") return unsubscribe(req, res);
    return send(res, 400, { error: "Choose subscribe or unsubscribe." });
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  try { await notifyNewEntries(entries); }
  catch (error) { console.error("Changelog notification dispatch failed:", error.message); }
  return res.status(200).json({ entries, maintenance });
};
module.exports.entries = entries;
