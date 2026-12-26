const { lavalink, fail, guard } = require("./_node");

module.exports = async function handler(req, res) {
  if (!guard(req, res)) return;
  const started = Date.now();
  try {
    const stats = await lavalink("/v4/stats", {}, 6000);
    const valid = stats && Number.isFinite(Number(stats.players)) &&
      Number.isFinite(Number(stats.playingPlayers));
    if (!valid) return res.status(502).json({
      status: "unhealthy",
      checkedAt: new Date().toISOString(),
      error: "Lavalink returned an unexpected stats response."
    });
    return res.setHeader("Cache-Control", "no-store, max-age=0"),
      res.status(200).json({
        status: "operational",
        checkedAt: new Date().toISOString(),
        responseTimeMs: Date.now() - started,
        uptime: Number.isFinite(Number(stats.uptime)) ? Number(stats.uptime) : null
      });
  } catch (error) {
    return fail(res, error);
  }
};