const { lavalink, fail, guard } = require("./_node");

module.exports = async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const info = await lavalink("/v4/info", {}, 6000);
    return res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=60"),
      res.status(200).json({
        version: info && info.version ? {
          semver: info.version.semver || null,
          major: info.version.major ?? null,
          minor: info.version.minor ?? null,
          patch: info.version.patch ?? null,
          preRelease: info.version.preRelease || null,
          build: info.version.build || null
        } : null,
        buildTime: info && info.buildTime || null,
        git: info && info.git ? {
          branch: info.git.branch || null,
          commit: info.git.commit || null
        } : null,
        jvm: info && info.jvm ? { version: info.jvm.version || null, runtime: info.jvm.runtime || null } : null,
        lavaplayer: info && info.lavaplayer || null,
        sourceManagers: Array.isArray(info && info.sourceManagers) ? info.sourceManagers.map(String) : [],
        plugins: Array.isArray(info && info.plugins) ? info.plugins.map(p => ({
          name: String(p.name || ""),
          version: String(p.version || "")
        })) : []
      });
  } catch (error) {
    return fail(res, error);
  }
};