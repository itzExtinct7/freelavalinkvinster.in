const { HISTORY_KEY, configured, command } = require("./_store");

const RANGES = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000
};

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=60");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!configured()) {
    return res.status(503).json({
      error: "Historical analytics is not configured yet",
      setupRequired: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]
    });
  }

  try {
    const range = RANGES[req.query.range] ? req.query.range : "24h";
    const now = Date.now();
    const start = now - RANGES[range];
    const result = await command("ZRANGEBYSCORE", HISTORY_KEY, String(start), "+inf", "WITHSCORES");
    const flat = Array.isArray(result) ? result : [];
    const samples = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      try {
        const sample = JSON.parse(flat[i]);
        sample.timestamp = Number(flat[i + 1]) || sample.timestamp;
        samples.push(sample);
      } catch {}
    }

    const active = samples.filter(s => Number.isFinite(s.playingPlayers));
    const peakPlaying = active.length ? Math.max(...active.map(s => s.playingPlayers)) : 0;
    const averagePlaying = active.length
      ? Math.round(active.reduce((sum, s) => sum + s.playingPlayers, 0) / active.length * 10) / 10
      : 0;
    const operational = samples.filter(s => s.status === "operational" || s.status === "degraded").length;
    const availability = samples.length ? Math.round(operational / samples.length * 1000) / 10 : null;

    return res.status(200).json({
      range,
      retention: "30d",
      collectedEveryMinutes: 15,
      samples,
      summary: {
        sampleCount: samples.length,
        peakPlaying,
        averagePlaying,
        availability
      }
    });
  } catch (error) {
    console.error("History API failed:", error.message);
    return res.status(502).json({ error: "Could not load historical analytics" });
  }
};
