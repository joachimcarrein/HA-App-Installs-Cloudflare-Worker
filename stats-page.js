// Public stats page. Everything is inline (no external scripts); the page
// reads /api/stats and renders one tab per app. Tab = URL hash, so
// https://<worker>/#my_app links straight to an app.
export const STATS_PAGE = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>App install stats</title>
<style>
  :root {
    color-scheme: light;
    --surface-0: #f6f6f4;
    --surface-1: #ffffff;
    --border: #e4e4e0;
    --grid: #ececea;
    --text-primary: #191919;
    --text-secondary: #666666;
    --series-1: #257de0;
    --series-1-hover: #4f97e8;
    --accent: #257de0;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      color-scheme: dark;
      --surface-0: #111111;
      --surface-1: #191919;
      --border: #2c2c2c;
      --grid: #262626;
      --text-primary: #efefef;
      --text-secondary: #9c9c9c;
      --series-1: #338ced;
      --series-1-hover: #5ea6f2;
      --accent: #338ced;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--surface-0); color: var(--text-primary);
    font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  main { max-width: 1040px; margin: 0 auto; padding: 32px 20px 64px; }
  header { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
  h1 { font-size: 22px; margin: 0; }
  h2 { font-size: 15px; margin: 0 0 12px; }
  .muted { color: var(--text-secondary); }
  .small { font-size: 12px; }

  [role=tablist] { display: flex; gap: 4px; flex-wrap: wrap; margin: 24px 0 20px; border-bottom: 1px solid var(--border); }
  [role=tab] {
    appearance: none; background: none; border: 0; border-bottom: 2px solid transparent;
    color: var(--text-secondary); font: inherit; font-weight: 600; padding: 8px 12px; cursor: pointer; margin-bottom: -1px;
  }
  [role=tab]:hover { color: var(--text-primary); }
  [role=tab][aria-selected=true] { color: var(--text-primary); border-bottom-color: var(--accent); }
  [role=tab]:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

  .tiles { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; margin-bottom: 16px; }
  @media (max-width: 960px) { .tiles { grid-template-columns: repeat(3, 1fr); } }
  @media (max-width: 520px) { .tiles { grid-template-columns: repeat(2, 1fr); } }
  .tile, .card { background: var(--surface-1); border: 1px solid var(--border); border-radius: 10px; }
  .tile { padding: 14px 16px; }
  .tile .label { color: var(--text-secondary); font-size: 12px; }
  .tile .value { font-size: 26px; font-weight: 650; font-variant-numeric: tabular-nums; margin-top: 2px; }
  .tile .sub { color: var(--text-secondary); font-size: 12px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
  @media (max-width: 760px) { .grid2 { grid-template-columns: 1fr; } }
  .card { padding: 16px; position: relative; }
  .card.full { margin-bottom: 12px; }

  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .axis text { fill: var(--text-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
  .axis line { stroke: var(--grid); }
  .bar { fill: var(--series-1); pointer-events: none; }
  .hit:hover + .bar, .hit:focus + .bar { fill: var(--series-1-hover); }
  .hit { fill: transparent; cursor: default; }
  .hit:focus { outline: none; }
  .line { fill: none; stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; }
  .area { fill: var(--series-1); opacity: .10; }
  .cross { stroke: var(--text-secondary); stroke-width: 1; }
  .dot { fill: var(--series-1); stroke: var(--surface-1); stroke-width: 2; }

  .tip {
    position: absolute; pointer-events: none; background: var(--surface-1); border: 1px solid var(--border);
    border-radius: 8px; padding: 6px 10px; box-shadow: 0 4px 14px rgba(0,0,0,.12); white-space: nowrap; display: none; z-index: 2;
  }
  .tip strong { display: block; font-size: 15px; font-variant-numeric: tabular-nums; }

  .vrow { display: grid; grid-template-columns: minmax(80px, 140px) 1fr 84px; gap: 10px; align-items: center; margin: 6px 0; }
  .vrow .name { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 13px; overflow: hidden; text-overflow: ellipsis; }
  .vrow .track { height: 10px; }
  .vrow .fill { height: 10px; background: var(--series-1); border-radius: 0 4px 4px 0; min-width: 2px; }
  .vrow .num { text-align: right; font-variant-numeric: tabular-nums; }
  .tag { font-size: 11px; color: var(--text-secondary); border: 1px solid var(--border); border-radius: 99px; padding: 0 6px; margin-left: 6px; font-family: system-ui, sans-serif; }

  .badges { display: grid; gap: 10px; }
  .badge-row { display: grid; grid-template-columns: 170px 1fr auto; gap: 10px; align-items: center; }
  .badge-row img { height: 20px; }
  .badge-row code {
    font: 12px ui-monospace, SFMono-Regular, Consolas, monospace; background: var(--surface-0); border: 1px solid var(--border);
    border-radius: 6px; padding: 4px 8px; overflow-x: auto; white-space: nowrap; display: block;
  }
  button.copy {
    font: inherit; font-size: 12px; background: var(--surface-1); color: var(--text-primary); border: 1px solid var(--border);
    border-radius: 6px; padding: 4px 10px; cursor: pointer;
  }
  @media (max-width: 760px) { .badge-row { grid-template-columns: 1fr; } }

  details { margin-top: 12px; }
  summary { cursor: pointer; color: var(--text-secondary); font-size: 12px; }
  table { border-collapse: collapse; margin-top: 8px; font-variant-numeric: tabular-nums; font-size: 13px; }
  th, td { padding: 3px 14px 3px 0; text-align: right; border-bottom: 1px solid var(--grid); }
  th:first-child, td:first-child { text-align: left; }
  th { color: var(--text-secondary); font-weight: 500; }
  .empty { padding: 48px 0; text-align: center; }
</style>
</head>
<body>
<main>
  <header>
    <h1>App install stats</h1>
    <span class="muted small" id="updated"></span>
  </header>
  <div role="tablist" id="tabs" aria-label="Apps"></div>
  <section id="panel" role="tabpanel" aria-live="polite"><p class="muted empty">Loading…</p></section>
  <p class="muted small">
    An install is one anonymous ID. <b>Active</b> = sent a ping in the last 7 days (30-day figure shown alongside).
    "New" counts installs first seen in that period. Weeks start on Monday (UTC). Data refreshes every few minutes.
  </p>
</main>
<div class="tip" id="tip"></div>

<script>
(function () {
  var stats = null;
  var tip = document.getElementById("tip");
  var SVGNS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function sv(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
    return n;
  }
  var nf = new Intl.NumberFormat();
  function num(n) { return nf.format(n); }
  function pct(a, b) { return b ? Math.round(a / b * 100) + "%" : "–"; }
  function shortDate(iso) {
    return new Date(iso + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  }
  function longDate(iso) {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  }

  // ---- tooltip -------------------------------------------------------
  function showTip(evt, value, label) {
    tip.textContent = "";
    tip.appendChild(el("strong", {}, value));
    tip.appendChild(el("span", { "class": "muted small" }, label));
    tip.style.display = "block";
    var x, y;
    if (evt.clientX != null && evt.type !== "focus") { x = evt.pageX; y = evt.pageY; }
    else { var r = evt.target.getBoundingClientRect(); x = r.left + r.width / 2 + scrollX; y = r.top + scrollY; }
    var w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(x - w / 2, document.documentElement.clientWidth - w - 8)) + "px";
    tip.style.top = (y - tip.offsetHeight - 14) + "px";
  }
  function hideTip() { tip.style.display = "none"; }

  // ---- scales --------------------------------------------------------
  function niceTicks(max) {
    if (max <= 0) return [0, 1];
    var raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).find(function (s) { return s >= raw; });
    step = Math.max(1, step);
    var ticks = [];
    for (var v = 0; v <= max + step * 0.999; v += step) ticks.push(v);
    return ticks;
  }
  var H = 200, M = { l: 40, r: 8, t: 10, b: 22 };
  function frame(values, dates, W) {
    W = W || 480;
    var ticks = niceTicks(Math.max.apply(null, values));
    var top = ticks[ticks.length - 1];
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "img" });
    var axis = sv("g", { "class": "axis" });
    ticks.forEach(function (t) {
      var y = M.t + (H - M.t - M.b) * (1 - t / top);
      axis.appendChild(sv("line", { x1: M.l, x2: W - M.r, y1: y, y2: y }));
      var tx = sv("text", { x: M.l - 6, y: y + 4, "text-anchor": "end" }); tx.textContent = num(t);
      axis.appendChild(tx);
    });
    var bw = (W - M.l - M.r) / dates.length;
    var every = Math.max(1, Math.ceil(dates.length / 6));
    dates.forEach(function (w, i) {
      if (i % every !== (dates.length - 1) % every) return;
      var tx = sv("text", { x: M.l + bw * (i + 0.5), y: H - 6, "text-anchor": "middle" });
      tx.textContent = shortDate(w);
      axis.appendChild(tx);
    });
    svg.appendChild(axis);
    return { svg: svg, W: W, y: function (v) { return M.t + (H - M.t - M.b) * (1 - v / top); }, bw: bw };
  }

  // Weekly new installs: bars with a per-bar hover/focus tooltip.
  function barChart(weekly) {
    var f = frame(weekly.map(function (w) { return w.new; }), weekly.map(function (w) { return w.week; }));
    var base = f.y(0);
    weekly.forEach(function (w, i) {
      var x = M.l + f.bw * i + 1, bw = Math.max(1, f.bw - 2), y = f.y(w.new), h = base - y;
      var hit = sv("rect", { "class": "hit", x: M.l + f.bw * i, y: M.t, width: f.bw, height: base - M.t, tabindex: 0 });
      var label = "new installs · week of " + shortDate(w.week);
      hit.setAttribute("aria-label", w.new + " " + label);
      hit.addEventListener("pointermove", function (e) { showTip(e, num(w.new), label); });
      hit.addEventListener("focus", function (e) { showTip(e, num(w.new), label); });
      hit.addEventListener("pointerleave", hideTip);
      hit.addEventListener("blur", hideTip);
      f.svg.appendChild(hit);
      if (h > 0) {
        var r = Math.min(4, h, bw / 2);
        f.svg.appendChild(sv("path", {
          "class": "bar",
          d: "M" + x + "," + base + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y +
             "H" + (x + bw - r) + "Q" + (x + bw) + "," + y + " " + (x + bw) + "," + (y + r) + "V" + base + "Z"
        }));
      } else {
        f.svg.appendChild(sv("rect", { "class": "bar", x: x, y: base - 1, width: bw, height: 1, opacity: .35 }));
      }
    });
    return f.svg;
  }

  // Total installs over time: line + crosshair snapping to the nearest week.
  function lineChart(dates, vals, tipLabel, width) {
    var f = frame(vals, dates, width), W = f.W;
    var xs = dates.map(function (_, i) { return M.l + f.bw * (i + 0.5); });
    var pts = xs.map(function (x, i) { return x + "," + f.y(vals[i]); }).join(" L");
    f.svg.appendChild(sv("path", { "class": "area", d: "M" + xs[0] + "," + f.y(0) + " L" + pts + " L" + xs[xs.length - 1] + "," + f.y(0) + "Z" }));
    f.svg.appendChild(sv("path", { "class": "line", d: "M" + pts }));
    var cross = sv("line", { "class": "cross", y1: M.t, y2: f.y(0), visibility: "hidden" });
    var dot = sv("circle", { "class": "dot", r: 4.5, visibility: "hidden" });
    f.svg.appendChild(cross); f.svg.appendChild(dot);
    var hit = sv("rect", { "class": "hit", x: M.l, y: M.t, width: W - M.l - M.r, height: f.y(0) - M.t });
    hit.addEventListener("pointermove", function (e) {
      var r = f.svg.getBoundingClientRect();
      var px = (e.clientX - r.left) * (W / r.width);
      var i = Math.max(0, Math.min(xs.length - 1, Math.round((px - M.l) / f.bw - 0.5)));
      cross.setAttribute("x1", xs[i]); cross.setAttribute("x2", xs[i]); cross.setAttribute("visibility", "visible");
      dot.setAttribute("cx", xs[i]); dot.setAttribute("cy", f.y(vals[i])); dot.setAttribute("visibility", "visible");
      showTip(e, num(vals[i]), tipLabel(i));
    });
    hit.addEventListener("pointerleave", function () {
      cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); hideTip();
    });
    f.svg.appendChild(hit);
    return f.svg;
  }

  function dataTable(heads, rows) {
    var d = el("details"); d.appendChild(el("summary", {}, "Show data table"));
    var t = el("table"), hr = el("tr");
    heads.forEach(function (h) { hr.appendChild(el("th", {}, h)); });
    t.appendChild(hr);
    rows.slice().reverse().forEach(function (cells) {
      var tr = el("tr");
      cells.forEach(function (c, i) { tr.appendChild(el("td", {}, i ? num(c) : c)); });
      t.appendChild(tr);
    });
    d.appendChild(t);
    return d;
  }

  function tile(label, value, sub) {
    var t = el("div", { "class": "tile" });
    t.appendChild(el("div", { "class": "label" }, label));
    t.appendChild(el("div", { "class": "value" }, value));
    if (sub) t.appendChild(el("div", { "class": "sub" }, sub));
    return t;
  }

  function card(title, cls) {
    var c = el("div", { "class": "card" + (cls ? " " + cls : "") });
    c.appendChild(el("h2", {}, title));
    return c;
  }

  // ---- one app ---------------------------------------------------------
  function render(a) {
    var p = document.getElementById("panel");
    p.textContent = "";

    var tiles = el("div", { "class": "tiles" });
    tiles.appendChild(tile("Total installs", num(a.total), "since " + longDate(a.since)));
    tiles.appendChild(tile("Active (7 days)", num(a.active7), pct(a.active7, a.total) + " of all installs"));
    tiles.appendChild(tile("Active (30 days)", num(a.active30), pct(a.active30, a.total) + " of all installs"));
    tiles.appendChild(tile("New (7 days)", "+" + num(a.new7)));
    tiles.appendChild(tile("New (30 days)", "+" + num(a.new30)));
    tiles.appendChild(tile("Latest version in use", a.latestVersion || "–",
      a.latestVersion ? pct(a.onLatest, a.active7) + " of active installs" : ""));
    p.appendChild(tiles);

    var g = el("div", { "class": "grid2" });
    var c1 = card("New installs per week"); c1.appendChild(barChart(a.weekly)); g.appendChild(c1);
    var weeks = a.weekly.map(function (w) { return w.week; });
    var c2 = card("Total installs");
    c2.appendChild(lineChart(weeks, a.weekly.map(function (w) { return w.cumulative; }),
      function (i) { return "total installs · end of week of " + shortDate(weeks[i]); }));
    c2.appendChild(dataTable(["Week of", "New installs", "Total installs"],
      a.weekly.map(function (w) { return [w.week, w.new, w.cumulative]; })));
    g.appendChild(c2);
    p.appendChild(g);

    var hc = card("Active installs (7 days), per day", "full");
    var h = a.history;
    if (h.length < 2) {
      hc.appendChild(el("p", { "class": "muted" }, h.length
        ? "History started on " + h[0].day + ". The chart appears after the second daily snapshot."
        : "No daily history yet. A snapshot is taken every night just after midnight (UTC)."));
    } else {
      var days = h.map(function (x) { return x.day; });
      hc.appendChild(lineChart(days, h.map(function (x) { return x.active7; }),
        function (i) { return "active installs · " + shortDate(days[i]); }, 980));
      hc.appendChild(dataTable(["Day", "Active (7 days)", "Active (30 days)", "Total installs"],
        h.map(function (x) { return [x.day, x.active7, x.active30, x.total]; })));
    }
    p.appendChild(hc);

    var vc = card("Versions of active installs (7 days)", "full");
    if (!a.versions.length) vc.appendChild(el("p", { "class": "muted" }, "No active installs."));
    var vmax = Math.max.apply(null, a.versions.map(function (v) { return v.installs; }).concat([1]));
    a.versions.slice(0, 12).forEach(function (v, i) {
      var row = el("div", { "class": "vrow" });
      var name = el("div", { "class": "name" }, v.version);
      if (i === 0) name.appendChild(el("span", { "class": "tag" }, "latest"));
      row.appendChild(name);
      var track = el("div", { "class": "track" }), fill = el("div", { "class": "fill" });
      fill.style.width = (v.installs / vmax * 100) + "%";
      track.appendChild(fill); row.appendChild(track);
      row.appendChild(el("div", { "class": "num" }, num(v.installs) + " · " + pct(v.installs, a.active7)));
      vc.appendChild(row);
    });
    if (a.versions.length > 12) {
      var rest = a.versions.slice(12).reduce(function (s, v) { return s + v.installs; }, 0);
      vc.appendChild(el("p", { "class": "muted small" }, (a.versions.length - 12) + " older versions: " + num(rest) + " installs"));
    }
    p.appendChild(vc);

    var bc = card("README badges", "full");
    bc.appendChild(el("p", { "class": "muted small" }, "Paste into a GitHub README. Badges are rendered by shields.io and refresh about once an hour."));
    var list = el("div", { "class": "badges" });
    [["installs", "Total installs"], ["active", "Active installs"], ["new-week", "New this week"],
     ["new-month", "New this month"], ["version", "Latest version"], ["on-latest", "% on latest"]].forEach(function (b) {
      var endpoint = location.origin + "/badge/" + a.app + "/" + b[0];
      var img = "https://img.shields.io/endpoint?url=" + encodeURIComponent(endpoint);
      // Linked badge: clicking it on GitHub opens this app's tab.
      var md = "[![" + b[1] + "](" + img + ")](" + location.origin + "/#" + a.app + ")";
      var row = el("div", { "class": "badge-row" });
      var pic = el("img", { src: img, alt: b[1] });
      row.appendChild(el("div")).appendChild(pic);
      row.appendChild(el("code", {}, md));
      var btn = el("button", { "class": "copy", type: "button" }, "Copy");
      btn.addEventListener("click", function () {
        navigator.clipboard.writeText(md).then(function () {
          btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1200);
        });
      });
      row.appendChild(btn);
      list.appendChild(row);
    });
    bc.appendChild(list);
    p.appendChild(bc);
  }

  // ---- tabs ------------------------------------------------------------
  function select(name) {
    var apps = stats.apps;
    var a = apps.find(function (x) { return x.app === name; }) || apps[0];
    document.querySelectorAll("[role=tab]").forEach(function (t) {
      var on = t.dataset.app === a.app;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
    });
    document.title = a.app + " · App install stats";
    render(a);
  }

  function buildTabs() {
    var bar = document.getElementById("tabs");
    stats.apps.forEach(function (a, i) {
      var t = el("button", { role: "tab", type: "button", "data-app": a.app }, a.app);
      t.addEventListener("click", function () { location.hash = a.app; });
      t.addEventListener("keydown", function (e) {
        var tabs = Array.prototype.slice.call(bar.children), k = tabs.indexOf(t);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          var n = tabs[(k + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
          n.focus(); location.hash = n.dataset.app;
        }
      });
      bar.appendChild(t);
    });
  }

  fetch("/api/stats").then(function (r) {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }).then(function (s) {
    stats = s;
    document.getElementById("updated").textContent = "Updated " + new Date(s.generatedAt).toLocaleString();
    if (!s.apps.length) {
      document.getElementById("panel").textContent = "";
      document.getElementById("panel").appendChild(el("p", { "class": "muted empty" }, "No installs recorded yet."));
      return;
    }
    buildTabs();
    window.addEventListener("hashchange", function () { select(decodeURIComponent(location.hash.slice(1))); });
    select(decodeURIComponent(location.hash.slice(1)));
  }).catch(function () {
    document.getElementById("panel").textContent = "";
    document.getElementById("panel").appendChild(el("p", { "class": "muted empty" }, "Could not load stats."));
  });
})();
</script>
</body>
</html>`;
