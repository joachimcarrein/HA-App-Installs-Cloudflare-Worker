import { STATS_PAGE } from "./stats-page.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const APP_RE = /^[a-z0-9_-]{1,40}$/;
const VERSION_RE = /^[0-9A-Za-z.+-]{1,32}$/;
const SKIP_WINDOW_MS = 20 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKS_SHOWN = 26;
// Stats are computed once and cached at the edge, so page views and badge
// requests do not each hit D1.
const STATS_TTL_S = 300;
const STATS_CACHE_KEY = "https://stats.internal/v2/all";
const HISTORY_DAYS = 180;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/ping") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { Allow: "POST" },
        });
      }
      return handlePing(request, env);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    if (path === "/" || path === "/stats") {
      return new Response(STATS_PAGE, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "Content-Security-Policy":
            "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src https://img.shields.io",
        },
      });
    }

    if (path === "/api/stats") {
      try {
        return json(await getStats(env, ctx), STATS_TTL_S);
      } catch {
        return new Response("Server error", { status: 500 });
      }
    }

    // /badge/<app>/<metric>  ->  shields.io endpoint JSON
    const badge = path.match(/^\/badge\/([a-z0-9_-]{1,40})\/([a-z0-9-]{1,20})$/);
    if (badge) {
      try {
        return json(badgeFor(await getStats(env, ctx), badge[1], badge[2]), STATS_TTL_S);
      } catch {
        return new Response("Server error", { status: 500 });
      }
    }

    return new Response("Not found", { status: 404 });
  },

  // Daily cron (see wrangler.jsonc): stores per-app counts only - no IDs,
  // versions or anything else about a single install.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(snapshot(env, controller.scheduledTime));
  },
};

async function snapshot(env, scheduledTime) {
  // Runs just after midnight UTC; the row describes the day that just ended.
  const day = new Date(scheduledTime - 60 * 60 * 1000).toISOString().slice(0, 10);
  const iso = (ms) => new Date(ms).toISOString();
  await env.DB.prepare(
    `INSERT OR REPLACE INTO daily_stats (day, app, total, active7, active30)
     SELECT ?1, app, COUNT(*), SUM(last_seen >= ?2), SUM(last_seen >= ?3)
       FROM installs
      GROUP BY app`
  ).bind(day, iso(scheduledTime - 7 * DAY_MS), iso(scheduledTime - 30 * DAY_MS)).run();
}

async function handlePing(request, env) {
  const text = await request.text();
  if (text.length > 512) {
    return new Response("Payload too large", { status: 413 });
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const { id, app, version } = data ?? {};
  if (
    typeof id !== "string" || !UUID_RE.test(id) ||
    typeof app !== "string" || !APP_RE.test(app) ||
    typeof version !== "string" || !VERSION_RE.test(version)
  ) {
    return new Response("Bad request", { status: 400 });
  }

  const installId = id.toLowerCase();
  const now = new Date();

  try {
    // Skip the write if nothing changed recently (keeps writes low).
    const existing = await env.DB
      .prepare("SELECT version, last_seen FROM installs WHERE id = ?1")
      .bind(installId)
      .first();

    if (
      existing &&
      existing.version === version &&
      now.getTime() - Date.parse(existing.last_seen) < SKIP_WINDOW_MS
    ) {
      return new Response(null, { status: 204 });
    }

    await env.DB
      .prepare(
        `INSERT INTO installs (id, app, version, first_seen, last_seen)
         VALUES (?1, ?2, ?3, ?4, ?4)
         ON CONFLICT(id) DO UPDATE SET
           app = excluded.app,
           version = excluded.version,
           last_seen = excluded.last_seen`
      )
      .bind(installId, app, version, now.toISOString())
      .run();
  } catch {
    return new Response("Server error", { status: 500 });
  }

  return new Response(null, { status: 204 });
}

// ---------------------------------------------------------------- stats

async function getStats(env, ctx) {
  const cache = caches.default;
  const key = new Request(STATS_CACHE_KEY);
  const hit = await cache.match(key);
  if (hit) return hit.json();

  const stats = await computeStats(env);
  ctx.waitUntil(
    cache.put(
      key,
      new Response(JSON.stringify(stats), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${STATS_TTL_S}`,
        },
      })
    )
  );
  return stats;
}

async function computeStats(env) {
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const d7 = iso(now - 7 * DAY_MS);
  const d30 = iso(now - 30 * DAY_MS);

  // Monday (UTC) of the current week, then back WEEKS_SHOWN - 1 weeks.
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const thisMonday = today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY_MS;
  const firstMonday = thisMonday - (WEEKS_SHOWN - 1) * 7 * DAY_MS;
  const weeks = [];
  for (let i = 0; i < WEEKS_SHOWN; i++) {
    weeks.push(iso(firstMonday + i * 7 * DAY_MS).slice(0, 10));
  }

  // Timestamps are ISO-8601 UTC strings, so string comparison is time order.
  const [summary, versions, weekly] = await env.DB.batch([
    env.DB.prepare(
      `SELECT app,
              COUNT(*)                AS total,
              SUM(last_seen  >= ?1)   AS active7,
              SUM(last_seen  >= ?2)   AS active30,
              SUM(first_seen >= ?1)   AS new7,
              SUM(first_seen >= ?2)   AS new30,
              MIN(first_seen)         AS since
         FROM installs
        GROUP BY app`
    ).bind(d7, d30),
    env.DB.prepare(
      `SELECT app, version, COUNT(*) AS n
         FROM installs
        WHERE last_seen >= ?1
        GROUP BY app, version`
    ).bind(d7),
    env.DB.prepare(
      // date(x, '-6 days', 'weekday 1') = the Monday on or before x
      `SELECT app, date(first_seen, '-6 days', 'weekday 1') AS week, COUNT(*) AS n
         FROM installs
        WHERE first_seen >= ?1
        GROUP BY app, week`
    ).bind(iso(firstMonday)),
  ]);

  const apps = {};
  for (const r of summary.results) {
    apps[r.app] = {
      app: r.app,
      total: r.total,
      active7: r.active7 ?? 0,
      active30: r.active30 ?? 0,
      new7: r.new7 ?? 0,
      new30: r.new30 ?? 0,
      since: r.since,
      latestVersion: null,
      onLatest: 0,
      versions: [],
      history: [],
      weekly: weeks.map((week) => ({ week, new: 0, cumulative: 0 })),
    };
  }

  for (const r of versions.results) {
    apps[r.app]?.versions.push({ version: r.version, installs: r.n });
  }

  for (const r of weekly.results) {
    const w = apps[r.app]?.weekly.find((x) => x.week === r.week);
    if (w) w.new = r.n;
  }

  // Separate from the batch: the page keeps working if daily_stats does not
  // exist yet.
  try {
    const { results } = await env.DB.prepare(
      `SELECT day, app, total, active7, active30
         FROM daily_stats
        WHERE day >= ?1
        ORDER BY day`
    ).bind(iso(now - HISTORY_DAYS * DAY_MS).slice(0, 10)).all();
    for (const r of results) {
      apps[r.app]?.history.push({ day: r.day, total: r.total, active7: r.active7, active30: r.active30 });
    }
  } catch {
    // no history yet
  }

  for (const a of Object.values(apps)) {
    a.versions.sort((x, y) => compareVersions(y.version, x.version));
    if (a.versions.length) {
      a.latestVersion = a.versions[0].version;
      a.onLatest = a.versions[0].installs;
    }
    // Installs that existed before the chart window start the running total.
    let running = a.total - a.weekly.reduce((s, w) => s + w.new, 0);
    for (const w of a.weekly) {
      running += w.new;
      w.cumulative = running;
    }
  }

  return {
    generatedAt: iso(now),
    activeDefinition: "pinged within the last 7 days",
    apps: Object.values(apps).sort((x, y) => y.total - x.total),
  };
}

// "1.10.0" > "1.9.2"; a release beats its pre-release ("1.2.0" > "1.2.0-beta").
function compareVersions(a, b) {
  const parse = (v) => {
    const core = v.split("+")[0];
    const i = core.indexOf("-");
    return {
      main: (i < 0 ? core : core.slice(0, i)).replace(/^v/i, "").split("."),
      pre: i < 0 ? null : core.slice(i + 1),
    };
  };
  const A = parse(a);
  const B = parse(b);
  for (let k = 0; k < Math.max(A.main.length, B.main.length); k++) {
    const x = A.main[k] ?? "0";
    const y = B.main[k] ?? "0";
    const nx = Number(x);
    const ny = Number(y);
    const c = Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : x.localeCompare(y);
    if (c) return Math.sign(c);
  }
  if (A.pre === B.pre) return 0;
  if (A.pre === null) return 1;
  if (B.pre === null) return -1;
  return A.pre.localeCompare(B.pre, undefined, { numeric: true });
}

// ---------------------------------------------------------------- badges

const BADGES = {
  installs: (a) => ["installs", fmt(a.total)],
  active: (a) => ["active installs", fmt(a.active7)],
  "active-30d": (a) => ["active (30d)", fmt(a.active30)],
  "new-week": (a) => ["new this week", `+${fmt(a.new7)}`],
  "new-month": (a) => ["new this month", `+${fmt(a.new30)}`],
  version: (a) => ["latest in use", a.latestVersion ?? "n/a"],
  "on-latest": (a) => [
    "on latest",
    a.active7 ? `${Math.round((a.onLatest / a.active7) * 100)}%` : "n/a",
  ],
};

function badgeFor(stats, appName, metric) {
  const make = BADGES[metric];
  const app = stats.apps.find((a) => a.app === appName);
  if (!make || !app) {
    return {
      schemaVersion: 1,
      label: "installs",
      message: !make ? "unknown metric" : "unknown app",
      isError: true,
      color: "lightgrey",
    };
  }
  const [label, message] = make(app);
  return {
    schemaVersion: 1,
    label,
    message,
    color: "blue",
    cacheSeconds: 3600,
  };
}

function fmt(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e4) return `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function json(body, maxAge) {
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${maxAge}`,
      "Access-Control-Allow-Origin": "*",
    },
  });
}
