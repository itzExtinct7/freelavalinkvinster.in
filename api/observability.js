const { configured, command } = require("./_store");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=5, stale-while-revalidate=10");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!configured()) return res.status(503).json({ error: "Shared observability storage is not configured" });
  try {
    const now = Date.now();
    const raw = await command("ZRANGEBYSCORE", "vl:obs:samples", String(now - 24 * 60 * 60 * 1000), "+inf", "WITHSCORES");
    const samples = [];
    for (let i = 0; i + 1 < raw.length; i += 2) {
      try {
        const sample = JSON.parse(raw[i]);
        sample.timestamp = Number(raw[i + 1]) || sample.timestamp;
        samples.push(sample);
      } catch {}
    }
    const valid = samples.filter(s => Number.isFinite(s.playingPlayers));
    const last = JSON.parse(await command("GET", "vl:obs:last") || "null");
    const eventsRaw = await command("ZREVRANGE", "vl:obs:events", "0", "7", "WITHSCORES");
    const events = [];
    for (let i = 0; i + 1 < eventsRaw.length; i += 2) {
      try {
        const event = JSON.parse(eventsRaw[i]);
        event.timestamp = Number(eventsRaw[i + 1]) || event.timestamp;
        events.push(event);
      } catch {}
    }
    return res.status(200).json({
      window: "24h",
      sampleCount: valid.length,
      idlePlayers: last && Number.isFinite(last.players) && Number.isFinite(last.playingPlayers) ? Math.max(0, last.players - last.playingPlayers) : null,
      peakPlaying: valid.length ? Math.max(...valid.map(s => s.playingPlayers)) : null,
      averagePlaying: valid.length ? Math.round(valid.reduce((sum, s) => sum + s.playingPlayers, 0) / valid.length * 10) / 10 : null,
      lastBusyAt: last && last.busyAt ? last.busyAt : null,
      events
    });
  } catch (error) {
    console.error("Observability API failed:", error.message);
    return res.status(502).json({ error: "Could not load shared observability data" });
  }
};
