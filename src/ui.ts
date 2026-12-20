/**
 * The dashboard page: one string, no build step, no framework, no network
 * calls but its own. A showcase that needs `npm install` to look at is a
 * showcase nobody looks at.
 *
 * Three panes, the way a chat app with a detail view is laid out: repositories
 * and tasks on the left, the selected task as a conversation in the middle,
 * and its record, the memory and the learning curve on the right. Drawn in
 * the same ink as the landing page, with the same fonts (served from site/).
 *
 * The page script is written without template literals or backslashes, because
 * it lives inside one: a stray backtick or escape here breaks the whole page.
 */

const OX_SYMBOL = `<symbol id="ox" viewBox="0 0 120 120">
    <g stroke="#0a0a0b" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
      <path d="M38 33C22 33 9 25 7 8c10 10 21 13 34 12z" fill="#d9d8d4"/>
      <path d="M82 33c16 0 29-8 31-25-10 10-21 13-34 12z" fill="#d9d8d4"/>
      <path d="M33 45c-11-3-20 1-25 8 9 5 18 5 26 0z" fill="var(--hide, #8d8b86)"/>
      <path d="M87 45c11-3 20 1 25 8-9 5-18 5-26 0z" fill="var(--hide, #8d8b86)"/>
      <path d="M60 19c-18 0-29 10-29 27 0 12 3 22 6 30 3 9 4 18 9 24 4 5 9 8 14 8s10-3 14-8c5-6 6-15 9-24 3-8 6-18 6-30 0-17-11-27-29-27z" fill="var(--hide, #8d8b86)"/>
      <path d="M46 23c4 8 10 10 14 5 4 5 10 3 14-5" fill="none"/>
      <path d="M40 45l12 4M80 45l-12 4" fill="none"/>
      <ellipse cx="60" cy="86" rx="19" ry="14" fill="#bdbbb6"/>
    </g>
    <ellipse cx="47" cy="57" rx="4.5" ry="6" fill="#0a0a0b"/><ellipse cx="73" cy="57" rx="4.5" ry="6" fill="#0a0a0b"/>
        <ellipse cx="53" cy="85" rx="3" ry="4.2" fill="#0a0a0b"/><ellipse cx="67" cy="85" rx="3" ry="4.2" fill="#0a0a0b"/>
    <path d="M53 97a7 7 0 0 0 14 0" fill="none" stroke="#ecebe8" stroke-width="4" stroke-linecap="round"/>
  </symbol>`;

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ox</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/font.css">
<style>
:root {
  /* Dark only. --paper is the page, --ink the text: the names are kept from the light version. */
  --paper: #0a0a0b; --raise: #111113; --ink: #ecebe8; --mute: #9a978f; --faint: #6e6c67; --line: #232326; --soft: #19191c;
  --blue: #ecebe8; --blue-soft: #1c1c1f; --hide: #8d8b86; --green: #8cc49b; --red: #e48a7c; --amber: #d6b26a;
  color-scheme: dark;
  --mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace;
  --sans: "Figtree", system-ui, sans-serif;
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1); --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { height: 100%; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 400 13.5px/1.5 var(--sans); -webkit-font-smoothing: antialiased; display: grid; grid-template-rows: 56px minmax(0, 1fr); }
button, input { font: inherit; color: inherit; }
a { color: inherit; }
svg { display: block; }
:focus-visible { outline: 3px solid var(--blue); outline-offset: 2px; border-radius: 6px; }
.cond { font-family: var(--sans); font-weight: 650; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }

/* Top bar */
.bar { background: var(--paper); color: var(--ink); display: flex; align-items: center; gap: 22px; padding: 0 18px; border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 9px; text-decoration: none; }
.brand svg { width: 32px; height: 32px; border-radius: 9px; transition: transform .16s var(--ease-out); }
.brand:active svg { transform: scale(.94); }
.brand b { font: 700 20px/1 var(--sans); letter-spacing: -.03em; }
.demo { border: 1px dashed #4a4a4f; color: var(--mute); border-radius: 8px; padding: 3px 9px; font: 500 12px/1.3 var(--mono); }
.figs { display: flex; gap: 26px; margin-left: auto; align-items: center; }
.gh { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; }
.gh.need { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.gh i { width: 7px; height: 7px; border-radius: 50%; background: var(--green); }
.fig { display: grid; gap: 2px; }
.fig span { font: 400 11.5px/1 var(--mono); color: var(--faint); }
.fig b { font: 650 17px/1 var(--sans); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.spend { width: 150px; }
.spend i { display: block; height: 6px; border-radius: 3px; background: var(--soft); margin-top: 6px; overflow: hidden; }
.spend i em { display: block; height: 100%; width: 100%; background: var(--ink); transform-origin: 0 50%; transform: scaleX(0); transition: transform .9s var(--ease-out); }

/* Three panes */
.app { display: grid; grid-template-columns: 300px minmax(0, 1fr) minmax(0, 1.08fr); gap: 10px; padding: 10px; min-height: 0; }
.pane { animation: pane .5s var(--ease-out) both; }
.pane:nth-child(2) { animation-delay: 70ms; } .pane:nth-child(3) { animation-delay: 140ms; }
@keyframes pane { from { opacity: 0; transform: translateY(8px); filter: blur(4px); } }
.pane { background: var(--raise); border: 1px solid var(--line); border-radius: 14px; display: flex; flex-direction: column; min-height: 0; min-width: 0; overflow: hidden; }
.top { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--line); min-height: 54px; flex: none; }
.grow { flex: 1; }
.scroll { overflow-y: auto; min-height: 0; flex: 1; overscroll-behavior: contain; }
.sec { display: flex; justify-content: space-between; align-items: center; padding: 14px 16px 6px; font-weight: 600; font-size: 12px; color: var(--mute); }
.sec small { font-weight: 500; color: var(--faint); font-size: 12px; }
.find { display: flex; align-items: center; gap: 8px; flex: 1; border: 1px solid var(--line); border-radius: 10px; padding: 7px 10px; background: var(--paper); }
.find svg { width: 16px; height: 16px; color: var(--faint); flex: none; }
.find input { border: 0; outline: 0; background: transparent; width: 100%; min-width: 0; }

.herd { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 14px 4px; }
.herd button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 4px; border-radius: 999px; border: 1px solid var(--line); font-size: 12.5px; color: var(--mute); transition: background-color .15s ease-out; }
.herd svg { transition: transform .2s var(--ease-out); }
@media (hover: hover) and (pointer: fine) { .herd button:hover { background: #161619; } .herd button:hover svg { transform: translateY(-2px); } }
.herd button:active { transform: scale(.97); }
.herd button { transition: background-color .15s ease-out, transform .16s var(--ease-out); }
.herd button[aria-pressed="true"] { background: var(--soft); color: var(--ink); border-color: #3a3a3f; }
.herd svg { width: 20px; height: 20px; border-radius: 999px; background: var(--tile, #19191c); padding: 1px; }
.herd small { font-size: 11.5px; color: var(--faint); font-weight: 500; }
.more-repos { flex-basis: 100%; margin-top: 2px; font-size: 12px; color: var(--faint); text-decoration: none; transition: color .15s ease; }
@media (hover: hover) and (pointer: fine) { .more-repos:hover { color: var(--mute); } }
.no-repos { margin: 0; font-size: 12.5px; color: var(--faint); }

.filters { display: flex; gap: 6px; padding: 0 14px 8px; flex-wrap: wrap; }
.filters button { all: unset; cursor: pointer; padding: 3px 9px; border-radius: 7px; border: 1px solid var(--line); font-size: 12.5px; font-weight: 550; color: var(--mute); }
.filters button { transition: background-color .15s ease, color .15s ease, border-color .15s ease, transform .16s var(--ease-out); }
.filters button:active { transform: scale(.96); }
.filters button[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.list { position: relative; }
.sel { position: absolute; left: 0; right: 0; top: 0; height: 0; background: var(--soft); box-shadow: inset 3px 0 0 var(--ink); opacity: 0; pointer-events: none;
  transition: transform .24s var(--ease-out), height .24s var(--ease-out), opacity .15s ease; }
.sel.instant { transition: none; }
.task.enter { animation: rise .3s var(--ease-out) both; }
.task { position: relative; z-index: 1; }
.task { all: unset; box-sizing: border-box; cursor: pointer; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 8px; width: 100%; padding: 9px 16px; border-top: 1px solid var(--line); transition: background-color .12s ease-out; }
@media (hover: hover) and (pointer: fine) { .task:hover { background: rgba(255,255,255,.025); } }
.task { position: relative; z-index: 1; }
.task b { font-weight: 550; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.task .count { color: var(--faint); }
.task i { font-style: normal; color: var(--faint); font-size: 12.5px; font-variant-numeric: tabular-nums; }
.task .meta { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--mute); }
.chip { display: inline-flex; align-items: center; gap: 5px; padding: 1px 7px; border-radius: 6px; background: var(--soft); font-size: 12px; font-weight: 600; color: var(--mute); white-space: nowrap; }
.v { font-weight: 650; font-size: 12.5px; white-space: nowrap; }
.v.good { color: var(--green); } .v.warn { color: var(--amber); } .v.bad { color: var(--red); } .v.wait { color: var(--blue); } .v.quiet { color: var(--faint); }
.more { all: unset; cursor: pointer; display: block; text-align: center; padding: 12px; color: var(--mute); font-size: 13px; border-top: 1px solid var(--line); }
.hint { flex: none; border-top: 1px solid var(--line); padding: 9px 16px; font: 400 12px/1.3 var(--mono); color: var(--faint); }
.hint kbd { font: inherit; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; color: var(--mute); }

/* The conversation */
.tab { display: inline-flex; align-items: center; gap: 8px; padding: 5px 10px; border-radius: 8px; background: var(--soft); font-weight: 650; }
.tab svg { width: 20px; height: 20px; border-radius: 5px; background: #222225; }
.ghost { all: unset; cursor: pointer; font-size: 13px; font-weight: 600; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--line); white-space: nowrap; text-decoration: none; }
.ghost { transition: background-color .15s ease, transform .16s var(--ease-out); }
@media (hover: hover) and (pointer: fine) { .ghost:hover { background: var(--soft); } }
.ghost:active, .primary:active:not([aria-disabled="true"]), .pills button:active { transform: scale(.97); }
.thread { padding: 16px 16px 28px; display: flex; flex-direction: column; gap: 22px; }
.turn { display: flex; flex-direction: column; gap: 8px; border-radius: 14px; transition: background-color .2s ease; }
.turn.picked { box-shadow: -10px 0 0 -8px #3a3a3f; }
.msg { max-width: 82%; padding: 8px 12px; border-radius: 14px; background: var(--soft); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13.5px; line-height: 1.5; }
.msg.me { cursor: pointer; }
.msg.me { align-self: flex-end; background: var(--ink); color: var(--paper); border-bottom-right-radius: 5px; }
.msg.err { background: #2a1714; color: #f0b3a8; }
.who { display: flex; gap: 10px; align-items: flex-end; }
.who > svg { width: 26px; height: 26px; flex: none; border-radius: 8px; }
.who .msg { border-bottom-left-radius: 5px; }
.when { align-self: center; font: 400 12px/1 var(--mono); color: var(--faint); padding: 4px 0; }
.steps { display: grid; gap: 6px; padding-left: 40px; font-size: 13.5px; color: var(--mute); }
.steps b { color: var(--ink); font-weight: 600; }
.prchip { align-self: flex-start; margin-left: 36px; font-size: 13px; display: inline-flex; gap: 8px; align-items: center; padding: 8px 12px; border-radius: 10px; background: var(--blue-soft); color: var(--blue); font-weight: 650; text-decoration: none; }
.prchip { transition: background-color .15s ease, transform .16s var(--ease-out); }
.prchip .go { display: inline-block; transition: transform .2s var(--ease-out); }
@media (hover: hover) and (pointer: fine) { .prchip:hover { background: #242428; } .prchip:hover .go { transform: translateX(3px); } }
.prchip:active { transform: scale(.98); }
.prchip svg { width: 16px; height: 16px; }
.diff { margin: 0 0 0 40px; border: 1px solid #333337; border-radius: 10px; background: var(--paper); padding: 12px 14px; font: 400 12.5px/1.55 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 260px; overflow: auto; color: #c9c7c2; }
.grade { margin-left: 36px; align-self: flex-start; font: 500 12px/1.3 var(--mono); opacity: .85; }
.grade::before { content: "● "; }
/* What ox thought and did: live while it works, folded away after */
.proc { margin-left: 36px; align-self: stretch; max-width: calc(100% - 36px); }
.proc-head, .proc summary { display: flex; align-items: center; gap: 7px; font: 500 12.5px/1.4 var(--mono); color: var(--mute); }
.proc summary { cursor: pointer; list-style: none; width: fit-content; padding: 2px 0; border-radius: 6px; transition: color .15s ease; }
.proc summary::-webkit-details-marker { display: none; }
@media (hover: hover) and (pointer: fine) { .proc summary:hover { color: var(--ink); } }
.spark { color: var(--ink); display: inline-block; }
.proc.live .spark { animation: spin 2.4s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.elapsed { color: var(--faint); }
.chev { display: inline-block; transition: transform .2s var(--ease-out); color: var(--faint); }
.proc[open] .chev { transform: rotate(90deg); }
.tl { margin-top: 6px; padding: 2px 0 2px 12px; border-left: 1px solid #2c2c30; display: grid; gap: 6px; max-height: 340px; overflow-y: auto; overscroll-behavior: contain; }
.proc[open] .tl { animation: rise .24s var(--ease-out) both; }
.tl p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.tl .think { color: #8a8780; font-style: italic; font-size: 12.5px; line-height: 1.55; }
.tl .step { font: 400 12px/1.4 var(--mono); color: var(--mute); }
.tl .step::before { content: "↳ "; color: var(--faint); }
.tl .talk { font-size: 13px; color: #d6d4cf; line-height: 1.5; }
.say { margin: 0 14px 10px; border: 1px solid var(--line); border-radius: 14px; padding: 12px 14px; color: var(--faint); display: flex; justify-content: space-between; align-items: center; gap: 12px; flex: none; }
.say .send { width: 30px; height: 30px; border-radius: 9px; background: #2a2a2e; display: grid; place-items: center; flex: none; }
.say .send svg { width: 15px; height: 15px; color: var(--mute); }
.model { display: flex; justify-content: space-between; gap: 12px; padding: 0 16px 12px; font-size: 13px; color: var(--mute); flex: none; }
.model b { color: var(--ink); font-weight: 600; }
.shimmer { background: linear-gradient(100deg, #6f6d68 0%, #6f6d68 35%, #f6f5f1 48%, #6f6d68 62%, #6f6d68 100%); background-size: 250% 100%;
  -webkit-background-clip: text; background-clip: text; color: transparent !important; animation: sweep 1.9s linear infinite; }
@keyframes sweep { from { background-position: 100% 0; } to { background-position: -150% 0; } }
.in { animation: rise .3s var(--ease-out) both; }
.msg.me.in { transform-origin: 100% 100%; animation-name: bubble; }
.who.in { transform-origin: 0 100%; animation-name: bubble; }
.grade.in { animation-name: stamp; animation-duration: .36s; }
@keyframes rise { from { opacity: 0; transform: translateY(6px); filter: blur(2px); } }
@keyframes bubble { from { opacity: 0; transform: translateY(6px) scale(.96); filter: blur(2px); } }
@keyframes stamp { from { opacity: 0; transform: scale(1.08) rotate(-1.5deg); filter: blur(2px); } }
.dot-live { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--ink); margin-right: 6px; vertical-align: 1px; animation: breathe 1.6s ease-in-out infinite; }
@keyframes breathe { 50% { opacity: .25; transform: scale(.8); } }

/* Detail */
.pills { position: relative; display: flex; gap: 2px; padding: 3px; border-radius: 11px; background: var(--paper); border: 1px solid var(--line); }
.pills button { all: unset; position: relative; z-index: 1; cursor: pointer; padding: 5px 12px; border-radius: 8px; font-weight: 600; font-size: 13.5px; color: var(--mute); transition: color .2s ease, transform .16s var(--ease-out); }
.pills button[aria-selected="true"] { color: var(--ink); }
.pill-sel { position: absolute; top: 3px; bottom: 3px; left: 0; width: 0; border-radius: 8px; background: #222226; box-shadow: inset 0 0 0 1px #34343a, 0 2px 6px -2px rgba(0,0,0,.6);
  transition: transform .26s var(--ease-out), width .26s var(--ease-out); }
.pill-sel.instant { transition: none; }
.detail.enter { animation: rise .24s var(--ease-out) both; }
.primary { transition: transform .16s var(--ease-out), background-color .15s ease; }
.primary { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 8px; background: var(--ink); color: var(--paper); font-weight: 650; font-size: 13.5px; text-decoration: none; white-space: nowrap; }
.primary[aria-disabled="true"] { background: #2a2a2e; color: var(--faint); cursor: default; }
.detail { padding: 16px 18px 24px; }
.detail h2 { font: 650 17px/1.3 var(--sans); letter-spacing: -.01em; margin: 0 0 6px; overflow-wrap: anywhere; }
.by { display: flex; gap: 8px; align-items: center; color: var(--mute); font-size: 13.5px; margin-bottom: 18px; }
.by svg { width: 20px; height: 20px; }
.facts { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 7px 12px; font-size: 13px; margin: 0; }
.facts dt { color: var(--mute); }
.facts dd { margin: 0; font-weight: 560; overflow-wrap: anywhere; }
.facts a { color: var(--blue); text-decoration: none; }
.detail p.sum { margin: 18px 0 4px; color: #c9c7c2; white-space: pre-wrap; }
.h3 { font-weight: 600; font-size: 12px; color: var(--mute); margin: 22px 0 8px; display: flex; justify-content: space-between; }
.h3 small { color: var(--mute); font-weight: 500; font-size: 13px; }
.empty { color: var(--faint); font-size: 13.5px; padding: 6px 0; }

.note { border: 1px solid var(--line); border-radius: 12px; padding: 11px 13px; margin-bottom: 8px; transition: border-color .15s ease, background-color .15s ease; }
@media (hover: hover) and (pointer: fine) { .note:hover { border-color: #34343a; background: rgba(255,255,255,.015); } }
.note.in { animation-name: rise; }
.fill .meter i.up, .fill .meter i.down { animation: cell .32s var(--ease-out) both; }
@keyframes cell { from { opacity: 0; transform: scale(.6); } }
.facts.in > * { animation: rise .3s var(--ease-out) both; }
.note .row1 { display: flex; gap: 8px; align-items: baseline; }
.note .k { font: 500 11.5px/1 var(--mono); color: var(--mute); }
.note .s { font-weight: 650; }
.note .rec { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 650; font-size: 13px; white-space: nowrap; }
.note .b { margin-top: 3px; color: #bdbbb6; font-size: 13px; overflow-wrap: anywhere; }
.note .foot { display: flex; gap: 10px; align-items: center; margin-top: 8px; font-size: 12px; color: var(--faint); }
.note.retired .s { text-decoration: line-through; color: var(--faint); }
.note.retired .b { color: var(--faint); }
.note a, .note button.src { all: unset; cursor: pointer; color: var(--blue); }
.meter { display: flex; gap: 3px; }
.meter i { width: 12px; height: 8px; border: 1px solid #3a3a3f; border-radius: 2px; }
.meter i.up { background: var(--ink); border-color: var(--ink); } .meter i.down { background: var(--red); }
.plus { color: var(--green); } .minus { color: var(--red); }
.probe { display: flex; align-items: center; gap: 8px; border: 1px solid #3a3a3f; border-radius: 10px; padding: 8px 12px; background: var(--paper); margin-bottom: 6px; }
.probe svg { width: 16px; height: 16px; flex: none; }
.probe input { border: 0; outline: 0; width: 100%; min-width: 0; background: transparent; }
.small { font-size: 12.5px; color: var(--mute); margin: 0 0 14px; }
.toggle { display: flex; gap: 8px; align-items: center; font-size: 13px; color: var(--mute); cursor: pointer; }

.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.tile { padding: 14px 16px 16px; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.tile:nth-child(2n) { border-right: 0; }
.tile:nth-last-child(-n+2) { border-bottom: 0; }
.tile span { font-size: 12.5px; color: var(--mute); }
.tile b { display: block; font-size: 34px; margin: 6px 0 4px; }
.tile small { font-size: 12.5px; color: var(--faint); }
.chart svg { width: 100%; height: auto; overflow: visible; }
.chart rect.grow { transform-box: fill-box; transform-origin: 50% 100%; animation: grow .55s var(--ease-out) both; }
@keyframes grow { from { transform: scaleY(0); } }
.tile { transition: background-color .15s ease; }
@media (hover: hover) and (pointer: fine) { .tile:hover { background: rgba(255,255,255,.02); } }
.chart text { font: 400 11px var(--mono); fill: var(--faint); }
.key { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12.5px; color: var(--mute); margin-top: 6px; }
.key i { display: inline-block; width: 11px; height: 11px; border: 1px solid #3a3a3f; border-radius: 2px; vertical-align: -1px; margin-right: 5px; }
table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
th { text-align: left; font-weight: 500; color: var(--mute); padding: 6px 0; border-bottom: 1px solid #333337; }
td { padding: 8px 0; border-bottom: 1px solid var(--line); font-variant-numeric: tabular-nums; }
th:not(:first-child), td:not(:first-child) { text-align: right; }

@media (max-width: 1100px) {
  body { display: block; height: auto; }
  .app { grid-template-columns: 1fr; }
  .pane { max-height: none; }
  .scroll { overflow: visible; }
  .figs .fig:nth-child(n+3) { display: none; }
}
@media (max-width: 640px) {
  .figs { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .proc.live .spark, .proc[open] .tl, .in, .pane, .task.enter, .detail.enter, .chart rect.grow, .fill .meter i, .facts.in > *, .dot-live { animation: none !important; }
  .shimmer { animation: none; background: none; color: var(--ink) !important; }
  * { transition: none !important; }
}
</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  ${OX_SYMBOL}
  <symbol id="logo" viewBox="0 0 100 100">
    <defs>
      <linearGradient id="lg-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2b30"/><stop offset="1" stop-color="#0e0e10"/></linearGradient>
      <linearGradient id="lg-lane" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f3ef" stop-opacity=".95"/><stop offset=".55" stop-color="#b9b8b3" stop-opacity=".5"/><stop offset="1" stop-color="#8f8e8a" stop-opacity="0"/></linearGradient>
      <radialGradient id="lg-head" cx=".42" cy=".28" r=".85"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#ececee"/><stop offset="1" stop-color="#a3a3a9"/></radialGradient>
      <linearGradient id="lg-horn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b4b4b9"/></linearGradient>
      <radialGradient id="lg-muz" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfcfd3"/></radialGradient>
      <clipPath id="lg-clip"><rect width="100" height="100" rx="23"/></clipPath>
    </defs>
    <rect width="100" height="100" rx="23" fill="url(#lg-bg)"/>
    <g clip-path="url(#lg-clip)">
      <g fill="none" stroke="#38383e" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-4 22c10-2 14 6 16 14s6 12 12 4 2-22 8-30"/>
        <path d="M64 -4c2 12 10 18 22 16s14 4 18 10"/>
        <path d="M-4 74c10-4 18 2 20 12s0 14 4 20"/>
        <path d="M104 64c-10 2-16 10-14 20s8 14 6 22"/>
        <path d="M82 30l-8 18"/>
      </g>
      <rect x="41" y="-4" width="18" height="58" fill="url(#lg-lane)"/>
      <ellipse cx="50" cy="86" rx="20" ry="4.5" fill="#000" opacity=".55"/>
      <path d="M37 46c-9 1-15-5-14-14 3 6 8 9 15 8z" fill="url(#lg-horn)"/>
      <path d="M63 46c9 1 15-5 14-14-3 6-8 9-15 8z" fill="url(#lg-horn)"/>
      <ellipse cx="31" cy="54" rx="7.5" ry="3.6" transform="rotate(-18 31 54)" fill="#c4c4c9"/>
      <ellipse cx="69" cy="54" rx="7.5" ry="3.6" transform="rotate(18 69 54)" fill="#c4c4c9"/>
      <path d="M37 45c7-5 19-5 26 0 4 8 3 19-1 27-3 7-21 7-24 0-4-8-5-19-1-27z" fill="url(#lg-head)"/>
      <path d="M44 44c3-2 9-2 12 0-2 3-10 3-12 0z" fill="#fff" opacity=".9"/>
      <ellipse cx="50" cy="73" rx="12.5" ry="7.5" fill="url(#lg-muz)"/>
      <ellipse cx="45.2" cy="73.6" rx="1.9" ry="2.6" fill="#232327"/>
      <ellipse cx="54.8" cy="73.6" rx="1.9" ry="2.6" fill="#232327"/>
      <circle cx="43" cy="57" r="2.6" fill="#141416"/><circle cx="57" cy="57" r="2.6" fill="#141416"/>
      <circle cx="43.8" cy="56.2" r=".8" fill="#fff"/><circle cx="57.8" cy="56.2" r=".8" fill="#fff"/>
    </g>
    <rect x=".75" y=".75" width="98.5" height="98.5" rx="22.3" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.5"/>
  </symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></g></symbol>
  <symbol id="i-pr" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="6.5" cy="5.5" r="2.3"/><circle cx="6.5" cy="18.5" r="2.3"/><circle cx="17.5" cy="18.5" r="2.3"/><path d="M6.5 7.8v8.4M17.5 16.2V10a3 3 0 0 0-3-3h-4m0 0 2.3-2.3M10.5 7l2.3 2.3"/></g></symbol>
  <symbol id="i-send" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 19V5M6 11l6-6 6 6"/></symbol>
  <symbol id="i-probe" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6"/><path d="m19.5 19.5-4.4-4.4M10.5 7.5v6M7.5 10.5h6"/></g></symbol>
</svg>

<header class="bar">
  <a class="brand" href="/" aria-label="ox, dashboard"><svg aria-hidden="true"><use href="#logo"/></svg><b>ox</b></a>
  <span class="demo" id="demo" hidden>Demo data: invented, to show the memory working</span>
  <a class="ghost gh" id="gh" href="/connect/github" hidden></a>
  <div class="figs">
    <div class="fig"><span>merged</span><b id="f-rate">–</b></div>
    <div class="fig"><span>tasks</span><b id="f-tasks">–</b></div>
    <div class="fig"><span>notes</span><b id="f-notes">–</b></div>
    <div class="fig spend"><span id="f-spend">spent today</span><i><em id="f-bar" style="width:0"></em></i></div>
  </div>
</header>

<main class="app">
  <aside class="pane" aria-label="Repositories and tasks">
    <div class="top"><label class="find"><svg aria-hidden="true"><use href="#i-search"/></svg><input id="q" type="search" placeholder="Search tasks" aria-label="Search tasks" autocomplete="off"></label></div>
    <div class="scroll">
      <div class="sec">Repositories <small id="repo-count"></small></div>
      <div class="herd" id="herd"></div>
      <div class="sec">Conversations <small id="task-count"></small></div>
      <div class="filters" id="filters">
        <button type="button" data-f="" aria-pressed="true">All</button>
        <button type="button" data-f="wait" aria-pressed="false">Open</button>
        <button type="button" data-f="good" aria-pressed="false">Merged</button>
        <button type="button" data-f="bad" aria-pressed="false">Closed</button>
        <button type="button" data-f="quiet" aria-pressed="false">Asked</button>
      </div>
      <div class="list"><div class="sel" id="sel" aria-hidden="true"></div><div id="tasks" role="list"></div></div>
    </div>
    <div class="hint"><kbd>j</kbd> <kbd>k</kbd> to move · <kbd>/</kbd> to search</div>
  </aside>

  <section class="pane" aria-label="The selected task">
    <div class="top"><span class="tab"><svg aria-hidden="true"><use href="#ox"/></svg><span id="c-repo">ox</span></span><span class="chip" id="c-channel" hidden></span><span class="grow"></span><a class="ghost" id="c-pr" target="_blank" rel="noreferrer" hidden>Pull request ↗</a></div>
    <div class="scroll" id="c-scroll"><div class="thread" id="thread" aria-live="polite"></div></div>
    <div class="say" id="c-say">Reply to ox's message in your chat app to carry on this task<span class="send" aria-hidden="true"><svg><use href="#i-send"/></svg></span></div>
    <div class="model"><span><b>Claude Opus 5.5</b> · high effort</span><span id="c-cost"></span></div>
  </section>

  <section class="pane" aria-label="Details">
    <div class="top">
      <div class="pills" role="tablist"><span class="pill-sel" id="pill-sel" aria-hidden="true"></span>
        <button type="button" role="tab" id="t-task" aria-selected="true" aria-controls="p-task">Task</button>
        <button type="button" role="tab" id="t-memory" aria-selected="false" aria-controls="p-memory">Memory</button>
        <button type="button" role="tab" id="t-curve" aria-selected="false" aria-controls="p-curve">Progress</button>
      </div>
      <span class="grow"></span><a class="primary" id="d-open" target="_blank" rel="noreferrer" aria-disabled="true">Open on GitHub</a>
    </div>
    <div class="scroll">
      <div class="detail" id="p-task" role="tabpanel" aria-labelledby="t-task"></div>
      <div class="detail" id="p-memory" role="tabpanel" aria-labelledby="t-memory" hidden>
        <label class="probe"><svg aria-hidden="true"><use href="#i-probe"/></svg><input id="probe" type="search" placeholder="What would ox recall for… (try: add a test)" autocomplete="off" aria-label="Test what ox would recall for a task"></label>
        <p class="small" id="probe-note">Type a task to see the notes it would start with, best first.</p>
        <div class="h3" style="margin-top:6px"><span id="mem-title">Notes</span><label class="toggle"><input type="checkbox" id="retired"> retired too</label></div>
        <div id="notes"></div>
      </div>
      <div class="detail" id="p-curve" role="tabpanel" aria-labelledby="t-curve" hidden></div>
    </div>
  </section>
</main>

<script>
var $ = function (id) { return document.getElementById(id); };
var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
var money = function (n) { return "$" + (n || 0).toFixed(2); };
var pct = function (n) { return n == null ? "–" : Math.round(n * 100) + "%"; };
var get = function (path) { return fetch(path).then(function (r) { return r.json(); }); };
var OX = function (style) { return '<svg aria-hidden="true"' + (style ? ' style="' + style + '"' : "") + '><use href="#ox"/></svg>'; };
var TILES = [["#1d1d20", "#8d8b86"], ["#1d1d20", "#b3b1ab"], ["#1d1d20", "#6e6c67"], ["#1d1d20", "#cfcdc8"], ["#1d1d20", "#5a5955"]];
var NL = String.fromCharCode(10);
var CHANNELS = { telegram: "Telegram", discord: "Discord", slack: "Slack", whatsapp: "WhatsApp", github: "GitHub" };
var REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// Numbers move to their new value instead of swapping: a quick ease-out count.
function tween(el, to, fmt, dur) {
  var from = parseFloat(el.getAttribute("data-v"));
  el.setAttribute("data-v", String(to));
  if (REDUCE || from === to) { el.textContent = fmt(to); return; }
  if (isNaN(from)) from = 0;
  var t0 = performance.now(); dur = dur || 700;
  (function step(now) {
    var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}
// Children come in one after another, quickly; nothing waits on them.
function stagger(list, cls, step, max) {
  if (REDUCE) return;
  Array.prototype.forEach.call(list, function (el, i) {
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    el.style.animationDelay = Math.min(i * step, max || 400) + "ms";
  });
}
function replay(el, cls) { if (REDUCE) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
// The highlight under the selected task slides to it, unless the keyboard moved it.
function placeSel(instant) {
  var sel = $("sel"), row = document.querySelector('.task[aria-current="true"]');
  if (!row) { sel.style.opacity = "0"; return; }
  sel.classList.toggle("instant", !!instant || sel.style.opacity !== "1");
  sel.style.opacity = "1";
  sel.style.transform = "translateY(" + row.offsetTop + "px)";
  sel.style.height = row.offsetHeight + "px";
}
function placePill(instant) {
  var on = document.querySelector('.pills button[aria-selected="true"]'), pill = $("pill-sel");
  if (!on) return;
  pill.classList.toggle("instant", !!instant);
  pill.style.transform = "translateX(" + on.offsetLeft + "px)";
  pill.style.width = on.offsetWidth + "px";
}
var state = { repo: "", filter: "", q: "", episodes: [], selected: null, turn: null, convo: null, live: false, overview: null, all: false, detail: null, tab: "task" };

function ago(iso) {
  if (!iso) return "";
  var s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  if (s < 86400 * 30) return Math.floor(s / 86400) + "d";
  return new Date(iso).toLocaleDateString();
}
function title(e) {
  var line = (e.request || "task").split(NL)[0];
  if (line.indexOf("This continues an earlier task") === 0) {
    var at = e.request.indexOf("The owner's reply: ");
    line = at >= 0 ? "Follow-up: " + e.request.slice(at + 19).split(NL)[0] : "Follow-up";
  }
  return line.length > 90 ? line.slice(0, 89) + "…" : line;
}
// One word and a tone for where a task ended up.
function result(e) {
  var v = e.verdict;
  if (v === "merged_clean") return ["merged", "good"];
  if (v === "merged_edited") return ["merged, edited", "warn"];
  if (v === "closed") return ["closed", "bad"];
  if (v === "reverted") return ["reverted", "bad"];
  if (e.status === "shipped") return ["open", "wait"];
  if (e.status === "running") return ["working", "wait"];
  if (e.status === "answered") return ["asked", "quiet"];
  if (e.status === "failed") return ["failed", "bad"];
  return ["gave up", "quiet"];
}
function vClass(r) { return "v " + r[1] + (r[0] === "working" ? " shimmer" : ""); }
function tileOf(repo) {
  var i = Math.max(0, (state.overview ? state.overview.repos : []).indexOf(repo));
  var t = TILES[i % TILES.length];
  return "--tile:" + t[0] + ";--hide:" + t[1];
}
function meter(up, down) {
  var cells = "";
  for (var i = 0; i < Math.min(up, 8); i++) cells += '<i class="up"></i>';
  for (var j = 0; j < Math.min(down, 8 - Math.min(up, 8)); j++) cells += '<i class="down"></i>';
  for (var k = Math.min(up + down, 8); k < 8; k++) cells += "<i></i>";
  return '<span class="meter" role="img" aria-label="helped ' + up + ", hurt " + down + '">' + cells + "</span>";
}
function noteCard(m, extra) {
  return '<div class="note' + (m.retiredAt ? " retired" : "") + '"><div class="row1"><span class="k">' + esc(m.kind) + '</span><span class="s">' + esc(m.subject) + '</span><span class="rec"><span class="plus">+' + m.helped + '</span> <span class="minus">−' + m.hurt + "</span></span></div>" +
    '<div class="b">' + esc(m.body) + '</div><div class="foot">' + meter(m.helped, m.hurt) + "<span>" + esc(m.repo) + "</span>" +
    (m.retiredAt ? "<span>retired: " + esc(m.retiredCause || "") + "</span>" : "") +
    (m.sourceId ? '<button type="button" class="src" data-ep="' + esc(m.sourceId) + '">learned in a task</button>' : "") + (extra || "") + "</div></div>";
}

async function loadOverview() {
  var o = await get("/api/overview");
  state.overview = o;
  $("demo").hidden = !o.demo;
  var gh = $("gh"), g = o.github || {};
  gh.hidden = !!o.demo;
  // A personal token works, but replies come from your account and its permissions are easy to get wrong: offer the app.
  gh.classList.toggle("need", g.via !== "app");
  gh.innerHTML = g.via === "app" ? "<i></i>" + esc(g.name) + "[bot]" : "Sign in with GitHub";
  if (o.stats.successRate == null) $("f-rate").textContent = "–"; else tween($("f-rate"), Math.round(o.stats.successRate * 100), function (v) { return Math.round(v) + "%"; });
  tween($("f-tasks"), o.stats.total, function (v) { return String(Math.round(v)); });
  tween($("f-notes"), o.memory.live, function (v) { return String(Math.round(v)); });
  var used = o.stats.dailyBudget ? Math.min(1, o.stats.spentToday / o.stats.dailyBudget) : 0;
  $("f-spend").textContent = money(o.stats.spentToday) + " of " + money(o.stats.dailyBudget) + " today";
  $("f-bar").style.transform = "scaleX(" + used.toFixed(3) + ")";
  // Only repositories something has happened in, most recent first. Connecting "all
  // repositories" can mean dozens; the quiet ones wait behind one line, not one chip each.
  var busy = o.repoStats.filter(function (r) { return r.tasks > 0 || r.name === state.repo; })
    .sort(function (a, b) { return (b.lastAt || "") < (a.lastAt || "") ? -1 : 1; });
  var quiet = o.repoStats.length - busy.length;
  $("repo-count").textContent = busy.length === o.repoStats.length ? String(o.repoStats.length) : busy.length + " of " + o.repoStats.length;
  var herd = (busy.length > 1 ? [{ name: "", tasks: o.stats.total, label: "All" }] : []).concat(busy.map(function (r) { return { name: r.name, tasks: r.tasks, label: r.name }; }));
  $("herd").innerHTML = herd.map(function (r) {
    var style = r.name ? tileOf(r.name) : "--tile:#1d1d20;--hide:#4a4a4f";
    var pressed = busy.length > 1 ? state.repo === r.name : true;
    return '<button type="button" data-repo="' + esc(r.name) + '" aria-pressed="' + pressed + '">' + OX(style) + esc(r.label) + "<small>" + r.tasks + "</small></button>";
  }).join("") + (quiet > 0 ? '<a class="more-repos" href="/connect/github">' + quiet + " more connected, none used yet</a>" : "") +
    (busy.length === 0 ? '<p class="no-repos">Nothing yet. Message ox and it shows up here.</p>' : "");
}

async function loadTasks() {
  state.episodes = await get("/api/episodes" + (state.repo ? "?repo=" + encodeURIComponent(state.repo) : ""));
  seenSig = sigOf(state.episodes);
  drawTasks(true);
  var list = convos();
  var keep = list.some(function (c) { return c.id === state.selected; });
  if (!keep && list.length) select(list[0].id);
  if (!state.episodes.length) drawEmpty();
}

// The owner's own words for a turn, without the context ox wrapped them in.
function asked(e) {
  var r = e.request || "";
  if (e.kind === "graduation") return "Propose the proved notes for CLAUDE.md";
  var at = r.indexOf("The owner's reply: ");
  if (r.indexOf("This continues an earlier task") === 0 && at >= 0) {
    var rest = r.slice(at + 19), cut = rest.indexOf(NL + NL);
    return cut > 0 ? rest.slice(0, cut) : rest;
  }
  var gh = r.indexOf("The owner's comment: ");
  if (r.indexOf("On GitHub ") === 0 && gh >= 0) return r.slice(gh + 21);
  return r;
}
function firstLine(text, max) {
  var line = String(text || "").split(NL)[0];
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
}
// Tasks grouped into conversations, newest conversation first.
function convos() {
  var map = {}, order = [];
  state.episodes.forEach(function (e) {
    var k = e.conversationId || e.id;
    if (!map[k]) { map[k] = []; order.push(k); }
    map[k].push(e);
  });
  return order.map(function (k) {
    var turns = map[k].slice().sort(function (a, b) { return a.startedAt < b.startedAt ? -1 : 1; });
    return { id: k, turns: turns, first: turns[0], last: turns[turns.length - 1] };
  }).sort(function (a, b) { return a.last.startedAt < b.last.startedAt ? 1 : -1; });
}
function visible() {
  var q = state.q.toLowerCase();
  return convos().filter(function (c) {
    var r = result(c.last);
    if (state.filter && r[1] !== state.filter && !(state.filter === "good" && r[1] === "warn")) return false;
    if (!q) return true;
    return c.turns.some(function (e) { return (e.request + " " + (e.summary || "") + " " + e.repo + " " + (e.prNumber || "")).toLowerCase().indexOf(q) >= 0; });
  });
}

function drawTasks(enter) {
  var rows = visible();
  $("task-count").textContent = rows.length + (rows.length === 1 ? " conversation" : " conversations");
  var shown = state.all || state.q ? rows : rows.slice(0, 40);
  $("tasks").innerHTML = shown.length === 0
    ? '<div class="sec" style="font-weight:400;color:var(--faint)">' + (state.episodes.length ? "Nothing matches." : "Nothing yet. Message ox in your chat app.") + "</div>"
    : shown.map(function (c) {
        var r = result(c.last), n = c.turns.length;
        return '<button type="button" role="listitem" class="task" data-id="' + esc(c.id) + '" aria-current="' + (c.id === state.selected) + '"><b>' + esc(firstLine(asked(c.first), 80)) + "</b><i>" + ago(c.last.startedAt) + '</i><span class="meta"><span class="chip">' + esc(c.first.repo) + "</span>" +
          (n > 1 ? '<span class="count">' + n + " messages</span>" : "") +
          (c.last.prNumber ? "#" + c.last.prNumber + " " : "") + '<span class="' + vClass(r) + '">' + r[0] + "</span></span></button>";
      }).join("") + (shown.length < rows.length ? '<button type="button" class="more" id="more">Show all ' + rows.length + "</button>" : "");
  if (enter) stagger(document.querySelectorAll("#tasks .task"), "enter", 28, 360);
  placeSel(true);
}

function drawEmpty() {
  $("thread").innerHTML = '<div class="when">Nothing here yet</div><div class="who"><svg aria-hidden="true"><use href="#ox"/></svg><div class="msg">Send me a task from Telegram, Discord, Slack or WhatsApp, or run <b>ox task</b> in a terminal. Everything I do shows up here.</div></div>';
  $("p-task").innerHTML = '<p class="empty">Pick a task on the left to see its record.</p>';
}

var SPARK = "✻";
var DOING = ["Cooking", "Brewing", "Simmering", "Pondering", "Tinkering", "Noodling", "Whisking", "Puzzling"];
var DONE = ["Cooked", "Brewed", "Simmered", "Baked", "Noodled", "Whisked", "Stewed", "Churned"];
function hash(text) { var h = 0; for (var i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; return Math.abs(h); }
function span(ms) {
  var sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return sec + "s";
  var m = Math.floor(sec / 60);
  return m < 60 ? m + "m " + (sec % 60) + "s" : Math.floor(m / 60) + "h " + (m % 60) + "m";
}
// What ox said, without the block it ends with for ox itself.
function clean(text) {
  var at = String(text || "").indexOf("<ox>");
  return (at >= 0 ? text.slice(0, at) : String(text || "")).trim();
}
function timeline(items, done) {
  var list = (items || []).slice();
  // When done, the last thing it said is the reply below, so it isn't repeated here.
  if (done) { for (var i = list.length - 1; i >= 0; i--) if (list[i].kind === "say") { list.splice(i, 1); break; } }
  return list.map(function (it) {
    if (it.kind === "think") return '<p class="think">' + esc(it.text.trim()) + "</p>";
    if (it.kind === "step") return '<p class="step">' + esc(it.text) + "</p>";
    var said = clean(it.text);
    return said ? '<p class="talk">' + esc(said) + "</p>" : "";
  }).join("") || '<p class="step">Getting started…</p>';
}
function process(e, trace) {
  var items = trace && trace.items;
  if (e.status === "running") {
    return '<div class="proc live" data-proc><div class="proc-head"><span class="spark">' + SPARK + '</span><span class="verb shimmer" data-verb>' + DOING[hash(e.id) % DOING.length] + '…</span><span class="elapsed" data-elapsed data-t0="' + esc(e.startedAt) + '">' + span(Date.now() - Date.parse(e.startedAt)) + '</span></div><div class="tl" data-tl>' + timeline(items, false) + "</div></div>";
  }
  if (!items || !items.length) return "";
  var end = Date.parse((trace && trace.endedAt) || e.endedAt || e.startedAt);
  return '<details class="proc"><summary><span class="spark">' + SPARK + "</span>" + DONE[hash(e.id) % DONE.length] + " for " + span(end - Date.parse(e.startedAt)) + '<span class="chev" aria-hidden="true">›</span></summary><div class="tl">' + timeline(items, true) + "</div></details>";
}
function turnHtml(t) {
  var e = t.episode, r = result(e), parts = [];
  parts.push('<div class="msg me" data-pick="' + esc(e.id) + '">' + esc(asked(e)) + "</div>");
  parts.push(process(e, t.trace));
  if (e.status !== "running") {
    var denied = e.error && (e.error.indexOf("403") >= 0 || e.error.indexOf("not accessible") >= 0 || e.error.indexOf("401") >= 0);
    var byApp = e.error && e.error.indexOf("by integration") >= 0;
    var said = byApp ? "The ox app isn't allowed to push this to " + e.repo + ". If it changes GitHub Actions workflows, give the app the Workflows permission on GitHub, then ask again."
      : denied ? "GitHub didn't let me push to " + e.repo + ". Sign in with GitHub (top right) and choose the repositories I can use, then ask again."
      : e.error ? "That didn't work: " + e.error : clean(e.summary) || "Done.";
    parts.push('<div class="who"><svg aria-hidden="true"><use href="#logo"/></svg><div class="msg' + (e.error ? " err" : "") + '" data-said>' + esc(said) + "</div></div>");
    if (e.prUrl) parts.push('<a class="prchip" href="' + esc(e.prUrl) + '" target="_blank" rel="noreferrer"><svg aria-hidden="true"><use href="#i-pr"/></svg>' + esc(e.repo) + "#" + e.prNumber + ' <span class="go">›</span></a>');
    var grade = { good: "Merged as is", warn: "Merged after your edits", bad: r[0] === "failed" ? "Failed" : "Closed without merging", wait: "Waiting for you to merge or close it", quiet: r[0] === "asked" ? "Asked instead of guessing" : "No pull request" }[r[1]];
    parts.push('<div class="grade v ' + r[1] + '">' + esc(grade) + "</div>");
  }
  return '<div class="turn" data-turn="' + esc(e.id) + '" data-status="' + e.status + '">' + parts.join("") + "</div>";
}

// quiet: a background refresh, nothing moves. instant: the keyboard moved, so nothing animates.
async function select(id, quiet, instant) {
  state.selected = id;
  Array.prototype.forEach.call(document.querySelectorAll(".task"), function (b) { b.setAttribute("aria-current", String(b.getAttribute("data-id") === id)); });
  placeSel(quiet || instant);
  var c = await get("/api/conversation?id=" + encodeURIComponent(id));
  if (state.selected !== id || !c.turns || !c.turns.length) return;
  state.convo = c;
  drawThread(c, quiet, instant);
  pickTurn(state.turn && c.turns.some(function (t) { return t.episode.id === state.turn; }) ? state.turn : c.turns[c.turns.length - 1].episode.id, quiet || instant);
}
async function pickTurn(id, still) {
  state.turn = id;
  Array.prototype.forEach.call(document.querySelectorAll(".turn"), function (el) { el.classList.toggle("picked", el.getAttribute("data-turn") === id && state.convo.turns.length > 1); });
  var d = await get("/api/episode?id=" + encodeURIComponent(id));
  if (state.turn !== id || d.error) return;
  state.detail = d;
  drawTask(d, still);
}

function drawThread(c, quiet, instant) {
  var last = c.turns[c.turns.length - 1].episode;
  $("c-repo").textContent = last.repo;
  $("c-channel").hidden = !c.channel;
  $("c-channel").textContent = c.channel ? (CHANNELS[c.channel] || c.channel) : "";
  var pr = c.turns.slice().reverse().find(function (t) { return t.episode.prUrl; });
  $("c-pr").hidden = !pr;
  if (pr) $("c-pr").href = pr.episode.prUrl;
  var tokens = c.turns.reduce(function (n, t) { return n + t.episode.inputTokens + t.episode.outputTokens; }, 0);
  $("c-cost").textContent = c.turns.length + (c.turns.length === 1 ? " message" : " messages") + " · " + Math.round(tokens / 1000) + "K tokens";
  $("c-say").firstChild.textContent = c.channel ? "Keep talking in " + (CHANNELS[c.channel] || c.channel) + " to carry on" : "Keep talking in your chat app to carry on";
  $("thread").innerHTML = '<div class="when">' + esc(new Date(c.turns[0].episode.startedAt).toLocaleString()) + "</div>" + c.turns.map(turnHtml).join("");
  state.live = c.turns.some(function (t) { return t.episode.status === "running"; });
  followTail();
  if (quiet) return;
  $("c-scroll").scrollTop = $("c-scroll").scrollHeight;
  if (!instant) stagger($("thread").querySelectorAll(".turn:last-child > *"), "in", 55, 400);
}
function followTail() {
  Array.prototype.forEach.call(document.querySelectorAll("[data-tl]"), function (tl) { tl.scrollTop = tl.scrollHeight; });
}
// Text that arrives as it is written: the reply of a task that just finished.
function typeOut(el, text) {
  if (REDUCE || !el) return;
  var shown = 0, step = Math.max(2, Math.round(text.length / 90));
  el.textContent = "";
  (function tick() {
    shown = Math.min(text.length, shown + step);
    el.textContent = text.slice(0, shown);
    if (shown < text.length) requestAnimationFrame(tick);
  })();
}

// While something runs, the thread follows it: thinking and steps stream in, the timer counts.
async function pulse() {
  if (!state.live || !state.selected) return;
  var id = state.selected, c = await get("/api/conversation?id=" + encodeURIComponent(id));
  if (state.selected !== id || !c.turns) return;
  var thread = $("thread"), changedShape = false;
  c.turns.forEach(function (t) {
    var e = t.episode, el = thread.querySelector('.turn[data-turn="' + e.id + '"]');
    if (!el) { thread.insertAdjacentHTML("beforeend", turnHtml(t)); var added = thread.lastElementChild; stagger(added.children, "in", 55, 300); changedShape = true; return; }
    if (e.status === "running") {
      var tl = el.querySelector("[data-tl]"), v = t.trace ? t.trace.version : 0;
      if (tl && String(v) !== tl.getAttribute("data-v")) {
        var near = tl.scrollHeight - tl.scrollTop - tl.clientHeight < 40;
        tl.innerHTML = timeline(t.trace && t.trace.items, false);
        tl.setAttribute("data-v", String(v));
        if (near) tl.scrollTop = tl.scrollHeight;
      }
      return;
    }
    if (el.getAttribute("data-status") === "running") {
      // It just finished: swap the live block for the record, and let the reply write itself in.
      var tmp = document.createElement("div");
      tmp.innerHTML = turnHtml(t);
      var fresh = tmp.firstElementChild;
      el.replaceWith(fresh);
      stagger(Array.prototype.slice.call(fresh.children, 1), "in", 70, 300);
      var said = fresh.querySelector("[data-said]");
      if (said) typeOut(said, said.textContent);
      changedShape = true;
    }
  });
  state.convo = c;
  state.live = c.turns.some(function (t) { return t.episode.status === "running"; });
  if (changedShape) {
    $("c-scroll").scrollTop = $("c-scroll").scrollHeight;
    loadOverview(); refreshList();
    if (!state.live) pickTurn(c.turns[c.turns.length - 1].episode.id, true);
  }
}
// New messages show up on their own: a cheap look at the task list every few seconds,
// and only what changed is redrawn.
var seenSig = "";
function sigOf(list) { return list.map(function (e) { return e.id + ":" + e.status; }).join(","); }
async function watch() {
  if (document.hidden) return;
  var list = await get("/api/episodes" + (state.repo ? "?repo=" + encodeURIComponent(state.repo) : ""));
  var next = sigOf(list);
  if (next === seenSig) return;
  var before = state.episodes, onTop = convos()[0] && convos()[0].id === state.selected;
  seenSig = next;
  state.episodes = list;
  drawTasks();
  loadOverview();
  var added = list.filter(function (e) { return !before.some(function (b) { return b.id === e.id; }); });
  var mine = added.find(function (e) { return e.conversationId === state.selected; });
  if (mine) { state.live = true; pulse(); return; }
  var elsewhere = added.find(function (e) { return e.conversationId !== state.selected; });
  // Someone just messaged ox: if you were on the newest conversation, follow it to the new one.
  if (elsewhere && (onTop || !state.selected)) { state.turn = null; select(elsewhere.conversationId); return; }
  if (!state.live && state.selected) select(state.selected, true);
}
async function refreshList() {
  state.episodes = await get("/api/episodes" + (state.repo ? "?repo=" + encodeURIComponent(state.repo) : ""));
  seenSig = sigOf(state.episodes);
  drawTasks();
}
function ticks() {
  Array.prototype.forEach.call(document.querySelectorAll("[data-elapsed]"), function (el) { el.textContent = span(Date.now() - Date.parse(el.getAttribute("data-t0"))); });
  var verb = Math.floor(Date.now() / 3200);
  Array.prototype.forEach.call(document.querySelectorAll("[data-verb]"), function (el) {
    var word = DOING[(verb + el.textContent.length) % DOING.length] + "…";
    if (el.getAttribute("data-w") !== String(verb)) { el.setAttribute("data-w", String(verb)); el.textContent = word; }
  });
}

function drawTask(d, still) {
  var e = d.episode, r = result(e);
  var took = e.endedAt ? Math.max(1, Math.round((new Date(e.endedAt) - new Date(e.startedAt)) / 60000)) + " min" : "–";
  $("d-open").setAttribute("aria-disabled", String(!e.prUrl));
  if (e.prUrl) $("d-open").href = e.prUrl; else $("d-open").removeAttribute("href");
  $("p-task").innerHTML =
    "<h2>" + esc(firstLine(asked(e), 140)) + "</h2>" +
    '<div class="by">' + OX(tileOf(e.repo)) + "ox · " + esc(e.repo) + (e.prNumber ? "#" + e.prNumber : "") + " · " + ago(e.startedAt) + (ago(e.startedAt) === "now" ? "" : " ago") + "</div>" +
    '<dl class="facts">' +
      '<dt>Result</dt><dd><span class="' + vClass(r) + '">' + r[0] + "</span></dd>" +
      "<dt>Pull request</dt><dd>" + (e.prUrl ? '<a href="' + esc(e.prUrl) + '" target="_blank" rel="noreferrer">' + esc(e.repo) + "#" + e.prNumber + "</a>" : "none") + "</dd>" +
      "<dt>Asked from</dt><dd>" + esc(d.channel ? (CHANNELS[d.channel] || d.channel) : "the terminal or unknown") + "</dd>" +
      "<dt>Cost</dt><dd>" + money(e.costUsd) + "</dd>" +
      "<dt>Tokens</dt><dd>" + (e.inputTokens || 0).toLocaleString() + " in · " + (e.outputTokens || 0).toLocaleString() + " out</dd>" +
      "<dt>Took</dt><dd>" + took + "</dd>" +
    "</dl>" +
    (e.summary ? '<p class="sum">' + esc(e.summary) + "</p>" : "") +
    '<div class="h3">Notes it started with <small>' + d.recalled.length + "</small></div>" +
    (d.recalled.length ? d.recalled.map(function (m) { return noteCard(m); }).join("") : '<p class="empty">None. It started from nothing.</p>') +
    '<div class="h3">Notes it wrote <small>' + d.learned.length + "</small></div>" +
    (d.learned.length ? d.learned.map(function (m) { return noteCard(m); }).join("") : '<p class="empty">None.</p>');
  if (still) return;
  var p = $("p-task");
  replay(p.querySelector(".facts"), "in");
  Array.prototype.forEach.call(p.querySelectorAll(".facts > *"), function (el, i) { el.style.animationDelay = Math.floor(i / 2) * 30 + "ms"; });
  stagger(p.querySelectorAll(".note"), "in", 45, 400);
  fillMeters(p);
}
function fillMeters(root) {
  if (REDUCE) return;
  root.classList.remove("fill"); void root.offsetWidth; root.classList.add("fill");
  Array.prototype.forEach.call(root.querySelectorAll(".meter"), function (m, j) {
    Array.prototype.forEach.call(m.children, function (c, i) { c.style.animationDelay = 160 + j * 40 + i * 35 + "ms"; });
  });
}

async function drawNotes(enter) {
  var about = $("probe").value.trim();
  var repo = state.repo || (state.overview && state.overview.repos[0]) || "";
  var notes;
  if (about) {
    notes = await get("/api/recall?about=" + encodeURIComponent(about) + "&repo=" + encodeURIComponent(repo));
    $("mem-title").textContent = "What a task in " + repo + " would start with";
    $("probe-note").textContent = notes.length + " note" + (notes.length === 1 ? "" : "s") + ", in the order the model would read them. Rules and mistakes are always included.";
  } else {
    notes = await get("/api/memories?" + (state.repo ? "repo=" + encodeURIComponent(state.repo) + "&" : "") + ($("retired").checked ? "retired=1" : ""));
    $("mem-title").textContent = notes.length + " note" + (notes.length === 1 ? "" : "s") + (state.repo ? " about " + state.repo : "");
    $("probe-note").textContent = "Type a task to see the notes it would start with, best first.";
  }
  $("notes").innerHTML = notes.length
    ? notes.map(function (m) { return noteCard(m, m.score != null ? "<span>score " + m.score.toFixed(2) + "</span>" : ""); }).join("")
    : '<p class="empty">' + (about ? "Nothing would be recalled for that." : "Nothing learned yet. Notes appear as ox works.") + "</p>";
  if (enter) { stagger($("notes").querySelectorAll(".note"), "in", 35, 420); fillMeters($("notes")); }
}

async function drawCurve(quiet) {
  var o = state.overview, weeks = await get("/api/curve" + (state.repo ? "?repo=" + encodeURIComponent(state.repo) : ""));
  var graded = weeks.filter(function (w) { return w.mergeRate != null; });
  var last = graded[graded.length - 1], first = graded[0];
  var W = 560, H = 230, L = 30, B = 26, T = 10;
  var max = Math.max.apply(null, weeks.map(function (w) { return w.clean + w.edited + w.rejected; }).concat([1]));
  var bw = Math.min(46, (W - L) / Math.max(weeks.length, 1) * 0.56);
  var x = function (i) { return L + (W - L) * (i + 0.5) / Math.max(weeks.length, 1); };
  var y = function (n) { return T + (H - T - B) * (1 - n / max); };
  var svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Graded pull requests per week"><defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#0a0a0b"/><path d="M0 0v6" stroke="#8d8b86" stroke-width="2"/></pattern></defs>';
  [0, 0.5, 1].forEach(function (f) { var v = Math.round(max * f); svg += '<line x1="' + L + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#232326" stroke-dasharray="' + (f ? "3 4" : "0") + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "</text>"; });
  weeks.forEach(function (w, i) {
    var base = 0;
    [[w.clean, "#ecebe8"], [w.edited, "#6e6c67"], [w.rejected, "url(#hatch)"]].forEach(function (p) {
      if (!p[0]) return;
      svg += '<rect class="' + (quiet ? "" : "grow") + '" style="animation-delay:' + (i * 45) + 'ms" x="' + (x(i) - bw / 2) + '" y="' + y(base + p[0]) + '" width="' + bw + '" height="' + (y(base) - y(base + p[0])) + '" fill="' + p[1] + '" stroke="#0a0a0b" stroke-width="1.5"/>';
      base += p[0];
    });
    svg += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(w.week.slice(5)) + "</text>";
  });
  svg += "</svg>";
  var repos = o.repoStats.filter(function (r) { return !state.repo || r.name === state.repo; });
  $("p-curve").innerHTML =
    '<div class="tiles">' +
      '<div class="tile"><span>Merged, of graded</span><b class="cond" data-to="' + (last && last.mergeRate != null ? Math.round(last.mergeRate * 100) : "") + '" data-f="pct">' + pct(last ? last.mergeRate : null) + "</b><small>" + (first && last && first !== last ? "was " + pct(first.mergeRate) + " in the first graded week" : "this week") + "</small></div>" +
      '<div class="tile"><span>Merged untouched</span><b class="cond" data-to="' + (last && last.cleanRate != null ? Math.round(last.cleanRate * 100) : "") + '" data-f="pct">' + pct(last ? last.cleanRate : null) + "</b><small>" + (first && last && first !== last ? "was " + pct(first.cleanRate) : "the stricter measure") + "</small></div>" +
      '<div class="tile"><span>Tasks</span><b class="cond" data-to="' + o.stats.total + '" data-f="n">' + o.stats.total + "</b><small>" + o.stats.shipped + " pull requests, " + o.stats.asked + " questions</small></div>" +
      '<div class="tile"><span>Spent in all</span><b class="cond" data-to="' + o.stats.costUsd + '" data-f="money">' + money(o.stats.costUsd) + "</b><small>" + money(o.stats.spentToday) + " today of " + money(o.stats.dailyBudget) + "</small></div>" +
    "</div>" +
    '<div class="h3">Graded each week <small>' + (graded.length ? graded.length + " weeks" : "nothing graded yet") + "</small></div>" +
    '<div class="chart">' + svg + '<div class="key"><span><i style="background:#ecebe8"></i>merged as is</span><span><i style="background:#6e6c67"></i>merged after edits</span><span><i style="background:repeating-linear-gradient(45deg,#8d8b86 0 2px,#0a0a0b 2px 5px)"></i>closed</span></div></div>' +
    '<div class="h3">By repository</div>' +
    "<table><tr><th>Repository</th><th>Tasks</th><th>Merged</th><th>Notes</th></tr>" +
    repos.map(function (r) { return "<tr><td>" + esc(r.name) + "</td><td>" + r.tasks + "</td><td>" + (r.graded ? r.merged + " of " + r.graded : "–") + "</td><td>" + r.notes + "</td></tr>"; }).join("") + "</table>";
  if (quiet) return;
  var F = { pct: function (v) { return Math.round(v) + "%"; }, n: function (v) { return String(Math.round(v)); }, money: money };
  Array.prototype.forEach.call($("p-curve").querySelectorAll("b[data-to]"), function (b) {
    var to = b.getAttribute("data-to"); if (to === "") return;
    b.removeAttribute("data-v"); b.setAttribute("data-v", "0"); tween(b, parseFloat(to), F[b.getAttribute("data-f")], 800);
  });
}

function show(tab, quiet) {
  var changed = state.tab !== tab;
  state.tab = tab;
  ["task", "memory", "curve"].forEach(function (t) {
    $("t-" + t).setAttribute("aria-selected", String(t === tab));
    $("p-" + t).hidden = t !== tab;
  });
  placePill(quiet);
  if (changed && !quiet) replay($("p-" + tab), "enter");
  if (tab === "memory") drawNotes(!quiet);
  if (tab === "curve") drawCurve(quiet);
}

$("t-task").addEventListener("click", function () { show("task"); });
$("t-memory").addEventListener("click", function () { show("memory"); });
$("t-curve").addEventListener("click", function () { show("curve"); });
$("herd").addEventListener("click", function (ev) {
  var b = ev.target.closest("button"); if (!b) return;
  state.repo = b.getAttribute("data-repo"); state.all = false;
  Array.prototype.forEach.call($("herd").children, function (x) { x.setAttribute("aria-pressed", String(x === b)); });
  loadTasks();
  if (state.tab !== "task") show(state.tab, false);
});
$("filters").addEventListener("click", function (ev) {
  var b = ev.target.closest("button"); if (!b) return;
  state.filter = b.getAttribute("data-f");
  Array.prototype.forEach.call($("filters").children, function (x) { x.setAttribute("aria-pressed", String(x === b)); });
  drawTasks(true);
});
$("tasks").addEventListener("click", function (ev) {
  if (ev.target.id === "more") { state.all = true; drawTasks(); return; }
  var b = ev.target.closest(".task"); if (b) { state.turn = null; select(b.getAttribute("data-id")); }
});
document.addEventListener("click", function (ev) {
  var src = ev.target.closest && ev.target.closest("button.src");
  if (src) {
    var ep = src.getAttribute("data-ep"), found = state.episodes.find(function (e) { return e.id === ep; });
    state.turn = ep; select(found ? found.conversationId : ep); show("task");
    return;
  }
  var pick = ev.target.closest && ev.target.closest("[data-pick]");
  if (pick) { pickTurn(pick.getAttribute("data-pick")); show("task"); }
});
$("q").addEventListener("input", function () { state.q = $("q").value; drawTasks(); });
var probing;
$("probe").addEventListener("input", function () { clearTimeout(probing); probing = setTimeout(drawNotes, 180); });
$("retired").addEventListener("change", drawNotes);
document.addEventListener("keydown", function (ev) {
  if (ev.target.tagName === "INPUT" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === "/") { ev.preventDefault(); $("q").focus(); return; }
  if (ev.key !== "j" && ev.key !== "k") return;
  var rows = visible(), i = rows.findIndex(function (c) { return c.id === state.selected; });
  var next = rows[Math.min(rows.length - 1, Math.max(0, i + (ev.key === "j" ? 1 : -1)))];
  if (next && next.id !== state.selected) {
    state.turn = null;
    select(next.id, false, true);
    var el = document.querySelector('.task[data-id="' + next.id + '"]');
    if (el) el.scrollIntoView({ block: "nearest" });
  }
});

setInterval(function () { if (state.live) { ticks(); } }, 1000);
setInterval(function () { if (state.live && !document.hidden) pulse(); }, 1200);
setInterval(function () { watch().catch(function () {}); }, 2500);
(async function start() {
  placePill(true);
  addEventListener("resize", function () { placePill(true); placeSel(true); });
  await loadOverview();
  await loadTasks();
  // Fresh numbers every half minute, without losing the selection.
  setInterval(async function () {
    await loadOverview();
    var before = state.selected;
    await refreshList();
    if (before && !state.live) select(before, true);
    if (state.tab === "curve") drawCurve(true);
  }, 30000);
})();
</script>
</body>
</html>`;
