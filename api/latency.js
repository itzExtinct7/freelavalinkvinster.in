const { lavalink, fail, guard } = require("./_node");

module.exports = async function handler(req, res) {
  if (!guard(req, res)) return;
  const started = Date.now();
  try {
    await lavalink("/v4/stats", {}, 6000);
    const latencyMs = Date.now() - started;
    return res.setHeader("Cache-Control", "no-store, max-age=0"),
      res.status(200).json({
        latencyMs,
        measuredAt: new Date().toISOString(),
        measurement: "Single REST round-trip to Lavalink /v4/stats; not WebSocket or audio latency."
      });
  } catch (error) {
    return fail(res, error);
  }
};