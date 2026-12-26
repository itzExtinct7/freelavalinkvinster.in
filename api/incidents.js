const { configured, command } = require("./_store");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=15, stale-while-revalidate=30");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!configured()) {
    return res.status(503).json({ error: "Incident storage is not configured" });
  }
  try {
    const raw = await command("ZREVRANGE", "vl:incidents", "0", "49");
    const incidents = [];
    for (const value of Array.isArray(raw) ? raw : []) {
      try { incidents.push(JSON.parse(value)); } catch {}
    }
    const active = JSON.parse(await command("GET", "vl:incident:active") || "null");
    if (active && !incidents.some(item => item.id === active.id)) {
      incidents.unshift({ ...active, resolvedAt: null, durationMs: null });
    }
    return res.status(200).json({ incidents: incidents.slice(0, 50), retention: "90d" });
  } catch (error) {
    console.error("Incident history API failed:", error.message);
    return res.status(502).json({ error: "Could not load incident history" });
  }
};
