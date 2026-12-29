"use strict";
// Publish release notes by adding entries here. Keep dates in ISO 8601 format.
const maintenance = [];
const entries = [
  {
    version: "INCIDENT",
    date: "2026-12-29",
    category: "Service Incident",
    title: "Ongoing AWS infrastructure issue",
    description: "The service has been affected by an AWS-related infrastructure issue. The disruption began at approximately 7:04 AM India Standard Time (IST), which is 01:34 UTC / 01:34 GMT, and was still ongoing at 12:00 PM IST (06:30 UTC / 06:30 GMT). This is an upstream infrastructure issue outside our direct control, so we are unable to resolve it ourselves and must wait for the provider-side issue to be addressed.",
    changes: [
      { label: "Incident details", items: ["Started: 7:04 AM IST / 01:34 UTC (01:34 GMT)", "Still ongoing at 12:00 PM IST / 06:30 UTC (06:30 GMT)", "Cause: AWS infrastructure issue", "Resolution: Awaiting recovery of the affected AWS infrastructure"] }
    ]
  },
  {
    version: "PLUGIN UPDATE",
    date: "2026-12-29",
    category: "Feature",
    title: "LavaLyrics plugin added and updated",
    description: "The LavaLyrics plugin has been added and updated on the Lavalink node, giving compatible music bots a unified way to retrieve lyrics for tracks.",
    changes: [
      { label: "What this enables", items: ["Fetch lyrics for the track currently playing through the Lavalink lyrics API", "Return plain-text lyrics or timestamped lines when the configured lyrics providers supply them", "Support live, line-by-line lyrics events for compatible clients", "Use configured lyrics sources and provider plugins, with availability depending on the sources enabled on the node"] }
    ]
  },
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