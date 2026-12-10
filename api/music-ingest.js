const { MUSIC_KEY, configured, command } = require("./_store");

const MAX_BODY = 4096;
const text = (value, max = 180) => typeof value === "string" ? value.trim().slice(0, max) : "";

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const secret = process.env.MUSIC_INGEST_SECRET;
  if (!secret || req.headers.authorization !== "Bearer " + secret) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  if (!configured()) return res.status(503).json({ error: "Music activity storage is not configured" });

  const body = req.body || {};
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_BODY) return res.status(413).json({ error: "Payload too large" });

  const title = text(body.title), author = text(body.author), botName = text(body.botName, 80);
  const event = text(body.event, 32) || "trackStart";
  if (!title || !botName || !["trackStart", "trackEnd", "trackStuck", "trackException"].includes(event)) {
    return res.status(400).json({ error: "title, botName and a supported event are required" });
  }

  const item = {
    id: text(body.eventId, 100) || "real-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9),
    title,
    author: author || "Unknown artist",
    artworkUrl: text(body.artworkUrl, 500),
    duration: Math.max(0, Math.min(Number(body.duration) || 0, 24 * 60 * 60 * 1000)),
    source: text(body.source, 40) || "Unknown",
    botName,
    status: event === "trackStart" ? "playing" : event === "trackStuck" ? "stuck" : "recently_played",
    timestamp: Date.now(),
    simulated: false
  };

  try {
    await command("LPUSH", MUSIC_KEY, JSON.stringify(item));
    await command("LTRIM", MUSIC_KEY, "0", "199");
    return res.status(201).json({ ok: true, id: item.id });
  } catch (error) {
    console.error("Music event ingest failed:", error.message);
    return res.status(502).json({ error: "Could not store music activity" });
  }
};
