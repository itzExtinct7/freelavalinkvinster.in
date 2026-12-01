# Vinster Lavalink Status + Browser Player — Vercel

## Project contents
- `index.html`, `style.css`, `app.js`, `config.js`: existing node-status dashboard
- `player.html`, `player.css`, `player.js`: browser music-player interface at `/player`
- `api/stats.js`: authenticated Vercel function for Lavalink v4 node statistics
- `api/search.js`: authenticated Vercel function for Lavalink v4 track search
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

## Important: how browser playback works
Lavalink's `/v4/loadtracks` endpoint resolves tracks and returns metadata/encoded track payloads for Lavalink player sessions. Its normal encoded audio playback is designed for a Discord voice connection; the encoded track returned by `/v4/loadtracks` is **not** a browser audio URL. This site therefore uses Lavalink for authenticated track search/resolution, then hands supported provider URLs to their official browser embeds (YouTube, SoundCloud, Spotify, Apple Music, and Deezer; Yandex Music when its URL contains an album/track pair). Direct audio URLs can be played by the browser's native audio element.

This is not a raw-audio relay from Lavalink. Provider embeds are delivered by their respective providers, not by your Lavalink node. Some tracks/providers may not allow embedding, may require login, region availability, cookies, or may block playback. Tracks without a recognized browser player show an Open Source link instead. A truly node-audio-to-browser player requires a separate audio streaming gateway/adapter and its own deployment/security design; simply sending a Lavalink encoded track to `<audio>` will not work.

## Search behavior
Built-in prefix mappings are: YouTube (`ytsearch:`), YouTube Music (`ytmsearch:`), and SoundCloud (`scsearch:`). Spotify, Apple Music, Deezer, and Yandex Music text search require the exact search prefix from the installed plugin to be set using the optional environment variables above. Full source URLs can be passed directly to Lavalink without a text-search prefix.

`api/search.js` returns only track metadata required by the browser UI; it does not return the encoded Lavalink payload or the node password. It accepts GET requests and caps result lists and query lengths.

## Deploy
Upload/replace the project contents at the root of the GitHub repository, preserving the `api/` directory. Vercel should deploy automatically from the connected GitHub branch.

## Test
- `/api/stats` should return HTTP 200 with public Lavalink v4 statistics.
- `/api/search?q=never%20gonna%20give%20you%20up&source=youtube` should return a JSON object with `loadType` and `tracks`.
- `/player` should load the browser player page.

Common errors:
- HTTP 500 from either API: check `LAVALINK_PASSWORD` or `LAVALINK_REST_URL`.
- HTTP 502 on search: check node reachability and Lavalink password.
- HTTP 400 for Spotify/Apple/Deezer/Yandex text search: configure the exact source prefix from the installed plugin, or paste a full track URL.
- Search results that do not play in the page: the selected provider may not offer a browser embed for that URL or may block embedding.

The status dashboard continues to poll `/api/stats` every five seconds.

## Upgrade notes
- `/api/stats` now also returns `node` (Lavalink version, JVM, sources, plugins) from `/v4/info`; the dashboard shows it under **Node details**. It follows `LAVALINK_REST_URL` (the old `LAVALINK_STATS_URL` override still works).
- `/api/search` adds a best-effort rate limit (20 searches/min per IP per instance) and caches identical searches at the edge for 60 s.
- Analytics now uses Vercel's built-in `/_vercel/insights/script.js` (enable Web Analytics in the Vercel project); the CDN-loaded scripts were removed.
- `vercel.json` adds security headers; the player remembers the last chosen source and `/` focuses the search box.

## Recent activity
The dashboard keeps a 24-hour, per-minute history of playing players and a log of notable changes (node online/offline, big jumps in listeners) in the visitor's own browser (`localStorage`), recorded while the page is open. It is not shared between visitors; a site-wide history would need a store such as Vercel KV/Upstash plus a scheduled function.

## Lavalink endpoints used
| Site route | Lavalink v4 endpoint | Notes |
|---|---|---|
| `/api/stats` | `/v4/stats`, `/v4/info` | dashboard numbers + version, sources, plugins |
| `/api/search` | `/v4/loadtracks` | text search or full URL |
| `/api/decode?track=` | `/v4/decodetrack` | "Inspect an encoded track" box on `/player` |
| `/api/routeplanner` | `/v4/routeplanner/status` | IP-rotation summary on the dashboard; IPs are never returned |

Deliberately **not** exposed: `/v4/sessions/{id}/...` (needs a websocket session id and controls players) and `POST /v4/routeplanner/free/*` (admin actions). Exposing them publicly would let anyone control or reset your node.

## Shared analytics, incidents, and Discord notifications

The dashboard's original **Recent activity** panel remains browser-local. The separate `/analytics` and `/incidents` pages use a shared Upstash Redis store and a Vercel Schedules collector.

### Additional Vercel environment variables

Create an Upstash Redis database and add these environment variables in Vercel → Project → Settings → Environment Variables:

- `UPSTASH_REDIS_REST_URL`: the database HTTPS REST endpoint.
- `UPSTASH_REDIS_REST_TOKEN`: the Upstash standard REST token. Keep this server-side; never use a read-only browser token here.
- `CRON_SECRET`: a long random secret. Vercel Schedules sends it as a Bearer token to the collector route.
- `DISCORD_WEBHOOK_URL` (optional): a private Discord webhook URL for outage, recovery, high-load, and operator incident notifications.
- `INCIDENT_ADMIN_TOKEN`: a long random token used by the operator form on `/incidents`.

Redeploy after adding or changing environment variables. Do not commit these values to GitHub.

### Monitoring schedule

`vercel.json` uses the supported Vercel `crons` array and schedules one collection per day at 00:00 UTC. This is compatible with Vercel Hobby, whose Cron Jobs are limited to once per day; more frequent schedules require a plan that supports them. The endpoint requires the `CRON_SECRET` Bearer token. A Redis day-key lock makes repeated deliveries idempotent.

If your Vercel project is on Pro and you want 15-minute analytics, change the cron expression to `*/15 * * * *`. That produces about 2,880 samples per 30-day month, which is still small for Redis storage. The 15-minute schedule is not suitable for Hobby. Vercel Cron schedules use UTC.

### Pages and APIs

- `/docs`: developer connection guide. Your WebSocket host, port, password and TLS setting must be supplied to bot developers separately; the dashboard intentionally does not publish private credentials.
- `/analytics`: site-wide player history and availability estimate from monitoring samples.
- `/incidents`: automated outage/recovery and high-load events, plus an operator form for maintenance announcements.
- `GET /api/history?range=24h|7d|30d`: shared time-series data.
- `GET /api/incidents`: current monitoring state and recent incidents.
- `POST /api/incidents`: operator-only incident/maintenance update. Requires `Authorization: Bearer <INCIDENT_ADMIN_TOKEN>`.
- `GET /api/collect`: schedule target; requires `Authorization: Bearer <CRON_SECRET>`.

Discord alerts are optional and only sent when `DISCORD_WEBHOOK_URL` is configured. Automatic alerts are emitted on a detected outage, recovery, and high resource load (high-load notices are rate-limited to once per hour). The monitor checks at the configured 15-minute cadence, so alert timestamps may lag the actual event.
