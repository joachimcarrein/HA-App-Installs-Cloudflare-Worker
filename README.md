# HA App Installs

A small Cloudflare Worker that counts installs of my Home Assistant apps. Each install
sends one anonymous ping a day; the worker turns those into a public stats page and
README badges.

**Stats page:** <https://ha-app-installs.joachim-carrein.workers.dev/>
(one tab per app; link to an app directly with `/#<app-slug>`)

- [What is collected](#what-is-collected)
- [Badges](#badges)
- [API](#api)
- [How the numbers are calculated](#how-the-numbers-are-calculated)
- [Sending pings from an app](#sending-pings-from-an-app)
- [Running your own copy](#running-your-own-copy)

## What is collected

Per install, exactly this and nothing more:

| Field | Example | Notes |
|---|---|---|
| `id` | `3f2b…-…` | A random UUID the app generates once. It is not derived from anything about you, your hardware or your Home Assistant instance. |
| `app` | `energy_dash` | Which app sent the ping. |
| `version` | `1.4.0` | The app version you run. |
| `first_seen`, `last_seen` | `2026-12-05T08:15:16Z` | When the ID was first and last seen (UTC). |

- **Not stored:** IP addresses, location, user agent, Home Assistant details, or anything else
  from the request. The worker reads only the JSON body. (Cloudflare, as the host, handles
  the network request itself under its own privacy policy.)
- **The public page and API show aggregate counts only.** Install IDs are never published.
- **Daily history** (`daily_stats`) stores per-app totals only: no IDs, no versions.

To stop sending pings, use the app's opt-out if it has one, or block the hostname
`ha-app-installs.joachim-carrein.workers.dev`. An install that stops pinging drops out of
the "active" numbers after 7 days.

## Badges

Badges are [shields.io endpoint badges](https://shields.io/badges/endpoint-badge) fed by
`/badge/<app>/<metric>`. The stats page has copy-ready markdown for every app; the
pattern is:

```md
[![installs](https://img.shields.io/endpoint?url=https%3A%2F%2Fha-app-installs.joachim-carrein.workers.dev%2Fbadge%2F<app>%2Finstalls)](https://ha-app-installs.joachim-carrein.workers.dev/#<app>)
```

The outer link makes the badge open that app's stats tab when clicked.

| Metric | Badge reads | Meaning |
|---|---|---|
| `installs` | installs · 1.2k | All installs ever seen |
| `active` | active installs · 840 | Pinged in the last 7 days |
| `active-30d` | active (30d) · 910 | Pinged in the last 30 days |
| `new-week` | new this week · +35 | First seen in the last 7 days |
| `new-month` | new this month · +120 | First seen in the last 30 days |
| `version` | latest in use · 1.4.0 | Highest version reported by an active install |
| `on-latest` | on latest · 62% | Share of active installs on that version |

Add `&label=Text` or `&style=flat-square` (or `for-the-badge`, `plastic`, `social`) after
the encoded `url=` value to change the text or look. An app that has never pinged shows
"unknown app". GitHub and shields.io cache badge images, so numbers update roughly hourly.

## API

| Method & path | Purpose |
|---|---|
| `POST /ping` | Record a ping (see below) |
| `GET /` | Stats page |
| `GET /api/stats` | All stats as JSON (CORS open, cached 5 minutes) |
| `GET /badge/<app>/<metric>` | Badge JSON in the shields.io endpoint format |

### `POST /ping`

```json
{ "id": "3f2b9c4e-8a1d-4c6b-9e2f-0a1b2c3d4e5f", "app": "energy_dash", "version": "1.4.0" }
```

| Field | Rule |
|---|---|
| `id` | UUID (versions 1–8), case-insensitive; stored lowercase |
| `app` | `a-z`, `0-9`, `_`, `-`; 1–40 characters |
| `version` | `A-Z`, `a-z`, `0-9`, `.`, `+`, `-`; 1–32 characters |

The body must be at most 512 characters. Responses: `204` recorded (or ignored as a repeat),
`400` invalid body, `405` wrong method, `413` body too large, `500` database error.

A repeat ping with the same version within 20 hours is accepted but not written, which
keeps database writes to about one per install per day.

### `GET /api/stats`

```jsonc
{
  "generatedAt": "2026-12-05T08:15:16.420Z",
  "activeDefinition": "pinged within the last 7 days",
  "apps": [
    {
      "app": "energy_dash",
      "total": 900, "active7": 381, "active30": 566, "new7": 110, "new30": 259,
      "since": "2026-04-10T…",                 // first install ever seen
      "latestVersion": "1.10.1", "onLatest": 153,
      "versions": [{ "version": "1.10.1", "installs": 153 }],   // active installs, newest first
      "weekly":   [{ "week": "2026-11-30", "new": 93, "cumulative": 900 }], // last 26 weeks, Monday start
      "history":  [{ "day": "2026-12-04", "total": 900, "active7": 378, "active30": 569 }] // up to 180 days
    }
  ]
}
```

## How the numbers are calculated

- **Install:** one unique `id`.
- **Active:** `last_seen` within the last 7 days (the 30-day figure is shown alongside).
  Apps ping daily, so 7 days tolerates a few missed days.
- **New:** `first_seen` within the last 7 or 30 days (rolling windows). The weekly chart
  uses calendar weeks starting Monday, UTC.
- **Latest version:** the highest version among active installs, compared numerically
  (`1.10.0` > `1.9.2`; a release beats its pre-release, `1.2.0` > `1.2.0-beta`).
- **History:** a cron job at 00:05 UTC writes yesterday's totals per app to `daily_stats`.
  The "active installs per day" chart starts with the first snapshot.
- **Caching:** stats are computed once and cached for 5 minutes, so page views and badge
  requests don't each hit the database.

## Sending pings from an app

- Generate a random UUID v4 on first run and store it with the app's data, so it survives
  restarts and updates.
- Ping once at startup and then once every 24 hours with the current version.
- Fire and forget: use a short timeout and ignore failures; never let a ping block or
  break the app.
- Offer an opt-out, and say in the app's docs what is sent (link to
  [What is collected](#what-is-collected)).

```bash
curl -X POST https://ha-app-installs.joachim-carrein.workers.dev/ping \
  -H "Content-Type: application/json" \
  -d '{"id":"3f2b9c4e-8a1d-4c6b-9e2f-0a1b2c3d4e5f","app":"energy_dash","version":"1.4.0"}'
```

## Running your own copy

| File | What it is |
|---|---|
| [worker.js](worker.js) | Routing, ping handling, stats, badges, daily snapshot |
| [stats-page.js](stats-page.js) | The stats page (self-contained HTML, no external scripts) |
| [wrangler.jsonc](wrangler.jsonc) | Worker config: D1 binding and the daily cron trigger |
| [.tables/](.tables/) | SQL to create the tables, run by hand |

1. **Create a D1 database** in the Cloudflare dashboard (Storage & Databases → D1) and put
   its ID in `database_id` in [wrangler.jsonc](wrangler.jsonc). Change `name` too if you
   want a different worker URL.
2. **Create the tables** by running these in the database's Console tab, in order:
   [installs.txt](.tables/installs.txt), [daily_stats.txt](.tables/daily_stats.txt),
   and optionally [indexes.txt](.tables/indexes.txt). Or with Wrangler:
   `npx wrangler d1 execute <database-name> --remote --file=.tables/installs.txt`
3. **Deploy** with `npx wrangler deploy`, or connect the repository in Workers & Pages so
   every push deploys. The cron trigger in `wrangler.jsonc` is deployed with the worker.

The worker stays well within the Cloudflare free tier: about one database write per
install per day, and stats queries at most once per 5 minutes per Cloudflare location.

## License

[MIT](LICENSE)
