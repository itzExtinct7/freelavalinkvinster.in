const HISTORY_KEY = "vl:stats:history";
const LAST_KEY = "vl:node:last";\nconst MUSIC_KEY = "vl:music:activity";

function configured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function command(...args) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Upstash Redis is not configured");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(7000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error || "Upstash request failed with HTTP " + response.status);
  }
  return payload.result;
}

module.exports = {
  HISTORY_KEY,
  LAST_KEY,
  configured,
  command
};
