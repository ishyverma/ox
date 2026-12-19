/**
 * The dashboard page: one string, no build step, no framework, no network
 * calls but its own. A showcase that needs `npm install` to look at is a
 * showcase nobody looks at.
 *
 * The page script is written without template literals or backslashes, because
 * it lives inside one: a stray backtick or escape here breaks the whole page.
 */

const ICONS = {
  logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="6.5" height="6.5" rx="3.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="3.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="3.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="3.2"/></svg>',
  tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="3.5" width="16" height="17" rx="4"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4"/></svg>',
  memory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3 3 7.5l9 4.5 9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6" rx="1.2"/><rect x="10.5" y="6" width="3" height="11" rx="1.2"/><rect x="15.5" y="8.5" width="3" height="8.5" rx="1.2"/></svg>',
  cap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M2.5 9 12 4.5 21.5 9 12 13.5 2.5 9Z"/><path d="M6.5 11v4.5c0 1.4 2.5 3 5.5 3s5.5-1.6 5.5-3V11M21.5 9v5"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.8v5M12 16.2v.1"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  probe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6"/><path d="m19.5 19.5-4.4-4.4M10.5 7.5v6M7.5 10.5h6"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h15l-4-4M20 15H5l4 4"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg>',
  repo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5v-15Z"/><path d="M5 20.5A2.5 2.5 0 0 1 7.5 18H19v3H7.5"/></svg>',
  coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/></svg>',
  pr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="6.5" cy="5.5" r="2.3"/><circle cx="6.5" cy="18.5" r="2.3"/><circle cx="17.5" cy="18.5" r="2.3"/><path d="M6.5 7.8v8.4M17.5 16.2V10a3 3 0 0 0-3-3h-4m0 0 2.3-2.3M10.5 7l2.3 2.3"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.3 1 2.1h5c0-.8.3-1.6 1-2.1A6 6 0 0 0 12 3Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.2 2.6 2.6 4.8-5.3"/></svg>',
  github: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5a9.5 9.5 0 0 0-3 18.5c.5.1.6-.2.6-.5v-1.7c-2.6.6-3.2-1.2-3.2-1.2-.4-1.1-1-1.4-1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1 2.8.8.1-.6.3-1 .6-1.3-2.1-.2-4.3-1-4.3-4.7 0-1 .4-1.9 1-2.6-.1-.2-.4-1.2.1-2.6 0 0 .8-.3 2.6 1a9 9 0 0 1 4.8 0c1.8-1.3 2.6-1 2.6-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.6 1 2.6 0 3.7-2.2 4.5-4.3 4.7.3.3.6.9.6 1.8v2.7c0 .3.2.6.7.5A9.5 9.5 0 0 0 12 2.5Z"/></svg>',
};

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ox — dashboard</title>
<style>
  :root {
    color-scheme: light;
    --bg: #efefed; --panel: #ffffff; --well: #f6f6f4; --ink: #141414; --mute: #7d7b76; --faint: #a9a7a1;
    --line: #ebeae6; --strong: #161616; --on-strong: #ffffff;
    --accent: #ea5a28; --accent-2: #f5814f; --accent-soft: #fde9df;
    --good: #1f9d63; --good-soft: #e2f4ea; --bad: #e0483e; --bad-soft: #fde6e3; --warn: #d99a0e;
    --shadow: 0 1px 2px rgba(20,20,20,.04), 0 6px 24px rgba(20,20,20,.04);
  }
  [data-theme="dark"] {
    color-scheme: dark;
    --bg: #0e0e10; --panel: #18181b; --well: #202024; --ink: #f2f1ee; --mute: #9b9993; --faint: #6c6a66;
    --line: #29292e; --strong: #f2f1ee; --on-strong: #141414;
    --accent-soft: #3a1f14; --good-soft: #13291f; --bad-soft: #321716;
    --shadow: none;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--ink);
         font: 15px/1.5 "Inter", ui-sans-serif, -apple-system, "SF Pro Text", "Segoe UI", system-ui, sans-serif;
         -webkit-font-smoothing: antialiased; }
  svg { width: 20px; height: 20px; display: block; }
  button { font: inherit; color: inherit; }
  a { color: inherit; }

  .shell { display: grid; grid-template-columns: 76px 1fr; gap: 22px; padding: 22px; max-width: 1480px; margin: 0 auto; }

  /* left rail */
  .rail { position: sticky; top: 22px; height: calc(100vh - 44px); display: flex; flex-direction: column; gap: 14px; align-items: center; }
  .rail .group { background: var(--panel); border-radius: 999px; padding: 8px; display: flex; flex-direction: column; gap: 6px; box-shadow: var(--shadow); }
  .rail .grow { flex: 1; }
  .ico { width: 44px; height: 44px; border-radius: 999px; display: grid; place-items: center; border: 0; background: transparent; color: var(--mute); cursor: pointer; transition: background .15s, color .15s; text-decoration: none; }
  .ico:hover { background: var(--well); color: var(--ink); }
  .ico.on { background: var(--strong); color: var(--on-strong); }

  /* top bar */
  .top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .pill { background: var(--panel); border-radius: 999px; box-shadow: var(--shadow); display: flex; align-items: center; }
  .brand { gap: 10px; padding: 8px 18px 8px 8px; font-weight: 650; font-size: 17px; letter-spacing: -.01em; }
  .brand .mark { width: 38px; height: 38px; border-radius: 999px; display: grid; place-items: center; color: #fff;
                 background: linear-gradient(140deg, var(--accent-2), var(--accent)); }
  .nav { padding: 6px; gap: 2px; margin: 0 auto; }
  .nav a { padding: 9px 18px; border-radius: 999px; color: var(--mute); text-decoration: none; font-size: 15px; }
  .nav a:hover { color: var(--ink); }
  .nav a.on { background: var(--strong); color: var(--on-strong); }
  .tools { padding: 6px; gap: 2px; }
  .tools .dot { position: relative; }
  .tools .dot::after { content: ""; position: absolute; top: 11px; right: 12px; width: 7px; height: 7px; border-radius: 9px; background: var(--accent); box-shadow: 0 0 0 2px var(--panel); }
  .who { gap: 10px; padding: 6px 16px 6px 6px; }
  .avatar { width: 38px; height: 38px; border-radius: 999px; display: grid; place-items: center; font-weight: 650;
            background: var(--accent-soft); color: var(--accent); text-transform: uppercase; }
  .who b { display: block; font-weight: 600; font-size: 14px; line-height: 1.2; }
  .who span { font-size: 12.5px; color: var(--mute); }
  .who select { border: 0; background: transparent; color: var(--mute); font: inherit; font-size: 12.5px; padding: 0; cursor: pointer; }

  .hello { margin: 34px 0 26px; }
  .hello h1 { font-size: 46px; line-height: 1.05; letter-spacing: -.035em; font-weight: 600; margin: 0; }
  .hello p { margin: 10px 0 0; color: var(--mute); font-size: 17px; }
  .demo { margin: 22px 0 0; display: flex; gap: 10px; align-items: center; border: 1px dashed var(--accent); color: var(--accent);
          background: var(--accent-soft); border-radius: 16px; padding: 10px 16px; font-size: 14px; }

  /* cards */
  .row { display: grid; gap: 22px; margin-bottom: 22px; }
  .row.one { grid-template-columns: minmax(300px, 1.05fr) minmax(320px, 1.05fr) minmax(340px, 1.2fr); }
  .row.two { grid-template-columns: minmax(300px, 1.05fr) 2.25fr; align-items: start; }
  .stack { display: grid; gap: 22px; }
  .card { background: var(--panel); border-radius: 28px; padding: 22px; box-shadow: var(--shadow); min-width: 0; }
  .card h2 { font-size: 21px; font-weight: 600; letter-spacing: -.015em; margin: 0; }
  .card h3 { font-size: 16px; font-weight: 600; margin: 0; }
  .sub { color: var(--mute); font-size: 14.5px; margin: 4px 0 0; }
  .well { background: var(--well); border-radius: 20px; padding: 16px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .label { color: var(--mute); font-size: 15px; }
  .big { font-size: 38px; font-weight: 650; letter-spacing: -.03em; line-height: 1.1; margin: 10px 0 8px; font-variant-numeric: tabular-nums; }
  .delta { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 8px; font-size: 13px; font-weight: 600; }
  .delta.up { background: var(--good-soft); color: var(--good); }
  .delta.down { background: var(--bad-soft); color: var(--bad); }
  .delta.flat { background: var(--well); color: var(--mute); }
  .note { color: var(--mute); font-size: 13.5px; margin-left: 6px; }
  .chip { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 10px; padding: 5px 10px; font-size: 13px; color: var(--mute); background: var(--panel); }

  .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 22px 0 20px; }
  .btn { display: inline-flex; justify-content: center; align-items: center; gap: 9px; height: 52px; border-radius: 999px; border: 0;
         cursor: pointer; font-size: 16px; font-weight: 500; text-decoration: none; }
  .btn.dark { background: var(--strong); color: var(--on-strong); }
  .btn.light { background: var(--well); color: var(--ink); }
  .btn:hover { filter: brightness(1.08); }

  .wallets-head { display: flex; gap: 10px; align-items: center; font-size: 15px; margin-bottom: 12px; }
  .wallets-head span { color: var(--mute); }
  .wallets { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 10px; }
  .wallet { background: var(--panel); border-radius: 16px; padding: 12px; min-width: 0; }
  .wallet .name { display: flex; align-items: center; gap: 7px; font-weight: 600; font-size: 13.5px; overflow: hidden; }
  .wallet .name svg { width: 16px; height: 16px; flex: none; color: var(--accent); }
  .wallet .name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wallet .val { font-size: 19px; font-weight: 650; margin: 10px 0 1px; font-variant-numeric: tabular-nums; }
  .wallet small { display: block; color: var(--faint); font-size: 11px; }
  .wallet .state { font-size: 12px; margin-top: 8px; }

  .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 14px; }
  .card.fill { display: flex; }
  .card.fill .tiles { flex: 1; grid-auto-rows: 1fr; }
  .tile .note { white-space: nowrap; }
  .tile { border-radius: 22px; padding: 18px; background: var(--well); min-height: 172px; display: flex; flex-direction: column; }
  .tile .head .label { font-size: 15px; color: var(--ink); white-space: nowrap; }
  .tile .badge { width: 34px; height: 34px; border-radius: 999px; display: grid; place-items: center; background: var(--panel); color: var(--ink); }
  .tile .badge svg { width: 17px; height: 17px; }
  .tile .big { margin: auto 0 8px; font-size: 34px; }
  .tile.hot { background: linear-gradient(150deg, var(--accent-2), var(--accent)); color: #fff; }
  .tile.hot .head .label, .tile.hot .note { color: rgba(255,255,255,.86); }
  .tile.hot .badge { background: rgba(255,255,255,.2); color: #fff; }
  .tile.hot .delta { background: rgba(255,255,255,.22); color: #fff; }

  .legend { display: flex; gap: 12px; font-size: 12.5px; color: var(--mute); white-space: nowrap; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
  #curve svg { width: 100%; height: auto; margin-top: 6px; }

  .limit-bar { height: 16px; border-radius: 999px; margin: 26px 0 12px; overflow: hidden; position: relative;
               background: repeating-linear-gradient(-55deg, var(--line) 0 5px, transparent 5px 10px); }
  .limit-bar i { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: linear-gradient(90deg, var(--accent-2), var(--accent)); }
  .limit-foot { display: flex; justify-content: space-between; font-size: 14px; color: var(--mute); }
  .limit-foot b { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }

  .notes { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 18px; }
  .ncard { border-radius: 20px; padding: 16px; min-height: 196px; display: flex; flex-direction: column; color: #fff; overflow: hidden; position: relative; }
  .ncard.dark { background: radial-gradient(120% 90% at 0% 0%, #3a3a3d 0%, #18181a 60%); }
  .ncard.hot { background: linear-gradient(150deg, var(--accent-2), var(--accent)); }
  .ncard .tag { align-self: flex-start; background: #fff; color: #141414; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; }
  .ncard b { margin-top: 14px; font-size: 16px; }
  .ncard p { margin: 6px 0 0; font-size: 13px; opacity: .82; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .ncard .foot { margin-top: auto; display: flex; justify-content: space-between; font-size: 12px; opacity: .75; padding-top: 12px; }
  .ncard .foot strong { display: block; font-size: 14px; opacity: 1; color: #fff; }
  .ncard::after { content: ""; position: absolute; right: -40px; top: -40px; width: 140px; height: 140px; border-radius: 999px; background: rgba(255,255,255,.06); }
  .ghost { border: 0; background: var(--well); border-radius: 999px; padding: 9px 16px; cursor: pointer; display: inline-flex; gap: 6px; align-items: center; font-size: 14px; }

  .toolbar { display: flex; gap: 10px; }
  .search { display: flex; align-items: center; gap: 8px; border: 1px solid var(--line); border-radius: 14px; padding: 0 14px; height: 46px; min-width: 260px; background: var(--panel); }
  .search svg { color: var(--mute); width: 18px; height: 18px; }
  .search input { border: 0; outline: 0; background: transparent; font: inherit; color: var(--ink); width: 100%; }
  select.filter { border: 1px solid var(--line); border-radius: 14px; height: 46px; padding: 0 14px; background: var(--panel); color: var(--ink); font: inherit; cursor: pointer; }

  .table { margin-top: 18px; border: 1px solid var(--line); border-radius: 20px; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 14.5px; }
  th { text-align: left; font-weight: 500; color: var(--mute); background: var(--well); padding: 14px 14px; font-size: 14px; }
  td { padding: 16px 14px; border-top: 1px solid var(--line); vertical-align: middle; }
  tr.sel td { background: var(--well); }
  td.mono, .mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 13px; color: var(--mute); }
  .cb { width: 20px; height: 20px; border-radius: 6px; border: 1.5px solid var(--line); appearance: none; cursor: pointer; display: grid; place-items: center; margin: 0; background: var(--panel); }
  .cb:checked { background: var(--strong); border-color: var(--strong); }
  .cb:checked::after { content: ""; width: 5px; height: 9px; border: solid var(--on-strong); border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-1px, -1px); }
  .task { display: flex; gap: 10px; align-items: center; }
  .task .glyph { width: 28px; height: 28px; border-radius: 8px; flex: none; display: grid; place-items: center; font-size: 12px; font-weight: 700; }
  .task div { min-width: 0; }
  .task span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 26ch; }
  .task small { color: var(--faint); font-size: 12px; }
  .status { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
  .status::before { content: ""; width: 7px; height: 7px; border-radius: 9px; background: currentColor; }
  .status.good { color: var(--good); } .status.bad { color: var(--bad); } .status.warn { color: var(--warn); } .status.soft { color: var(--mute); }
  .status.good, .status.bad, .status.warn { font-weight: 500; }
  td.when { color: var(--ink); white-space: nowrap; }
  td.when span { color: var(--faint); }
  .tfoot { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-top: 1px solid var(--line); color: var(--mute); font-size: 13.5px; }
  .empty { padding: 34px 16px; color: var(--mute); text-align: center; }
  .rec { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rec .g { color: var(--good); } .rec .r { color: var(--bad); }
  .kind { display: inline-block; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; background: var(--well); }
  .kind.rule { background: var(--accent-soft); color: var(--accent); }
  .kind.mistake { background: var(--bad-soft); color: var(--bad); }
  .kind.command { background: var(--good-soft); color: var(--good); }
  .sub-line { color: var(--mute); font-size: 13px; margin-top: 3px; }
  .pending { color: var(--warn); } .gone { color: var(--bad); } .moved { color: var(--good); }

  @media (max-width: 1180px) {
    .row.one { grid-template-columns: 1fr 1fr; }
    .row.one > :last-child { grid-column: 1 / -1; }
    .row.two { grid-template-columns: 1fr; }
  }
  @media (max-width: 760px) {
    .shell { grid-template-columns: 1fr; padding: 14px; }
    .rail { display: none; }
    .row.one { grid-template-columns: 1fr; }
    .nav { order: 3; width: 100%; overflow-x: auto; }
    .hello h1 { font-size: 34px; }
    .search { min-width: 0; flex: 1; }
  }
</style>
</head>
<body>
<div class="shell">
  <aside class="rail" aria-label="Sections">
    <div class="group">
      <button class="ico" id="light" title="Light theme">${ICONS.sun}</button>
      <button class="ico" id="dark" title="Dark theme">${ICONS.moon}</button>
    </div>
    <div class="group">
      <a class="ico on" href="#overview" title="Overview">${ICONS.grid}</a>
      <a class="ico" href="#learning" title="Is it getting better?">${ICONS.chart}</a>
      <a class="ico" href="#tasks" title="Tasks">${ICONS.tasks}</a>
      <a class="ico" href="#memory" title="What it has learned">${ICONS.memory}</a>
      <a class="ico" href="#strongest" title="Strongest notes">${ICONS.cap}</a>
    </div>
    <div class="grow"></div>
    <div class="group">
      <a class="ico" href="https://github.com/ishyverma/ox#readme" target="_blank" rel="noreferrer" title="How ox works">${ICONS.info}</a>
      <a class="ico" href="https://github.com/ishyverma/ox" target="_blank" rel="noreferrer" title="Source">${ICONS.github}</a>
    </div>
  </aside>

  <main id="overview">
    <header class="top">
      <div class="pill brand"><span class="mark">${ICONS.logo}</span>ox</div>
      <nav class="pill nav" aria-label="Sections">
        <a href="#overview" class="on">Overview</a>
        <a href="#learning">Learning</a>
        <a href="#tasks">Tasks</a>
        <a href="#memory">Memory</a>
      </nav>
      <div class="pill tools">
        <button class="ico" id="find" title="Search tasks">${ICONS.search}</button>
        <button class="ico" id="waiting" title="Pull requests waiting for a verdict">${ICONS.bell}</button>
      </div>
      <div class="pill who">
        <span class="avatar" id="initial">o</span>
        <div><b id="owner">ox</b><select id="repo" aria-label="Repository"><option value="">all repositories</option></select></div>
      </div>
    </header>

    <div id="demo" class="demo" hidden>${ICONS.info}<span>Demo data. Everything on this page is invented, to show what ox's memory looks like. Run <span class="mono">ox serve</span> for real work.</span></div>

    <section class="hello">
      <h1 id="greeting">Hello</h1>
      <p>What ox shipped, what GitHub said about it, and what it learned along the way.</p>
    </section>

    <div class="row one">
      <section class="card">
        <div class="head"><span class="label">Merge rate</span><span class="chip" id="scope-chip">all repositories</span></div>
        <div class="big" id="rate">—</div>
        <div><span class="delta flat" id="rate-delta">—</span><span class="note" id="rate-note">than last week</span></div>
        <div class="btns">
          <button class="btn dark" id="go-probe">${ICONS.probe}Probe memory</button>
          <a class="btn light" href="#tasks">${ICONS.swap}Tasks</a>
        </div>
        <div class="well">
          <div class="wallets-head">Repositories <span>|</span> <span id="repo-count"></span></div>
          <div class="wallets" id="wallets"></div>
        </div>
      </section>

      <section class="card fill" style="padding:0">
        <div class="tiles" id="tiles"></div>
      </section>

      <section class="card" id="learning">
        <h2>Is it getting better?</h2>
        <p class="sub">Graded pull requests, week by week</p>
        <div class="well" style="margin-top:18px">
          <div class="head" style="flex-wrap:wrap;row-gap:8px"><h3>Merged and closed</h3>
            <div class="legend"><span><i style="background:var(--strong)"></i>Untouched</span><span><i style="background:var(--accent)"></i>After edits</span><span><i class="hatch-key"></i>Closed</span></div>
          </div>
          <div id="curve"></div>
        </div>
      </section>
    </div>

    <div class="row two">
      <div class="stack">
        <section class="card">
          <h3 style="font-size:18px">Today's spending limit</h3>
          <div class="limit-bar"><i id="limit-fill" style="width:0"></i></div>
          <div class="limit-foot"><span><b id="spent">$0.00</b> spent out of</span><b id="budget">$0.00</b></div>
        </section>

        <section class="card" id="strongest">
          <div class="head">
            <div style="display:flex;gap:12px;align-items:center"><span class="badge-round">${ICONS.bulb}</span><h3 style="font-size:18px">Strongest notes</h3></div>
            <button class="ghost" id="go-memory">+ Probe</button>
          </div>
          <div class="notes" id="notes"></div>
        </section>
      </div>

      <section class="card" id="tasks">
        <div class="head" style="flex-wrap:wrap">
          <h2>Recent tasks</h2>
          <div class="toolbar">
            <label class="search">${ICONS.search}<input id="task-search" placeholder="Search tasks"></label>
            <select class="filter" id="task-filter" aria-label="Filter by result">
              <option value="">All results</option>
              <option value="merged_clean">Merged</option>
              <option value="merged_edited">Merged, edited</option>
              <option value="closed">Closed</option>
              <option value="open">Open</option>
              <option value="answered">Asked</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>
        <div class="table">
          <table>
            <thead><tr><th style="width:46px"><input type="checkbox" class="cb" id="all" aria-label="Select all"></th><th>Task ID</th><th>Task</th><th>Cost</th><th>Result</th><th>Date</th></tr></thead>
            <tbody id="task-rows"></tbody>
          </table>
          <div class="tfoot"><span id="task-count"></span><span id="task-selected"></span></div>
        </div>
      </section>
    </div>

    <section class="card" id="memory">
      <div class="head" style="flex-wrap:wrap">
        <div><h2>What it has learned</h2><p class="sub">Type a task to see exactly what ox would be told before starting it, and how each note scored.</p></div>
        <div class="toolbar">
          <label class="search" style="min-width:340px">${ICONS.probe}<input id="probe" placeholder="Try a task, e.g. the tests are failing"></label>
          <label class="chip" style="height:46px;border-radius:14px;cursor:pointer"><input type="checkbox" class="cb" id="retired"> retired</label>
        </div>
      </div>
      <div class="table"><table><tbody id="memory-rows"></tbody></table></div>
    </section>
  </main>
</div>

<style>
  .hatch-key { background: repeating-linear-gradient(-55deg, var(--accent) 0 2px, var(--accent-soft) 2px 4px); }
  .badge-round { width: 40px; height: 40px; border-radius: 999px; border: 1px solid var(--line); display: grid; place-items: center; }
</style>

<script>
var $ = function (id) { return document.getElementById(id); };
var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
var money = function (n) { return "$" + (n || 0).toFixed(2); };
var get = function (path) { return fetch(path).then(function (r) { return r.json(); }); };
var scope = function (extra) {
  var q = [];
  if ($("repo").value) q.push("repo=" + encodeURIComponent($("repo").value));
  if (extra) q.push(extra);
  return q.length ? "?" + q.join("&") : "";
};
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var when = function (iso) {
  var d = new Date(iso);
  var h = d.getHours(), m = d.getMinutes();
  var ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return d.getDate() + " " + MONTHS[d.getMonth()] + ", " + d.getFullYear() + " " + (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m) + " <span>" + ampm + "</span>";
};
var RESULT = {
  merged_clean: ["good", "Merged"], merged_edited: ["warn", "Merged, edited"], closed: ["bad", "Closed"],
  reverted: ["bad", "Reverted"], open: ["soft", "Open"],
  shipped: ["soft", "Open"], answered: ["soft", "Asked"], failed: ["bad", "Failed"], abandoned: ["warn", "Gave up"], running: ["warn", "Running"]
};
var resultOf = function (e) { return e.verdict || e.status; };
var GLYPH = [["#e8f0ff", "#3b6fd8"], ["#fdeee6", "#ea5a28"], ["#e6f6ee", "#1f9d63"], ["#f3ebff", "#7a4fd1"], ["#fff6dd", "#c08a07"]];
var glyph = function (name) {
  var i = 0;
  for (var k = 0; k < name.length; k++) i = (i + name.charCodeAt(k)) % GLYPH.length;
  return '<span class="glyph" style="background:' + GLYPH[i][0] + ";color:" + GLYPH[i][1] + '">' + esc(name.slice(0, 1).toUpperCase()) + "</span>";
};

var state = { episodes: [], selected: {}, all: false };

function deltaPill(cur, prev, suffix) {
  if (cur == null || prev == null) return ['<span class="delta flat">—</span>', "no week before to compare"];
  var diff = cur - prev;
  var cls = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
  var arrow = diff > 0 ? "↑ " : diff < 0 ? "↓ " : "";
  return ['<span class="delta ' + cls + '">' + arrow + Math.abs(Math.round(diff)) + suffix + "</span>", "than last week"];
}

function tile(label, value, icon, cur, prev, hot, caption) {
  var foot;
  if (cur != null) foot = deltaPill(cur, prev, "")[0] + '<span class="note">this week</span>';
  else foot = '<span class="note" style="margin:0">' + esc(caption || "") + "</span>";
  return '<div class="tile' + (hot ? " hot" : "") + '"><div class="head"><span class="label">' + label + '</span><span class="badge">' + icon + "</span></div>" +
    '<div class="big">' + esc(value) + "</div><div>" + foot + "</div></div>";
}

var ICON_TASKS = ${JSON.stringify(ICONS.tasks)}, ICON_PR = ${JSON.stringify(ICONS.pr)}, ICON_MEM = ${JSON.stringify(ICONS.memory)}, ICON_CHECK = ${JSON.stringify(ICONS.check)}, ICON_REPO = ${JSON.stringify(ICONS.repo)};

async function draw() {
  var sc = scope();
  var res = await Promise.all([get("/api/overview" + sc), get("/api/episodes" + sc), get("/api/curve" + sc)]);
  var o = res[0], episodes = res[1], curve = res[2];
  state.episodes = episodes;

  $("demo").hidden = !o.demo;
  if ($("repo").options.length === 1) o.repos.forEach(function (name) { $("repo").add(new Option(name, name)); });
  $("owner").textContent = o.owner || "ox";
  $("initial").textContent = (o.owner || "ox").slice(0, 1);
  var hour = new Date().getHours();
  $("greeting").textContent = (hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening") + (o.owner ? ", " + o.owner : "");
  $("scope-chip").textContent = $("repo").value || "all repositories";

  var s = o.stats;
  var graded = curve.filter(function (w) { return w.mergeRate != null; });
  var cur = graded[graded.length - 1], prev = graded[graded.length - 2];
  $("rate").textContent = s.successRate == null ? "—" : Math.round(s.successRate * 100) + "%";
  var rd = deltaPill(cur ? cur.mergeRate * 100 : null, prev ? prev.mergeRate * 100 : null, "%");
  $("rate-delta").outerHTML = rd[0].replace("<span ", '<span id="rate-delta" ');
  $("rate-note").textContent = rd[1];

  var wallets = (o.repoStats || []).filter(function (r) { return !$("repo").value || r.name === $("repo").value; });
  $("repo-count").textContent = "Total " + wallets.length;
  $("wallets").innerHTML = wallets.map(function (r) {
    var rate = r.graded ? Math.round((r.merged / r.graded) * 100) + "%" : "—";
    var active = r.lastAt && Date.now() - Date.parse(r.lastAt) < 7 * 86400e3;
    return '<div class="wallet"><div class="name">' + ICON_REPO + "<span>" + esc(r.name) + '</span></div><div class="val">' + rate + "</div>" +
      "<small>" + r.tasks + " task" + (r.tasks === 1 ? "" : "s") + ", " + r.notes + " note" + (r.notes === 1 ? "" : "s") + "</small>" +
      '<div class="state ' + (active ? "moved" : "gone") + '">' + (active ? "Active" : "Quiet") + "</div></div>";
  }).join("");

  var last = curve[curve.length - 1], before = curve[curve.length - 2];
  $("tiles").innerHTML =
    tile("Tasks", s.total, ICON_TASKS, last ? last.tasks : null, before ? before.tasks : null, true) +
    tile("Pull requests", s.shipped, ICON_PR, null, null, false, s.merged + " merged, " + s.graded + " graded") +
    tile("Things known", o.memory.live, ICON_MEM, null, null, false, o.memory.suspect + " with a mark against") +
    tile("Notes proved", o.memory.proved, ICON_CHECK, null, null, false, "backed by merges");

  var pct = s.dailyBudget ? Math.min(1, s.spentToday / s.dailyBudget) : 0;
  $("limit-fill").style.width = Math.round(pct * 100) + "%";
  $("spent").textContent = money(s.spentToday);
  $("budget").textContent = money(s.dailyBudget);

  var waiting = episodes.filter(function (e) { return e.status === "shipped" && (!e.verdict || e.verdict === "open"); }).length;
  $("waiting").classList.toggle("dot", waiting > 0);
  $("waiting").title = waiting + " pull request" + (waiting === 1 ? "" : "s") + " waiting for a verdict";

  drawCurve(curve);
  drawTasks();
  if (!$("probe").value.trim()) drawMemory();
  drawStrongest();
}

function drawCurve(weeks) {
  var shown = weeks.filter(function (w) { return w.clean + w.edited + w.rejected > 0; });
  if (shown.length === 0) {
    $("curve").innerHTML = '<p class="empty">No graded pull requests yet. The chart appears once GitHub has said what happened to a few.</p>';
    return;
  }
  var css = getComputedStyle(document.documentElement);
  var v = function (n) { return css.getPropertyValue(n).trim(); };
  var W = 400, H = 260, L = 26, R = 4, T = 14, B = 26;
  var max = Math.max.apply(null, weeks.map(function (w) { return w.clean + w.edited + w.rejected; }).concat([1]));
  var ticks = max <= 5 ? max : 5;
  var step = (W - L - R) / weeks.length, bar = Math.min(34, step * 0.62);
  var y = function (n) { return T + (H - T - B) * (1 - n / max); };
  var svg = '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="6" height="6" fill="' + v("--accent-soft") + '"/><rect width="2.4" height="6" fill="' + v("--accent") + '"/></pattern></defs>';
  for (var t = 0; t <= ticks; t++) {
    var n = Math.round((max / ticks) * t);
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(n) + '" y2="' + y(n) + '" stroke="' + v("--line") + '" stroke-dasharray="3 4"/>' +
      '<text x="' + (L - 10) + '" y="' + (y(n) + 4) + '" font-size="11" text-anchor="end" fill="' + v("--mute") + '">' + n + "</text>";
  }
  weeks.forEach(function (w, i) {
    var x = L + step * i + (step - bar) / 2;
    var bottom = H - B;
    [[w.clean, v("--strong")], [w.edited, v("--accent")], [w.rejected, "url(#hatch)"]].forEach(function (part) {
      if (!part[0]) return;
      var h = (H - T - B) * (part[0] / max);
      bottom -= h;
      svg += '<rect x="' + x + '" y="' + bottom + '" width="' + bar + '" height="' + Math.max(h - 3, 2) + '" rx="7" fill="' + part[1] + '"><title>' + w.week + ": " + part[0] + "</title></rect>";
    });
    var d = new Date(w.week + "T12:00:00");
    svg += '<text x="' + (x + bar / 2) + '" y="' + (H - 9) + '" font-size="11" text-anchor="middle" fill="' + v("--mute") + '">' + d.getDate() + " " + MONTHS[d.getMonth()] + "</text>";
  });
  $("curve").innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Graded pull requests per week">' + svg + "</svg>";
}

function drawTasks() {
  var q = $("task-search").value.trim().toLowerCase();
  var f = $("task-filter").value;
  var rows = state.episodes.filter(function (e) {
    if (f && resultOf(e) !== f && !(f === "open" && e.status === "shipped" && !e.verdict)) return false;
    return !q || (e.request + " " + e.repo + " " + e.id + " " + (e.summary || "")).toLowerCase().indexOf(q) !== -1;
  });
  $("task-rows").innerHTML = rows.length === 0
    ? '<tr><td colspan="6" class="empty">' + (state.episodes.length ? "No tasks match." : "No tasks yet. Message the bot, or run ox task.") + "</td></tr>"
    : rows.slice(0, (state.all || q || f) ? 200 : 8).map(function (e) {
        var r = RESULT[resultOf(e)] || ["soft", resultOf(e)];
        var on = !!state.selected[e.id];
        return '<tr class="' + (on ? "sel" : "") + '"><td><input type="checkbox" class="cb" data-id="' + esc(e.id) + '"' + (on ? " checked" : "") + ' aria-label="Select"></td>' +
          '<td class="mono">' + esc(e.id.replace("ep_", "").slice(-7).toUpperCase()) + "</td>" +
          '<td><div class="task">' + glyph(e.repo) + "<div><span>" + (e.kind === "graduation" ? '<span class="kind" style="display:inline;margin-right:6px">graduation</span>' : "") + esc(e.request) + "</span><small>" + esc(e.repo) +
            (e.prUrl ? ' · <a href="' + esc(e.prUrl) + '" target="_blank" rel="noreferrer">#' + e.prNumber + "</a>" : "") + "</small></div></div></td>" +
          '<td class="rec">' + money(e.costUsd) + "</td>" +
          '<td><span class="status ' + r[0] + '">' + r[1] + "</span></td>" +
          '<td class="when">' + when(e.startedAt) + "</td></tr>";
      }).join("");
  var shown = Math.min(rows.length, (state.all || q || f) ? 200 : 8);
  $("task-count").innerHTML = shown < rows.length
    ? shown + " of " + rows.length + ' · <button class="ghost" id="show-all" style="padding:5px 12px;font-size:13px">Show all</button>'
    : rows.length + " of " + state.episodes.length + " task" + (state.episodes.length === 1 ? "" : "s");
  if ($("show-all")) $("show-all").addEventListener("click", function () { state.all = true; drawTasks(); });
  var picked = state.episodes.filter(function (e) { return state.selected[e.id]; });
  $("task-selected").textContent = picked.length ? picked.length + " selected · " + money(picked.reduce(function (a, e) { return a + (e.costUsd || 0); }, 0)) + " together" : "";
  $("all").checked = rows.length > 0 && rows.every(function (e) { return state.selected[e.id]; });
}

function memoryRow(m, scoreCell) {
  var standing = m.retiredAt
    ? '<div class="sub-line ' + (String(m.retiredCause).indexOf("now in CLAUDE.md") === 0 ? "moved" : "gone") + '">retired — ' + esc(m.retiredCause) + "</div>"
    : m.graduatedPr > 0 ? '<div class="sub-line pending">proposed for CLAUDE.md in #' + m.graduatedPr + "</div>"
    : m.graduatedPr < 0 ? '<div class="sub-line">kept with ox: the owner closed #' + -m.graduatedPr + "</div>" : "";
  var record = scoreCell != null ? '<span class="mono">' + scoreCell + "</span>"
    : (m.helped || m.hurt) ? (m.helped ? '<span class="g">+' + m.helped + "</span> " : "") + (m.hurt ? '<span class="r">−' + m.hurt + "</span>" : "")
    : '<span style="color:var(--faint)">untested</span>';
  return '<tr><td style="width:120px"><span class="kind ' + esc(m.kind) + '">' + esc(m.kind) + '</span></td><td class="mono" style="width:90px">' + esc(m.repo) + "</td>" +
    '<td><b style="font-weight:600">' + esc(m.subject) + '</b><div class="sub-line">' + esc(m.body) + "</div>" + standing + '</td><td class="rec" style="width:90px;text-align:right">' + record + "</td></tr>";
}

async function drawMemory() {
  var notes = await get("/api/memories" + scope("retired=" + ($("retired").checked ? "1" : "0")));
  $("memory-rows").innerHTML = notes.length === 0
    ? '<tr><td class="empty">Nothing yet. ox writes a note when it learns something worth keeping.</td></tr>'
    : '<tr><th>Kind</th><th>Repo</th><th>Note</th><th style="text-align:right">Record</th></tr>' + notes.map(function (m) { return memoryRow(m); }).join("");
}

async function drawStrongest() {
  var notes = (await get("/api/memories" + scope())).slice().sort(function (a, b) { return (b.helped - 2 * b.hurt) - (a.helped - 2 * a.hurt); }).slice(0, 2);
  $("notes").innerHTML = notes.length === 0
    ? '<p class="empty" style="grid-column:1/-1">No notes yet.</p>'
    : notes.map(function (m, i) {
        return '<div class="ncard ' + (i === 0 ? "dark" : "hot") + '"><span class="tag">' + esc(m.kind) + "</span><b>" + esc(m.subject) + "</b><p>" + esc(m.body) + "</p>" +
          '<div class="foot"><div>Record<strong>+' + m.helped + " / −" + m.hurt + "</strong></div><div>Repo<strong>" + esc(m.repo) + "</strong></div></div></div>";
      }).join("");
}

var probing;
$("probe").addEventListener("input", function () {
  clearTimeout(probing);
  probing = setTimeout(async function () {
    var about = $("probe").value.trim();
    if (!about) return drawMemory();
    var found = await get("/api/recall" + scope("about=" + encodeURIComponent(about)));
    $("memory-rows").innerHTML = found.length === 0
      ? '<tr><td class="empty">Nothing recalled for that. The model would start cold.</td></tr>'
      : '<tr><th>Kind</th><th>Repo</th><th>What it would be told, best first</th><th style="text-align:right">Score</th></tr>' + found.map(function (m) { return memoryRow(m, m.score.toFixed(2)); }).join("");
  }, 200);
});

$("task-rows").addEventListener("change", function (event) {
  var id = event.target.getAttribute("data-id");
  if (!id) return;
  if (event.target.checked) state.selected[id] = true; else delete state.selected[id];
  drawTasks();
});
$("all").addEventListener("change", function () {
  var on = $("all").checked;
  state.episodes.forEach(function (e) { if (on) state.selected[e.id] = true; else delete state.selected[e.id]; });
  drawTasks();
});
$("task-search").addEventListener("input", drawTasks);
$("task-filter").addEventListener("change", drawTasks);
$("retired").addEventListener("change", drawMemory);
$("repo").addEventListener("change", draw);
$("find").addEventListener("click", function () { location.hash = "tasks"; $("task-search").focus(); });
var probe = function () { location.hash = "memory"; setTimeout(function () { $("probe").focus(); }, 300); };
$("go-probe").addEventListener("click", probe);
$("go-memory").addEventListener("click", probe);

function theme(name) {
  document.documentElement.setAttribute("data-theme", name);
  localStorage.setItem("ox-theme", name);
  $("light").classList.toggle("on", name === "light");
  $("dark").classList.toggle("on", name === "dark");
  draw();
}
$("light").addEventListener("click", function () { theme("light"); });
$("dark").addEventListener("click", function () { theme("dark"); });

// Highlight the section in view, in both the rail and the top bar. The top of
// the page is Overview; below that, the last section whose top has passed
// four-tenths of the way down the screen.
var links = Array.prototype.slice.call(document.querySelectorAll(".nav a, .rail a[href^='#']"));
function highlight() {
  var current = "overview";
  ["learning", "strongest", "tasks", "memory"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el && window.scrollY > 120 && el.getBoundingClientRect().top < window.innerHeight * 0.4) current = id;
  });
  if (current === "strongest") current = "tasks";
  // At the bottom of the page the last section can never reach that line.
  if (window.scrollY > 120 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8) current = "memory";
  links.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + current); });
}
addEventListener("scroll", highlight, { passive: true });
highlight();

theme(localStorage.getItem("ox-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
setInterval(function () { if (!$("probe").value.trim() && !document.hidden) draw(); }, 5000);
</script>
</body>
</html>`;
