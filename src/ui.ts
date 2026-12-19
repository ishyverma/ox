/**
 * The dashboard page: one string, no build step, no framework, no network
 * calls but its own. A showcase that needs `npm install` to look at is a
 * showcase nobody looks at.
 */
export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ox</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #fbfaf8; --panel: #fff; --ink: #1a1915; --soft: #6b6862;
    --line: #e6e2da; --good: #2f7d4f; --bad: #b4452f; --warn: #946a1f; --accent: #3b4a6b;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #16151a; --panel: #1e1d24; --ink: #efece6; --soft: #9b968d;
            --line: #2e2c36; --good: #6fc08c; --bad: #e08a72; --warn: #d7ad5c; --accent: #94a8d0; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink);
         font: 15px/1.55 ui-sans-serif, -apple-system, "Segoe UI", system-ui, sans-serif; }
  header { display: flex; gap: 1rem; align-items: baseline; flex-wrap: wrap;
           padding: 1.4rem 1.6rem; border-bottom: 1px solid var(--line); }
  h1 { font-size: 1.15rem; margin: 0; letter-spacing: .02em; }
  h1 span { color: var(--soft); font-weight: 400; }
  main { padding: 1.6rem; display: grid; gap: 1.6rem; max-width: 1180px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: .9rem; }
  .tile { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: .9rem 1rem; }
  .tile b { display: block; font-size: 1.7rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .tile span { color: var(--soft); font-size: .78rem; text-transform: uppercase; letter-spacing: .07em; }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
  section > h2 { margin: 0; padding: .85rem 1rem; font-size: .8rem; text-transform: uppercase;
                 letter-spacing: .08em; color: var(--soft); border-bottom: 1px solid var(--line); font-weight: 600; }
  table { width: 100%; border-collapse: collapse; font-size: .9rem; }
  td, th { padding: .6rem 1rem; text-align: left; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--soft); font-weight: 600; }
  tr:last-child td { border-bottom: 0; }
  .pill { display: inline-block; padding: .08rem .5rem; border-radius: 999px; font-size: .72rem;
          border: 1px solid currentColor; white-space: nowrap; }
  .good { color: var(--good); } .bad { color: var(--bad); } .warn { color: var(--warn); } .soft { color: var(--soft); }
  a { color: var(--accent); }
  .empty { padding: 1.6rem 1rem; color: var(--soft); }
  .bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; margin-top: .45rem; }
  .bar i { display: block; height: 100%; background: var(--good); }
  input, select { font: inherit; padding: .4rem .6rem; border: 1px solid var(--line);
                  border-radius: 7px; background: var(--panel); color: var(--ink); }
  .row { display: flex; gap: .6rem; padding: .85rem 1rem; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .85em; }
  .note b { font-weight: 600; }
  .note p { margin: .2rem 0 0; color: var(--soft); }
  .demo { border: 1px dashed var(--warn); color: var(--warn); border-radius: 10px; padding: .7rem 1rem; font-size: .9rem; }
  #curve { padding: 1rem; }
  #curve svg { width: 100%; height: auto; display: block; }
  .legend { display: flex; gap: 1.1rem; flex-wrap: wrap; font-size: .78rem; color: var(--soft); padding: 0 1rem 1rem; }
  .legend i { display: inline-block; width: .7rem; height: .7rem; border-radius: 2px; margin-right: .35rem; vertical-align: -1px; }
</style>
</head>
<body>
<header>
  <h1>ox <span id="scope">— all repositories</span></h1>
  <select id="repo"><option value="">all repositories</option></select>
  <span class="soft" id="clock"></span>
</header>

<main>
  <div id="demo" class="demo" hidden>Demo data. Everything on this page is invented, to show what ox's memory looks like. Run <span class="mono">ox serve</span> for real work.</div>
  <div class="tiles" id="tiles"></div>

  <section>
    <h2>Is it getting better?</h2>
    <div id="curve"></div>
  </section>

  <section>
    <h2>What it has learned</h2>
    <div class="row">
      <input id="probe" placeholder="Try a task — see what it would be told before starting" style="flex:1;min-width:16rem">
      <label class="soft"><input type="checkbox" id="retired"> show retired</label>
    </div>
    <div id="memories"></div>
  </section>

  <section>
    <h2>Tasks</h2>
    <div id="episodes"></div>
  </section>
</main>

<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ago = (iso) => {
  const secs = (Date.now() - Date.parse(iso)) / 1000;
  if (secs < 90) return Math.max(0, Math.round(secs)) + "s ago";
  if (secs < 5400) return Math.round(secs / 60) + "m ago";
  if (secs < 172800) return Math.round(secs / 3600) + "h ago";
  return Math.round(secs / 86400) + "d ago";
};
const repoParam = () => ($("repo").value ? "?repo=" + encodeURIComponent($("repo").value) : "");
const get = (path) => fetch(path).then((r) => r.json());

const VERDICT = {
  merged_clean: ["good", "merged"],
  merged_edited: ["warn", "merged, edited"],
  closed: ["bad", "closed"],
  reverted: ["bad", "reverted"],
  open: ["soft", "open"],
};
const STATUS = {
  shipped: ["good", "shipped"], answered: ["soft", "asked"],
  failed: ["bad", "failed"], abandoned: ["warn", "gave up"], running: ["warn", "running"],
};

async function draw() {
  const scope = repoParam();
  const [overview, episodes, memories, curve] = await Promise.all([
    get("/api/overview" + scope),
    get("/api/episodes" + scope),
    get("/api/memories" + (scope ? scope + "&" : "?") + "retired=" + ($("retired").checked ? "1" : "0")),
    get("/api/curve" + scope),
  ]);
  drawCurve(curve);

  $("demo").hidden = !overview.demo;
  if ($("repo").options.length === 1) {
    for (const name of overview.repos) $("repo").add(new Option(name, name));
  }
  $("scope").textContent = $("repo").value ? "— " + $("repo").value : "— all repositories";

  const s = overview.stats;
  const rate = s.successRate === null ? "—" : Math.round(s.successRate * 100) + "%";
  $("tiles").innerHTML = [
    tile(s.total, "tasks"),
    tile(s.shipped, "pull requests"),
    tile(rate, "merged of graded", s.successRate === null ? 0 : s.successRate),
    tile(overview.memory.live, "things known"),
    tile(overview.memory.proved, "notes proved"),
    tile("$" + s.spentToday.toFixed(2), "spent today of $" + s.dailyBudget.toFixed(0), Math.min(1, s.spentToday / s.dailyBudget)),
  ].join("");

  $("memories").innerHTML = memories.length === 0
    ? '<p class="empty">Nothing yet. ox writes a note when it learns something worth keeping.</p>'
    : table(["kind", "subject", "", "record"], memories.map((m) => [
        '<span class="pill">' + esc(m.kind) + "</span>",
        '<span class="mono">' + esc(m.repo) + "</span>",
        '<div class="note"><b>' + esc(m.subject) + "</b><p>" + esc(m.body) + "</p>" +
          (m.retiredAt ? '<p class="' + (String(m.retiredCause).startsWith("now in CLAUDE.md") ? "good" : "bad") + '">retired — ' + esc(m.retiredCause) + "</p>" : "") +
          (m.graduatedPr > 0 && !m.retiredAt ? '<p class="warn">proposed for CLAUDE.md in #' + m.graduatedPr + "</p>" : "") +
          (m.graduatedPr < 0 ? '<p class="soft">kept with ox: the owner closed #' + -m.graduatedPr + "</p>" : "") + "</div>",
        (m.helped ? '<span class="good">+' + m.helped + "</span> " : "") +
          (m.hurt ? '<span class="bad">−' + m.hurt + "</span>" : "") ||
          '<span class="soft">untested</span>',
      ]));

  $("episodes").innerHTML = episodes.length === 0
    ? '<p class="empty">No tasks yet. Message the bot.</p>'
    : table(["when", "repo", "task", "result"], episodes.map((e) => {
        const [cls, label] = e.verdict ? VERDICT[e.verdict] : (STATUS[e.status] || ["soft", e.status]);
        return [
          '<span class="soft">' + ago(e.startedAt) + "</span>",
          '<span class="mono">' + esc(e.repo) + "</span>",
          (e.kind === "graduation" ? '<span class="pill warn">graduation</span> ' : "") + esc(e.request).slice(0, 160) + (e.summary ? '<p class="soft" style="margin:.2rem 0 0">' + esc(e.summary).slice(0, 200) + "</p>" : ""),
          '<span class="pill ' + cls + '">' + label + "</span>" +
            (e.prUrl ? ' <a href="' + esc(e.prUrl) + '" target="_blank" rel="noreferrer">#' + e.prNumber + "</a>" : ""),
        ];
      }));

  $("clock").textContent = "updated " + new Date().toLocaleTimeString();
}

// Stacked bars of graded work per week, and the clean-merge rate as a line over
// them. Plain SVG: the dashboard has no dependencies and this is no reason to add one.
function drawCurve(weeks) {
  const graded = weeks.filter((w) => w.clean + w.edited + w.rejected > 0);
  if (graded.length === 0) {
    $("curve").innerHTML = '<p class="empty" style="padding:.6rem 0">No graded pull requests yet. The curve appears once GitHub has said what happened to a few.</p>';
    return;
  }
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  const W = 760, H = 220, pad = { l: 34, r: 40, t: 22, b: 28 };
  const max = Math.max(...weeks.map((w) => w.clean + w.edited + w.rejected), 1);
  const step = (W - pad.l - pad.r) / weeks.length;
  const bar = Math.min(38, step * 0.6);
  const y = (n) => pad.t + (H - pad.t - pad.b) * (1 - n / max);
  const yRate = (r) => pad.t + (H - pad.t - pad.b) * (1 - r);
  let svg = "";
  for (const t of [0, 0.5, 1]) {
    svg += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + yRate(t) + '" y2="' + yRate(t) + '" stroke="' + color("--line") + '"/>' +
      '<text x="' + (W - pad.r + 6) + '" y="' + (yRate(t) + 4) + '" font-size="11" fill="' + color("--soft") + '">' + Math.round(t * 100) + '%</text>';
  }
  const points = [];
  weeks.forEach((w, i) => {
    const x = pad.l + step * i + (step - bar) / 2;
    let top = H - pad.b;
    for (const [n, c] of [[w.clean, "--good"], [w.edited, "--warn"], [w.rejected, "--bad"]]) {
      if (!n) continue;
      const h = (H - pad.t - pad.b) * (n / max);
      top -= h;
      svg += '<rect x="' + x + '" y="' + top + '" width="' + bar + '" height="' + Math.max(h - 1, 1) + '" rx="2" fill="' + color(c) + '" opacity=".85"><title>' + w.week + ": " + n + '</title></rect>';
    }
    svg += '<text x="' + (x + bar / 2) + '" y="' + (H - 9) + '" font-size="11" text-anchor="middle" fill="' + color("--soft") + '">' + w.week.slice(5) + '</text>';
    // Bars are counts and the axis is a rate, so each bar says its own count
    // rather than letting its height be read against the percentage lines.
    const total = w.clean + w.edited + w.rejected;
    if (total > 0) {
      svg += '<text x="' + (x + bar / 2) + '" y="' + (top - 5) + '" font-size="11" text-anchor="middle" fill="' + color("--soft") + '">' + total + '</text>';
    }
    if (w.cleanRate !== null && w.cleanRate !== undefined) points.push([x + bar / 2, yRate(w.cleanRate)]);
  });
  if (points.length > 1) {
    svg += '<polyline fill="none" stroke="' + color("--accent") + '" stroke-width="2" points="' + points.map((p) => p.join(",")).join(" ") + '"/>';
  }
  for (const [px, py] of points) svg += '<circle cx="' + px + '" cy="' + py + '" r="3.5" fill="' + color("--accent") + '"/>';
  $("curve").innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Graded pull requests per week">' + svg + "</svg>" +
    '<div class="legend"><span><i style="background:var(--good)"></i>merged untouched</span>' +
    '<span><i style="background:var(--warn)"></i>merged after your edits</span>' +
    '<span><i style="background:var(--bad)"></i>closed</span>' +
    '<span><i style="background:var(--accent)"></i>share merged untouched</span></div>';
}

function tile(value, label, fraction) {
  return '<div class="tile"><b>' + esc(value) + "</b><span>" + esc(label) + "</span>" +
    (fraction === undefined ? "" : '<div class="bar"><i style="width:' + Math.round(fraction * 100) + '%"></i></div>') + "</div>";
}

function table(headers, rows) {
  return "<table><thead><tr>" + headers.map((h) => "<th>" + esc(h) + "</th>").join("") + "</tr></thead><tbody>" +
    rows.map((cells) => "<tr>" + cells.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") +
    "</tbody></table>";
}

// Typing a task shows exactly what the model would be handed before it starts.
// It is the view that makes the ranking legible instead of mysterious.
let probing;
$("probe").addEventListener("input", () => {
  clearTimeout(probing);
  probing = setTimeout(async () => {
    const about = $("probe").value.trim();
    if (!about) return draw();
    const scope = repoParam();
    const found = await get("/api/recall" + (scope ? scope + "&" : "?") + "about=" + encodeURIComponent(about));
    $("memories").innerHTML = found.length === 0
      ? '<p class="empty">Nothing recalled for that. The model would start cold.</p>'
      : table(["kind", "score", "what it would be told"], found.map((m) => [
          '<span class="pill">' + esc(m.kind) + "</span>",
          '<span class="mono">' + m.score.toFixed(2) + "</span>",
          '<div class="note"><b>' + esc(m.subject) + "</b><p>" + esc(m.body) + "</p></div>",
        ]));
  }, 220);
});

$("repo").addEventListener("change", draw);
$("retired").addEventListener("change", draw);
draw();
setInterval(() => { if (!$("probe").value.trim()) draw(); }, 4000);
</script>
</body>
</html>`;
