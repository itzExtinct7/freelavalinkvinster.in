# Vinster Lavalink Status Website — Vercel

## Project contents
- `index.html`, `style.css`, `app.js`, `config.js`: existing node-status dashboard
- `api/stats.js`: authenticated Vercel function for Lavalink v4 node statistics
- `vercel.json`: Vercel function and route configuration

## Required Vercel environment variables
Configure these in Vercel → Project → Settings → Environment Variables:

- `LAVALINK_PASSWORD`: the REST password for your Lavalink node. This is required by both API functions.
- `LAVALINK_REST_URL`: base URL of the Lavalink REST server, for example `https://your-node.example.com`. It must be the base URL, without `/v4/stats` or `/v4/loadtracks`. If omitted, the app uses `https://freelavalinkvinster.in`.
- `LAVALINK_STATS_URL` (optional, legacy): full URL of the stats endpoint, e.g. `https://your-node.example.com/v4/stats`. If set, `/api/stats` uses it instead of `LAVALINK_REST_URL` + `/v4/stats`. Leave it unset unless your stats live somewhere else.

Optional source-plugin search prefixes (set only if your installed plugin documents the prefix):
- `LAVALINK_PREFIX_SPOTIFY`
- `LAVALINK_PREFIX_APPLE_MUSIC`
- `LAVALINK_PREFIX_DEEZER`
- `LAVALINK_PREFIX_YANDEX_MUSIC`

Each optional value should be the exact prefix expected by your installed Lavalink plugin, including punctuation such as a trailing colon if required. These prefixes are plugin-specific; do not guess them. Alternatively, paste a full track URL into the search box, which is passed to Lavalink as an identifier.

Redeploy after changing environment variables. Never place `LAVALINK_PASSWORD` in frontend JavaScript, HTML, or Git.

## Playback architecture

The browser Listen player and connection tester are not part of the public site. Lavalink's normal encoded tracks are not browser audio URLs. Direct website playback would require a separate audio gateway that can receive/decode audio from the Lavalink server and stream it to browser clients (for example, over a browser-compatible media stream). This requires server-side integration with the Lavalink node or a custom audio-output plugin; the public Lavalink REST password alone is not sufficient to build it. No browser audio gateway is currently deployed.

## Deploy
Upload/replace the project contents at the root of the GitHub repository, preserving the `api/` directory. Vercel should deploy automatically from the connected GitHub branch.

## Test
- `/api/stats` should return HTTP 200 with public Lavalink v4 statistics.

Common errors:
- HTTP 500 from either API: check `LAVALINK_PASSWORD` or `LAVALINK_REST_URL`.

The status dashboard continues to poll `/api/stats` every five seconds.

## Upgrade notes
- `/api/stats` now also returns `node` (Lavalink version, JVM, sources, plugins) from `/v4/info`; the dashboard shows it under **Node details**. It follows `LAVALINK_REST_URL` (the old `LAVALINK_STATS_URL` override still works).
- Analytics now uses Vercel's built-in `/_vercel/insights/script.js` (enable Web Analytics in the Vercel project); the CDN-loaded scripts were removed.
- `vercel.json` adds security headers and route configuration.

## Recent activity
The dashboard keeps a 24-hour, per-minute history of playing players and a log of notable changes (node online/offline, big jumps in listeners) in the visitor's own browser (`localStorage`), recorded while the page is open. It is not shared between visitors; a site-wide history would need a store such as Vercel KV/Upstash plus a scheduled function.

## Lavalink endpoints used
| Site route | Lavalink v4 endpoint | Notes |
|---|---|---|
| `/api/stats` | `/v4/stats`, `/v4/info` | dashboard numbers + version, sources, plugins |
| `/api/decode?track=` | `/v4/decodetrack` | "Inspect an encoded track" box on `/player` |
| `/api/routeplanner` | `/v4/routeplanner/status` | IP-rotation summary on the dashboard; IPs are never returned |

Deliberately **not** exposed: `/v4/sessions/{id}/...` (needs a websocket session id and controls players) and `POST /v4/routeplanner/free/*` (admin actions). Exposing them publicly would let anyone control or reset your node.

## Shared analytics

The dashboard's original **Recent activity** panel remains browser-local. The separate `/analytics` page uses a shared Upstash Redis store and a Vercel Schedules collector.

### Additional Vercel environment variables

Create an Upstash Redis database and add these environment variables in Vercel → Project → Settings → Environment Variables:

- `UPSTASH_REDIS_REST_URL`: the database HTTPS REST endpoint.
- `UPSTASH_REDIS_REST_TOKEN`: the Upstash standard REST token. Keep this server-side; never use a read-only browser token here.
- `CRON_SECRET`: a long random secret. Vercel Schedules sends it as a Bearer token to the collector route.

Redeploy after adding or changing environment variables. Do not commit these values to GitHub.

### Monitoring schedule

`vercel.json` uses the supported Vercel `crons` array and schedules one collection per day at 00:00 UTC. This is compatible with Vercel Hobby, whose Cron Jobs are limited to once per day; more frequent schedules require a plan that supports them. The endpoint requires the `CRON_SECRET` Bearer token. A Redis day-key lock makes repeated deliveries idempotent.

If your Vercel project is on Pro and you want 15-minute analytics, change the cron expression to `*/15 * * * *`. That produces about 2,880 samples per 30-day month, which is still small for Redis storage. The 15-minute schedule is not suitable for Hobby. Vercel Cron schedules use UTC.

### Pages and APIs

- `/docs`: developer connection guide. The public page lists the shared node connection details for both secure (443/TLS) and standard (9018/non-TLS) connections. Do not use this shared node password for any private service.
- `/analytics`: site-wide player history and availability estimate from monitoring samples.
- `GET /api/history?range=24h|7d|30d`: shared time-series data.
- `GET /api/collect`: schedule target; requires `Authorization: Bearer <CRON_SECRET>`.\n- `POST /api/connection-check`: tests authenticated WebSocket handshakes on ports 443 and 9018.


## Live music activity feed

The home page now includes a shared music activity feed at `/api/music`. It combines bot-submitted playback records with generated demo records. All rows use the same visual LIVE label, but each API item retains a `simulated` boolean so demo activity is not confused with genuine playback in the underlying data.

Set these Vercel environment variables:
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `MUSIC_INGEST_SECRET`: a separate long random secret used only by bot clients.

After deployment, a bot can POST to `/api/music-ingest` with `Authorization: Bearer <MUSIC_INGEST_SECRET>` and JSON:
```json
{
  "event": "trackStart",
  "eventId": "unique-event-id",
  "botName": "Bot 1",
  "title": "Track title",
  "author": "Artist",
  "artworkUrl": "https://example.com/artwork.jpg",
  "duration": 210000,
  "source": "youtube"
}
```
Accepted events: `trackStart`, `trackEnd`, `trackStuck`, `trackException`. This initial collector stores each received event in a recent-event list; it does not yet reconcile track-end events against currently-playing state. The bot integration must be added to the individual bot codebase and must send the secret from a server-side environment variable. Never place the ingest secret in browser code or commit it to GitHub.
