const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const APP_RE = /^[a-z0-9_-]{1,40}$/;
const VERSION_RE = /^[0-9A-Za-z.+-]{1,32}$/;
const SKIP_WINDOW_MS = 20 * 60 * 60 * 1000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/ping") {
      return new Response("Not found", { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "POST" },
      });
    }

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
  },
};
