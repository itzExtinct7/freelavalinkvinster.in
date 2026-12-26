const { lavalink, fail, guard } = require("./_node");

module.exports = async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const info = await lavalink("/v4/info", {}, 6000);
    return res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=120"),
      res.status(200).json({
        sourceManagers: Array.isArray(info && info.sourceManagers) ? info.sourceManagers.map(String) : [],
        plugins: Array.isArray(info && info.plugins) ? info.plugins.map(p => ({
          name: String(p.name || ""),
          version: String(p.version || "")
        })) : [],
        lavaplayer: info && info.lavaplayer || null
      });
  } catch (error) {
    return fail(res, error);
  }
};