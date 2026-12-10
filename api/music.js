const { MUSIC_KEY, configured, command } = require("./_store");

const DEMO_TRACKS = [
  ["Midnight City", "M83", "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=160&h=160&fit=crop", 243000, "YouTube"],
  ["Sunset Lover", "Petit Biscuit", "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=160&h=160&fit=crop", 214000, "SoundCloud"],
  ["After Dark", "Mr.Kitty", "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=160&h=160&fit=crop", 256000, "YouTube"],
  ["The Nights", "Avicii", "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=160&h=160&fit=crop", 176000, "YouTube"],
  ["A Moment Apart", "ODESZA", "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=160&h=160&fit=crop", 240000, "SoundCloud"],
  ["Resonance", "HOME", "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=160&h=160&fit=crop", 212000, "YouTube"],
  ["Glue", "Bicep", "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=160&h=160&fit=crop", 255000, "SoundCloud"],
  ["Nightcall", "Kavinsky", "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=160&h=160&fit=crop", 258000, "YouTube"]
];
const BOTS = ["Bot 1","Bot 2","Bot 3","Bot 5","Bot 6","Bot 7","Bot 8","Bot 9","Bot 10","Bot 11"];

function demoItems(now) {
  return DEMO_TRACKS.map((track, i) => ({
    id: "demo-" + i,
    title: track[0],
    author: track[1],
    artworkUrl: track[2],
    duration: track[3],
    source: track[4],
    botName: BOTS[i % BOTS.length],
    status: i < 3 ? "playing" : "recently_played",
    timestamp: now - i * 4 * 60 * 1000,
    simulated: true
  }));
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const now = Date.now();
  let realItems = [];
  if (configured()) {
    try {
      const raw = await command("LRANGE", MUSIC_KEY, "0", "39");
      realItems = (Array.isArray(raw) ? raw : []).map((value) => {
        try { return typeof value === "string" ? JSON.parse(value) : value; } catch { return null; }
      }).filter(Boolean);
    } catch (error) {
      console.error("Music feed read failed:", error.message);
      return res.status(503).json({ error: "Music activity storage is unavailable" });
    }
  }

  const items = realItems.concat(demoItems(now))
    .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
    .slice(0, 30);

  return res.status(200).json({
    items,
    counts: {
      total: items.length,
      real: realItems.length,
      simulated: items.filter((item) => item.simulated).length
    }
  });
};
