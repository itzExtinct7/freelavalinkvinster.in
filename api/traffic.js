const crypto = require("crypto");
const { command, configured } = require("./_store");

const PROJECT_ID = "prj_4bluJbAh1UyAvQO3dXHeygrnN1Oj";
const TEAM_ID = "team_h9dVvd3o9XpNIu95iYmJP6UQ";
const COOKIE = "traffic_admin";
const SESSION_SECONDS = 60 * 60 * 12;

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
function makeSession(secret) {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_SECONDS * 1000 })).toString("base64url");
  return payload + "." + sign(payload, secret);
}
function validSession(req, secret) {
  const cookies = (req.headers.cookie || "").split(";").map(v => v.trim());
  const item = cookies.find(v => v.startsWith(COOKIE + "="));
  if (!item) return false;
  const token = item.slice(COOKIE.length + 1);
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const expected = sign(parts[0], secret);
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(parts[0], "base64url").toString()).exp > Date.now(); }
  catch { return false; }
}
function json(res, status, data) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.status(status).json(data);
}
async function query(path, params, token) {
  const url = new URL("https://api.vercel.com/v1/query/web-analytics/visits/" + path);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message || body.message || "Vercel Analytics API returned " + response.status);
  return body.data;
}
module.exports = async function handler(req, res) {
  const password = process.env.TRAFFIC_ADMIN_PASSWORD;
  const secret = process.env.TRAFFIC_SESSION_SECRET;
  if (!password || !secret || !process.env.VERCEL_TOKEN) {
    return json(res, 503, { error: "Traffic dashboard is not configured. Add TRAFFIC_ADMIN_PASSWORD, TRAFFIC_SESSION_SECRET and VERCEL_TOKEN in Vercel project settings." });
  }
  if (req.method === "POST") {
    const action = req.body?.action;
    if (action === "remove-webhook") {
      if (!validSession(req, secret)) return json(res, 401, { error: "Authentication required." });
      const key = typeof req.body.key === "string" ? req.body.key : "";
      if (!/^[a-f0-9]{64}$/.test(key)) return json(res, 400, { error: "Invalid subscription identifier." });
      try {
        const removed = await command("HDEL", "vl:changelog:subscribers", key);
        return json(res, 200, { ok: true, removed: Number(removed) || 0 });
      } catch (error) { return json(res, 502, { error: "Could not remove subscription." }); }
    }
    if (action === "logout") {
      res.setHeader("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
      return json(res, 200, { ok: true });
    }
    if (action !== "login" || typeof req.body?.password !== "string") return json(res, 400, { error: "Invalid request." });
    const supplied = Buffer.from(req.body.password);
    const expected = Buffer.from(password);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      return json(res, 401, { error: "Incorrect password." });
    }
    res.setHeader("Set-Cookie", COOKIE + "=" + makeSession(secret) + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + SESSION_SECONDS);
    return json(res, 200, { ok: true });
  }
  if (req.method !== "GET") return json(res, 405, { error: "Method not allowed." });
  if (!validSession(req, secret)) return json(res, 401, { error: "Authentication required." });

  if (req.query.section === "webhooks") {
    if (!configured()) return json(res, 503, { error: "Webhook storage is not configured." });
    try {
      const raw = await command("HGETALL", "vl:changelog:subscribers");
      const webhooks = [];
      if (Array.isArray(raw)) for (let i = 0; i + 1 < raw.length; i += 2) {
        try {
          const data = JSON.parse(raw[i + 1]);
          const url = new URL(data.url);
          webhooks.push({ key: raw[i], host: url.hostname, webhookId: url.pathname.split("/")[3] || "Unknown", lastUpdate: data.lastId || null });
        } catch {}
      }
      return json(res, 200, { total: webhooks.length, webhooks });
    } catch (error) { return json(res, 502, { error: "Could not load webhook subscriptions." }); }
  }
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const until = new Date().toISOString();
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const common = { projectId: PROJECT_ID, teamId: TEAM_ID, since, until };
  try {
    const [totals, daily, pages, referrers, countries, devices] = await Promise.all([
      query("count", common, process.env.VERCEL_TOKEN),
      query("aggregate", { ...common, by: "day", limit: 100 }, process.env.VERCEL_TOKEN),
      query("aggregate", { ...common, by: "requestPath", limit: 10 }, process.env.VERCEL_TOKEN),
      query("aggregate", { ...common, by: "referrerHostname", limit: 10 }, process.env.VERCEL_TOKEN),
      query("aggregate", { ...common, by: "country", limit: 10 }, process.env.VERCEL_TOKEN),
      query("aggregate", { ...common, by: "deviceType", limit: 5 }, process.env.VERCEL_TOKEN)
    ]);
    return json(res, 200, { rangeDays: days, since, until, totals, daily, pages, referrers, countries, devices });
  } catch (error) {
    return json(res, 502, { error: error.message || "Could not retrieve Vercel Web Analytics." });
  }
};
