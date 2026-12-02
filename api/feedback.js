const crypto = require("crypto");
const { configured, command } = require("./_store");

const ALLOWED_CATEGORIES = new Set([
  "Bug Report",
  "Feature Request",
  "Integration Request",
  "General Feedback"
]);

// Best-effort fallback for deployments without the existing Upstash Redis config.
// On Vercel, in-memory limits are per instance; Redis is preferred when configured.
const localAttempts = new Map();
const WINDOW_SECONDS = 60 * 60;
const MAX_SUBMISSIONS = 4;

function send(res, status, payload) {
  res.status(status).setHeader("Cache-Control", "no-store");
  return res.json(payload);
}

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

async function rateLimit(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = (typeof forwarded === "string" ? forwarded.split(",")[0] : "") ||
    req.socket?.remoteAddress || "unknown";
  const key = crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32);

  if (configured()) {
    const redisKey = "vl:feedback:rate:" + key;
    const count = Number(await command("INCR", redisKey));
    if (count === 1) await command("EXPIRE", redisKey, WINDOW_SECONDS);
    return count > MAX_SUBMISSIONS;
  }

  const now = Date.now();
  const existing = localAttempts.get(key);
  if (!existing || now - existing.startedAt >= WINDOW_SECONDS * 1000) {
    localAttempts.set(key, { startedAt: now, count: 1 });
    return false;
  }
  existing.count += 1;
  return existing.count > MAX_SUBMISSIONS;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "Method not allowed." });
  }

  if (!process.env.DISCORD_FEEDBACK_WEBHOOK_URL) {
    return send(res, 503, { error: "Feedback is temporarily unavailable. Please try again later." });
  }

  const contentType = req.headers["content-type"] || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return send(res, 415, { error: "Please submit the form using the website." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (clean(body.website)) return send(res, 200, { ok: true });

  const category = clean(body.category);
  const title = clean(body.title);
  const description = clean(body.description);
  const discord = clean(body.discord);

  if (!ALLOWED_CATEGORIES.has(category)) return send(res, 400, { error: "Choose a valid feedback category." });
  if (title.length < 3 || title.length > 120) return send(res, 400, { error: "Title must be between 3 and 120 characters." });
  if (description.length < 10 || description.length > 2000) return send(res, 400, { error: "Description must be between 10 and 2,000 characters." });
  if (discord.length > 80) return send(res, 400, { error: "Discord username is too long." });

  try {
    if (await rateLimit(req)) return send(res, 429, { error: "Too many submissions. Please wait before sending more feedback." });
  } catch (error) {
    console.error("Feedback rate-limit check failed:", error.message);
    return send(res, 503, { error: "Feedback is temporarily unavailable. Please try again later." });
  }

  const reference = crypto.randomUUID();
  const fields = [
    { name: "Category", value: category, inline: true },
    { name: "Reference", value: reference, inline: true },
    { name: "Description", value: description.slice(0, 1024), inline: false }
  ];
  if (discord) fields.push({ name: "Discord username", value: discord.slice(0, 80), inline: true });

  try {
    const response = await fetch(process.env.DISCORD_FEEDBACK_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Vinster Lavalink Feedback",
        allowed_mentions: { parse: [] },
        embeds: [{
          title: title.slice(0, 256),
          color: 13033323,
          fields,
          timestamp: new Date().toISOString(),
          footer: { text: "Developer Feedback" }
        }]
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      console.error("Discord feedback delivery failed with HTTP", response.status);
      return send(res, 502, { error: "Discord could not receive your feedback. Please try again later." });
    }
    return send(res, 201, { ok: true, reference });
  } catch (error) {
    console.error("Discord feedback delivery failed:", error.message);
    return send(res, 502, { error: "Your feedback could not be delivered. Please try again later." });
  }
};