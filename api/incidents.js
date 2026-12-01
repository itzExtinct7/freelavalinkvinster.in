const { INCIDENTS_KEY, LAST_KEY, configured, command, addIncident, notifyDiscord } = require("./_store");
const crypto = require("node:crypto");

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function clean(value, max) {
  return String(value || "").replace(/[<>]/g, "").trim().slice(0, max);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!configured()) {
    return res.status(503).json({
      error: "Incident storage is not configured yet",
      setupRequired: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]
    });
  }

  if (req.method === "GET") {
    try {
      const [raw, lastRaw] = await Promise.all([
        command("LRANGE", INCIDENTS_KEY, "0", "49"),
        command("GET", LAST_KEY)
      ]);
      const incidents = (Array.isArray(raw) ? raw : []).flatMap(item => {
        try { return [JSON.parse(item)]; } catch { return []; }
      });
      let last = null;
      try { last = lastRaw ? JSON.parse(lastRaw) : null; } catch {}
      return res.status(200).json({
        status: last ? last.status : "unknown",
        lastCheckedAt: last ? last.timestamp : null,
        incidents
      });
    } catch (error) {
      console.error("Incident read failed:", error.message);
      return res.status(502).json({ error: "Could not load incident history" });
    }
  }

  if (req.method === "POST") {
    const expected = process.env.INCIDENT_ADMIN_TOKEN;
    const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!expected || !safeEqual(supplied, expected)) {
      return res.status(401).json({ error: "Invalid admin token" });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const title = clean(body.title, 120);
    const message = clean(body.message, 1200);
    const status = ["scheduled", "investigating", "identified", "monitoring", "resolved"].includes(body.status)
      ? body.status : "investigating";
    const impact = ["maintenance", "minor", "major", "critical"].includes(body.impact)
      ? body.impact : "minor";
    if (!title || !message) return res.status(400).json({ error: "Title and message are required" });

    const entry = {
      id: "manual-" + Date.now() + "-" + crypto.randomBytes(3).toString("hex"),
      timestamp: Date.now(),
      title,
      message,
      status,
      impact,
      source: "manual"
    };

    try {
      await addIncident(entry);
      try { await notifyDiscord(entry); }
      catch (error) { console.error("Discord notification failed:", error.message); }
      return res.status(201).json({ ok: true, incident: entry });
    } catch (error) {
      console.error("Incident write failed:", error.message);
      return res.status(502).json({ error: "Could not publish incident update" });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed" });
};
