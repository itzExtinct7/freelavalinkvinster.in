// GET /api/badge/:type — SVG badges for the public Lavalink node.
// Supported types: status, connections, players, playing, uptime, load.
const REST = (process.env.LAVALINK_REST_URL || "https://freelavalinkvinster.in").replace(/\/+$/, "");
const STATS_URL = process.env.LAVALINK_STATS_URL || `${REST}/v4/stats`;

const escapeXml = (value) => String(value).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
}[c]));

function svg(label, value, color) {
  label = escapeXml(label);
  value = escapeXml(value);
  const left = Math.max(58, label.length * 6.7 + 14);
  const right = Math.max(42, value.length * 6.7 + 14);
  const width = left + right;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${label}: ${value}">
  <title>${label}: ${value}</title>
  <linearGradient id="b" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient>
  <clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${left}" height="20" fill="#303943"/>
    <rect x="${left}" width="${right}" height="20" fill="${color}"/>
    <rect width="${width}" height="20" fill="url(#b)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,DejaVu Sans,Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif" font-size="11">
    <text x="${left / 2}" y="14">${label}</text>
    <text x="${left + right / 2}" y="14">${value}</text>
  </g>
</svg>`;
}

function formatUptime(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).end("Method not allowed");
  }
  const type = String(req.query.type || "").toLowerCase();
  const allowed = ["status", "connections", "players", "playing", "uptime", "load"];
  if (!allowed.includes(type)) {
    return res.status(404).json({ error: "Unknown badge type", supported: allowed });
  }
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=5, stale-while-revalidate=15");
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (!process.env.LAVALINK_PASSWORD) {
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = 503;
    return res.end(svg(type, "not configured", "#64748b"));
  }

  try {
    const response = await fetch(STATS_URL, {
      headers: { Authorization: process.env.LAVALINK_PASSWORD, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) throw new Error(`Lavalink HTTP ${response.status}`);
    const stats = await response.json();
    const total = Number(stats.players) || 0;
    const playing = Number(stats.playingPlayers) || 0;
    const cpu = Number(stats.cpu && stats.cpu.lavalinkLoad);
    const badges = {
      status: ["🟢 NODE STATUS", "ONLINE", "#84cc16"],
      connections: ["🎧 CONNECTED PLAYERS", String(total), "#06b6d4"],
      players: ["🎵 TOTAL PLAYERS", String(total), "#06b6d4"],
      playing: ["▶️ PLAYING NOW", String(playing), "#06b6d4"],
      uptime: ["⏱️ NODE UPTIME", formatUptime(stats.uptime), "#84cc16"],
      load: ["⚡ NODE LOAD", Number.isFinite(cpu) ? `${Math.round(cpu * 100)}%` : "n/a", "#8b5cf6"]
    };
    const [label, value, color] = badges[type];
    return res.status(200).end(svg(label, value, color));
  } catch (error) {
    console.error("Lavalink badge request failed:", error.message);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).end(svg(type, "unreachable", "#ef4444"));
  }
};
