"use strict";
// Publish release notes by adding entries here. Keep dates in ISO 8601 format.
const maintenance = [];\nconst entries = [
  {
    version: "1.1.0",
    date: "2026-12-29",
    category: "Feature",
    title: "Status page and changelog",
    description: "A clearer way to follow service reliability and project updates.",
    changes: [
      { label: "Added", items: ["Public service status page with 30, 60 and 90-day sampled availability", "Incident history with start, recovery and duration details", "Monitoring history visualization and coverage information", "Public changelog and announcements page"] },
      { label: "Improved", items: ["Reuses existing monitoring history and incident records", "Keeps the existing private Vercel traffic dashboard and analytics endpoints"] }
    ]
  }
];
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ error: "Method not allowed" }); }
  return res.status(200).json({ entries, maintenance });
};