const WebSocket = require("ws");

const HOST = "freelavalinkvinster.in";
const TIMEOUT_MS = 6500;
const hits = new Map();

function rateLimited(req) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(time => now - time < 60000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 500) {
    for (const [key, values] of hits) if (!values.length || now - values[values.length - 1] > 60000) hits.delete(key);
  }
  return recent.length > 5;
}

function testEndpoint(name, url, password, userId) {
  return new Promise(resolve => {
    let settled = false;
    let socket;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (socket) { try { socket.close(); } catch {} }
      resolve({ name, ...result });
    };
    const timer = setTimeout(() => finish({ ok: false, message: "Connection timed out." }), TIMEOUT_MS);
    try {
      socket = new WebSocket(url, {
        handshakeTimeout: TIMEOUT_MS,
        headers: { Authorization: password, "User-Id": userId, "Client-Name": "VinsterLavalinkConnectionTester/1.0" }
      });
      socket.once("message", data => {
        try {
          const payload = JSON.parse(data.toString());
          if (payload && payload.op === "ready") finish({ ok: true, message: "Lavalink accepted the WebSocket handshake." });
          else finish({ ok: false, message: "Connected, but no Lavalink ready event was received." });
        } catch { finish({ ok: false, message: "Received an invalid response from the node." }); }
      });
      socket.once("unexpected-response", (_request, response) => finish({ ok: false, message: "Node rejected the handshake (HTTP " + response.statusCode + ")." }));
      socket.once("error", error => finish({ ok: false, message: String(error.message || "Connection failed.").slice(0, 160) }));
      socket.once("close", code => { if (!settled) finish({ ok: false, message: "Connection closed before ready (code " + code + ")." }); });
    } catch (error) { finish({ ok: false, message: String(error.message || "Connection failed.").slice(0, 160) }); }
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed" }); }
  if (rateLimited(req)) { res.setHeader("Retry-After", "60"); return res.status(429).json({ error: "Too many connection tests. Try again in a minute." }); }
  const password = process.env.LAVALINK_PASSWORD;
  if (!password) return res.status(503).json({ error: "Connection testing is not configured." });
  const userId = String((req.body && req.body.userId) || "").trim();
  if (!/^\d{17,20}$/.test(userId)) return res.status(400).json({ error: "Enter a valid 17–20 digit Discord bot user ID." });
  const results = await Promise.all([
    testEndpoint("WSS · Port 443", "wss://" + HOST + "/", password, userId),
    testEndpoint("WS · Port 9018", "ws://" + HOST + ":9018/", password, userId)
  ]);
  return res.status(200).json({ results });
};
