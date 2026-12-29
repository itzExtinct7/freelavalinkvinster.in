const { HISTORY_KEY, configured, command } = require("./_store");

const RANGES = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "60d": 60 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000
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
        // Do not expose raw infrastructure metrics in the public analytics response.
        delete sample.systemLoad;
        delete sample.lavalinkLoad;
        delete sample.memoryUsed;
        delete sample.memoryReservable;
        samples.push(sample);
      } catch {}
    }

    const playingSamples = samples.filter(s => Number.isFinite(s.players) && Number.isFinite(s.playingPlayers));
    const connectedSamples = samples.filter(s => Number.isFinite(s.players));
    const latencySamples = samples.map(s => Number(s.latencyMs)).filter(Number.isFinite).sort((a, b) => a - b);
    const scoreSamples = samples.filter(s => s.healthScore !== null && s.healthScore !== undefined).map(s => Number(s.healthScore)).filter(Number.isFinite);
    const peakPlaying = playingSamples.length ? Math.max(...playingSamples.map(s => s.playingPlayers)) : 0;
    const averagePlaying = playingSamples.length
      ? Math.round(playingSamples.reduce((sum, s) => sum + s.playingPlayers, 0) / playingSamples.length * 10) / 10
      : 0;
    const peakConnected = connectedSamples.length ? Math.max(...connectedSamples.map(s => s.players)) : 0;
    const averageConnected = connectedSamples.length
      ? Math.round(connectedSamples.reduce((sum, s) => sum + s.players, 0) / connectedSamples.length * 10) / 10
      : 0;
    const operational = samples.filter(s => s.status === "operational").length;
    const degraded = samples.filter(s => s.status === "degraded").length;
    const outages = samples.filter(s => s.status === "outage").length;
    const successfulChecks = operational + degraded;
    const successfulCheckRate = samples.length ? Math.round(successfulChecks / samples.length * 1000) / 10 : null;
    const timestamps = samples.map(s => Number(s.timestamp)).filter(Number.isFinite).sort((a, b) => a - b);
    const latestSample = samples.reduce((latest, sample) =>
      !latest || Number(sample.timestamp) > Number(latest.timestamp) ? sample : latest, null);
    const averageLatency = latencySamples.length
      ? Math.round(latencySamples.reduce((sum, value) => sum + value, 0) / latencySamples.length)
      : null;
    const p95Latency = latencySamples.length
      ? latencySamples[Math.max(0, Math.ceil(latencySamples.length * 0.95) - 1)]
      : null;
    const percentile = (values, p) => values.length ? values[Math.max(0, Math.ceil(values.length * p) - 1)] : null;
    const p50Latency = percentile(latencySamples, 0.50);
    const p90Latency = percentile(latencySamples, 0.90);
    const p99Latency = percentile(latencySamples, 0.99);
    const averageHealthScore = scoreSamples.length
      ? Math.round(scoreSamples.reduce((sum, value) => sum + value, 0) / scoreSamples.length)
      : null;

    return res.status(200).json({
      range,
      retention: "90d",
      samples,
      summary: {
        sampleCount: samples.length,
        peakPlaying,
        averagePlaying,
        peakConnected,
        averageConnected,
        operationalSamples: operational,
        degradedSamples: degraded,
        outageSamples: outages,
        successfulCheckRate,
        averageLatency,
        minimumLatency: latencySamples.length ? latencySamples[0] : null,
        maximumLatency: latencySamples.length ? latencySamples[latencySamples.length - 1] : null,
        p50Latency,
        p90Latency,
        p95Latency,
        p99Latency,
        averageHealthScore,
        latestHealthScore: latestSample && latestSample.healthScore !== null && latestSample.healthScore !== undefined && Number.isFinite(Number(latestSample.healthScore)) ? Number(latestSample.healthScore) : null,
        latestHealthStatus: latestSample ? latestSample.status : null,
        firstSampleAt: timestamps.length ? timestamps[0] : null,
        lastSampleAt: timestamps.length ? timestamps[timestamps.length - 1] : null
      }
    });
  } catch (error) {
    console.error("History API failed:", error.message);
    return res.status(502).json({ error: "Could not load historical analytics" });
  }
};
