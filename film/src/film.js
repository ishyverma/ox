// The film: 24 frames a second, a new drawing every 2. 120 beats a minute, so a beat is 12 frames.
'use strict';
const END = 864, SCENES = [], scene = (name, from, to, draw) => SCENES.push({ name, from, to, draw });
const DUSK = [GREY[0], GREY[1], GREY[2], GREY[3], GREY[4], GREY[5], GREY[6], GREY[7]];
const CODE = [[0, 5, 3], [1, 9, 4, 6], [2, 4, 11], [2, 7, 2, 5], [1, 3], [0, 8, 6], [1, 5, 5, 3], [1, 12, 2], [2, 6, 4], [0, 2]];
function codeLines(g, x, y, lh, u, scroll, cols = [GREY[5], GREY[6], GREY[4]], n = 12) { for (let i = 0; i < n; i++) { const r = CODE[(i + scroll) % CODE.length]; let X = x + r[0] * u * 2.4; r.slice(1).forEach((w, k) => { g.fillStyle = cols[(i + scroll + k) % cols.length]; g.fillRect(X, y + i * lh, w * u, lh * .42); X += (w + 1) * u; }); } }

// ---------- 1. found a bug ----------
const SH1 = shadeOf('#050506');
function screenBug(q, f) {
  q.fillStyle = '#101013'; q.fillRect(0, 0, 460, 320); codeLines(q, 40, 34, 26, 13, 0);
  const err = f >= 28 && f < 40; if (err && (f >> 2) & 1) { q.fillStyle = RED; q.globalAlpha = .28; q.fillRect(0, 0, 460, 320); q.globalAlpha = 1; }
  if (f < 38) { const x = kf([[6, -60], [24, 210], [30, 222], [36, 222]], f); q.fillStyle = '#101013'; if (x > -40) { bug(q, x + 6, 160 + ((f >> 1) & 1) * 4, f > 30 ? 13 : 9.5, f >> 1, { rim: WH, rot: 90 * (f < 28) }); } }
}
function s1(g, f) {
  const z = kf([[0, 1.5], [6, 1.12], [12, 1.02], [20, 1], [92, 1.05]], f), sh = f === 40 || f === 42 ? (f === 40 ? 12 : -7) : 0;
  g.save(); g.translate(960 + sh, 560 + sh); g.scale(z, z); g.translate(-960, -560);
  burst(g, 960, 600, 18, GREY[1], '#202024', GREY[3], f * .22);
  if (f === 40) { g.fillStyle = 'rgba(252,252,253,.7)'; g.fillRect(-900, -900, 3800, 2900); }
  const hop = f >= 72 ? kf([[72, 200], [76, -46], [80, 14], [84, -6], [88, 0]], f) : 400, scared = f >= 72;
  twoPass(g, g => {
    title(g, 'FOUND', 366, 290, 570, f, 44, { shadow: SH1, arc: -34, v: [960, 640] }); title(g, 'A BUG', 1556, 290, 540, f, 56, { shadow: SH1, arc: -34, v: [960, 640], face: WH });
    if (scared && hop < 300) withShadow(g, SH1, q => oxHead(q, 985, 300 + hop, 7.2, { look: kf([[76, 0, .5], [84, 0, .5], [86, -.9, .7], [94, -.9, .7]], f), sy: hop < 0 ? 1.08 : 1, ear: f < 80 ? 3 : 0, blink: f === 84, wide: f < 84, line: 2 }));
    computer(g, 930, 640, .98, kf([[0, -4], [38, -2.5], [40, 2.4], [44, -3.4], [48, -2.5]], f), q => screenBug(q, f), { shadow: SH1, lamp: f >= 40 ? RED : GREEN });
  });
  // the bug, out of the screen and very much in the room
  if (f >= 38) { const k = kf([[38, 910, 640, 12, 0], [40, 720, 600, 24, -20], [44, 520, 720, 32, -12], [48, 440, 770, 29, 0], [72, 430, 768, 29, 0], [76, 330, 700, 29, -16], [80, 300, 790, 29, 6], [96, 250, 780, 29, 0]], f), j = f > 50 && f < 72 ? ((f >> 1) & 1) * 10 : 0; withShadow(g, { solid: [24, 28, 'rgba(5,5,6,.8)'] }, q => bug(q, k[0], k[1] - j, k[2], f >> 1, { rot: k[3], rim: WH })); }
  if (f >= 40 && f < 46) rays(g, 930, 620, 40, f, { r0: 330, r1: 520, l0: 60, l1: 260, w0: 4, w1: 13, cols: [WH, PAPER, RED], taper: true });
  g.restore();
}
// ---------- 2. text the ox ----------
const SH2 = shadeOf('#55555b'), MSG = 'fix the login bug';
function phone(g, x, y, s, rot, f, inside) {
  const M = place(0, 0, x, y, s, s, rot), t = p => tp(M, p);
  withShadow(g, { solid: [38, 42, '#55555b'], hatch: [60, 66, '#55555b'], gap: 11, lw: 5 }, q => {
    box3(q, t(rrectC(-238, -440, 476, 880, 74, 8)), [58 * s, 30 * s], GREY[2], INK, 15 * s); q.save(); trace(q, [t(rrectC(-212, -414, 424, 828, 52, 8))]); q.clip(); q.transform(M[0], M[3], M[1], M[4], M[2], M[5]); q.translate(-212, -414); inside(q); q.restore(); });
}
function chat(q, f) { // a 424 x 828 screen
  q.fillStyle = GREY[1]; q.fillRect(0, 0, 424, 828); q.fillStyle = GREY[2]; q.fillRect(0, 0, 424, 128); q.save(); q.beginPath(); q.arc(66, 74, 36, 0, 7); q.fillStyle = GREY[3]; q.fill(); q.clip(); oxHead(q, 66, 76, 1.35, { line: 1.2 }); q.restore();
  say(q, 'ox', 118, 60, 34, WH, 750); say(q, 'on your laptop', 118, 95, 21, GREY[5], 500); q.fillStyle = INK; q.beginPath(); q.roundRect(150, 14, 124, 26, 13); q.fill();
  say(q, 'Yesterday', 212, 168, 19, GREY[4], 550, 'center'); q.fillStyle = GREY[2]; q.beginPath(); q.roundRect(26, 0 + 196, 226, 62, [24, 24, 24, 8]); q.fill(); say(q, '#17 is merged', 48, 228, 27, GREY[5], 550);
  const sent = f >= 176, n = Math.floor(clamp((f - 142) / 30) * MSG.length), up = sent ? kf([[176, 600], [180, 280], [184, 312], [188, 304]], f) : 0;
  if (sent) { q.fillStyle = PAPER; q.beginPath(); q.roundRect(92, up, 306, 82, [30, 30, 8, 30]); q.fill(); say(q, MSG, 245, up + 42, 33, INK, 650, 'center'); }
  if (f >= 188) { const s = popAt(f, 188); q.save(); q.translate(26, 496); q.scale(s, s); q.fillStyle = GREY[3]; q.beginPath(); q.roundRect(0, -78, 190, 82, [30, 30, 30, 8]); q.fill(); if (f < 200) for (let i = 0; i < 3; i++) { q.fillStyle = ((f >> 1) + i) % 3 ? GREY[5] : WH; q.beginPath(); q.arc(62 + i * 33, -37, 9, 0, 7); q.fill(); } else say(q, 'On it.', 95, -36, 35, WH, 650, 'center'); q.restore(); }
  q.fillStyle = GREY[2]; q.beginPath(); q.roundRect(20, 726, 384, 78, 39); q.fill(); const shown = sent ? '' : MSG.slice(0, n); if (shown) say(q, shown, 48, 766, 31, WH, 550); else say(q, 'Message', 48, 766, 31, GREY[4], 500);
  if (!sent && (f >> 2) & 1) { q.font = '550 31px Figtree'; const w = q.measureText(shown).width; q.fillStyle = WH; q.fillRect(50 + w, 748, 3, 36); }
  const press = f >= 172 && f < 178 ? .84 : 1; q.fillStyle = n > 1 || sent ? PAPER : GREY[4]; q.beginPath(); q.arc(364, 765, 29 * press, 0, 7); q.fill(); line(q, [[364, 780], [364, 752]], INK, 6, 'round'); line(q, [[353, 762], [364, 751], [375, 762]], INK, 6, 'round');
}
const ICON_AT = [[330, 560, -10], [230, 800, 8], [560, 900, -6], [1610, 590, 9], [1700, 850, -8]];
function s2(g, f) {
  const u = clamp((f - 214) / 26), k = LEAVE(u), z = Math.exp(Math.log(5.2) * k), pan = kf([[96, 1500], [100, 420], [104, -60], [108, 16], [112, 0]], f);
  const near = at(f, 132, 146) - at(f, 178, 190); const paper = () => burst(g, 960, 620, 16, GREY[5], '#9d9da3', '#b4b4b9', -f * .2, { hole: .3, amt: .6 }); // it stays put while the phone slides in
  g.save(); if (pan) paper(); g.translate(pan, 0); g.translate(960, lerp(620, 540, k)); g.scale(z, z); g.rotate(rad(5 * k)); g.translate(-960, -620);
  g.translate(960, 560); g.rotate(rad(3 * near)); g.scale(1 + .85 * near, 1 + .85 * near); g.translate(-lerp(960, 1000, near), -lerp(560, 780, near));
  if (!pan) paper();
  twoPass(g, g => {
    title(g, 'TEXT', 372, 290, 580, f, 108, { shadow: SH2, arc: -30, v: [960, 660] }); title(g, 'THE OX', 1580, 290, 590, f, 118, { shadow: SH2, arc: -26, v: [960, 660] });
    ICON_AT.forEach(([x, y, r], i) => { const s = popAt(f, 126 + i * 4); appTile(g, i, x, y + Math.sin(f * .12 + i * 2) * 8, s * 1.34, r + Math.sin(f * .1 + i) * 3); });
    phone(g, 960, 610, .98, kf([[96, 14], [104, -8], [110, -3], [118, -5]], f), f, q => chat(q, f));
  });
  if (f >= 172 && f < 178) rays(g, 1138, 915, 18, 4, { r0: 60, r1: 74, l0: 26, l1: 60, w0: 3, w1: 7, cols: [WH], taper: true });
  if (f >= 152 && f < 206) { const p = kf([[152, 1560, 1180], [160, 1290, 990], [168, 1160, 966], [172, 1146, 938], [176, 1150, 946], [184, 1180, 990], [196, 1340, 1120], [204, 1540, 1300]], f); hand(g, p[0], p[1], f >= 172 && f < 176 ? 21 : 23, -28, { cuff: GREY[7], shadow: { solid: [20, 24, 'rgba(10,10,11,.4)'] } }); }
  g.restore();
}
// ---------- 3. the pixel field: reading code is ploughing ----------
const HZ = 560;
function nightSky(q, f, o = {}) { const [mx, my, mr] = o.moon || [1500, 250, 96]; q.fillStyle = lin(q, 0, 0, 0, HZ, o.sky || [[0, GREY[0]], [.45, GREY[1]], [.75, GREY[2]], [1, GREY[4]]]); q.fillRect(0, 0, W, HZ); q.fillStyle = radg(q, mx, my, mr * 4.6, [[0, 'rgba(236,235,232,.62)'], [.24, 'rgba(142,142,148,.42)'], [1, 'rgba(58,58,64,0)']]); q.fillRect(0, 0, W, HZ); fill(q, [ellC(mx, my, mr, mr)], GREY[7]); for (const [a, b, c] of [[-.3, -.2, .2], [.25, .3, .26], [.3, -.42, .13], [-.35, .42, .12]]) fill(q, [ellC(mx + a * mr, my + b * mr, c * mr, c * mr)], GREY[6]); }
function hills(q, scroll, h, amp, col, seed, base = HZ + 10) { const p = []; for (let i = -1; i <= 14; i++) { const X = i * 160 - (scroll % 160), r = rng(seed + i + Math.floor(scroll / 160)); r(); p.push([X, base - h - r() * amp]); } fill(q, [ground(p, base + 6)], col); }
const FIELD = [[HZ, 34], [594, 46], [640, 62], [702, 84], [786, 112], [898, 182]];
// rows of soil whose clods are lines of code. Where the plough has been (left of px) they glow
function field(q, scroll, px, f, tests) {
  FIELD.forEach(([y, h], r) => {
    fill(q, [rectC(0, y, W, h + 2)], r & 1 ? GREY[1] : '#1c1c20'); fill(q, [rectC(0, y, W, Math.max(4, h * .1))], GREY[0]);
    const k = .34 + r * .15, u = h * .3, n = rng(40 + r); let X = -((scroll * k) % (u * 60)); const row = []; for (let i = 0; i < 60; ) { const w = 2 + (n() * 5 | 0); row.push([i, w, n()]); i += w + 1 + (n() > .82 ? 3 : 0); }
    for (let rep = 0; rep < 1 + Math.ceil(W / (u * 60)) + 1; rep++) for (const [i, w, c] of row) { const x = X + (rep * 60 + i) * u; if (x > W || x + w * u < 0) continue; const read = r >= 4 ? x < px : x < px - 60 + r * 20, y0 = y + h * .34; if (read) { fill(q, [rectC(x, y0 + h * .1, w * u, h * .36)], GREY[3]); fill(q, [rectC(x, y0 - h * .06, w * u, h * .36)], tests && c > .55 ? GREEN : c > .6 ? WH : c > .3 ? GREY[6] : GREY[5]); } else fill(q, [rectC(x, y0, w * u, h * .32)], GREY[3]); }
  });
  q.fillStyle = lin(q, 0, 940, 0, H, [[0, 'rgba(10,10,11,0)'], [1, 'rgba(10,10,11,.85)']]); q.fillRect(0, 940, W, 140);
}
function plough(g, x, y, s) { const t = p => p.map(([a, b]) => [x + a * s, y + b * s]); for (const [c, w] of [[INK, 17], [GREY[5], 8]]) { line(g, t([[150, -74], [40, -30], [-30, -34]]), c, w, 'round'); line(g, t([[-30, -34], [-92, -92]]), c, w, 'round'); } const b = t([[-34, -40], [26, -34], [44, 14], [10, 10]]); stroke(g, [b], INK, 12); fill(g, [b], WH); fill(g, [t([[10, -34], [26, -34], [44, 14], [30, 12]])], GREY[5]); }
const POPS = [[272, 1180, 18], [288, 1330, 20]];
function s3(g, f) {
  const t = f - 240, scroll = t * 15, px = kf([[240, 200], [262, 640], [404, 760], [408, 780]], f), step = t * .42, tests = f >= 324, sx = px + 250;
  pixels(g, [...DUSK, GREEN, '#1c1c20', WH], q => { nightSky(q, f); hills(q, scroll * .06, 26, 70, GREY[3], 5); hills(q, scroll * .13, 6, 44, GREY[2], 30); field(q, scroll, px + 40, f, tests); const c = ellC(sx + 10, 966, 330, 30); fill(q, [c], GREY[0]); });
  stars(g, f, 60, 12, 380);
  if (f < 324) { blocks(g, 'READS THE', f, 252, 250, 900, 70, 190, {}); blocks(g, 'CODE', f, 266, 230, 1000, 212, 432, { big: 1 }); } else { blocks(g, 'RUNS THE', f, 326, 250, 860, 70, 190, {}); blocks(g, 'TESTS', f, 338, 230, 1040, 212, 432, { big: 0 }); }
  // bugs turn up in the soil and are flicked away
  for (const [a, x, u] of POPS) if (f >= a && f < a + 26) { const k = (f - a) / 26, X = x - (f - a) * 15 * .9 + k * 900 * (k > .4), Y = 940 - Math.sin(clamp(k * 1.1) * Math.PI * .8) * 640; bug(g, X + (k > .4 ? 200 : 0), Y, u * .8, f >> 1, { rot: k * 620, rim: WH }); }
  for (let i = 0; i < 5; i++) { const a = 330 + i * 12; if (f < a) continue; const x = 1500 + i * 15 * 12 - (f - 330) * 15 * 1.0 + 60, s = popAt(f, a); if (x > -80) { line(g, [[x, 930], [x, 830]], INK, 16); line(g, [[x, 930], [x, 830]], GREY[6], 8); tick(g, x, 806, s * 1.25); } }
  plough(g, px, 972, 1.32); oxBody(g, sx + 60, 976, 2.5, step, { lean: -2, head: { look: [.8, f < 300 ? .6 : 0], happy: tests && f % 48 > 36, blink: f === 286 || f === 352 } });
  for (let i = 0; i < 7; i++) { const r = rng(f * 3 + i), a = r() * 90, y = r(); g.fillStyle = [GREY[5], GREY[6], GREY[4]][i % 3]; g.fillRect(Math.round((px - 30 - a * 2.2) / 4) * 4, Math.round((950 - y * 90) / 4) * 4, 8 + r() * 14, 8 + r() * 10); }
}
// ---------- 4. it pulls. requests. ----------
function s4(g, f) {
  const t = f - 408, pull = kf([[408, -1650], [420, -1100], [432, -660], [444, -330], [456, -96], [462, 0], [466, 22], [470, 0]], f), stop = f >= 462, sc = pull + 1700, step = stop ? 0 : t * .5 + pull * .004;
  const sk = f === 462 ? 10 : f === 464 ? -6 : 0; g.save(); g.translate(0, sk);
  pixels(g, [...DUSK, '#1c1c20', '#d8d7d3'], q => { q.fillStyle = lin(q, 0, 0, 0, 640, [[0, GREY[2]], [.4, GREY[3]], [.75, GREY[4]], [1, GREY[6]]]); q.fillRect(0, 0, W, 640); q.fillStyle = radg(q, 1500, 640, 900, [[0, 'rgba(236,235,232,.85)'], [.4, 'rgba(201,200,195,.35)'], [1, 'rgba(142,142,148,0)']]); q.fillRect(0, 0, W, 640); hills(q, 80, 90, 120, GREY[4], 61, 650); hills(q, 40, 30, 60, GREY[3], 78, 650); fill(q, [rectC(0, 640, W, 440)], GREY[2]); for (let j = 0; j < 8; j++) { const y = k => 640 + 9 * (1.62 ** k - 1) * 1.5, X = (k, v) => 960 + k * (v - 600) * .7; for (let i = -22; i < 22; i++) if ((i + j) & 1) fill(q, [[[X(i, y(j)), y(j)], [X(i + 1, y(j)), y(j)], [X(i + 1, y(j + 1)), y(j + 1)], [X(i, y(j + 1)), y(j + 1)]]], GREY[3]); } fill(q, [rectC(0, 636, W, 8)], GREY[6]); fill(q, [ellC(560 + pull * .9, 994, 640, 30)], GREY[0]); fill(q, [ellC(1560 + pull, 1000, 300, 26)], GREY[0]); });
  stars(g, f, 26, 9, 260);
  // the cart with the words on it
  const X = pull, bump = stop ? 0 : ((f >> 1) & 1) * 5, y = 900 - bump, cart = [[X + 90, y], [X + 1160, y], [X + 1160, y + 40], [X + 90, y + 40]];
  blocks(g, 'PULL', 999, 0, X + 180, X + 900, 330 - bump, 598 - bump, { halo: 24, glow: GREY[1], big: 0 }); blocks(g, 'REQUEST', 999, 0, X + 110, X + 1130, 640 - bump, 886 - bump, { halo: 24, glow: GREY[1], hi: WH });
  extrude(g, [cart], [26, 18], INK, { steps: 8, lw: 10 }); stroke(g, [cart], INK, 12); fill(g, [cart], GREY[5]); for (const wx of [250, 640, 1010]) { const a = rad(pull * .62); stroke(g, [ellC(X + wx, 960, 48, 48)], INK, 16); fill(g, [ellC(X + wx, 960, 48, 48)], PAPER); fill(g, [ellC(X + wx, 960, 30, 30)], GREY[3]); for (let i = 0; i < 4; i++) { const b = a + i * Math.PI / 2; line(g, [[X + wx, 960], [X + wx + Math.cos(b) * 34, 960 + Math.sin(b) * 34]], PAPER, 8); } fill(g, [ellC(X + wx, 960, 10, 10)], PAPER); }
  const ox = 1540 + pull, sag = stop ? 34 : 4; for (const [c, w] of [[INK, 18], [PAPER, 8]]) { g.beginPath(); g.moveTo(X + 1160, 912); g.quadraticCurveTo(X + 1260, 900 + sag, ox + 6, 850); g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.stroke(); }
  oxBody(g, ox, 996, 2.7, step, { lean: stop ? 0 : -5, nod: stop ? 0 : 5, head: { look: stop ? [f > 478 ? -.5 : .5, 0] : [.8, .4], rot: stop ? 0 : 7, happy: f >= 484, blink: !stop && f > 440 && f < 446, sy: f === 462 ? .9 : 1 } });
  if (!stop) for (let i = 0; i < 6; i++) dust(g, X + 120 + i * 190, 1006, f, f - ((f >> 1) + i) % 5 * 2, -1); else dust(g, 1500, 1006, f, 462);
  if (f >= 472) { const s = popAt(f, 472), c = [rrectC(1690 - 150 * s, 250 - 58 * s, 300 * s, 116 * s, 58 * s)]; extrude(g, c, [-10, 16], INK, { steps: 8, lw: 12 }); stroke(g, c, INK, 12); fill(g, c, WH); g.save(); g.translate(1690, 252); g.scale(s, s); say(g, '#18 open', 0, 0, 56, INK, 750, 'center'); g.restore(); }
  g.restore();
}
// ---------- 5. you merge ----------
const SH5 = shadeOf('#050506');
function s5(g, f) {
  const hit = 528, d = f >= hit && f < hit + 6 ? [40, 34, 18][(f - hit) >> 1] : f >= hit ? 12 : 0, sh = f === hit ? 16 : f === hit + 2 ? -10 : f === hit + 4 ? 5 : 0, z = kf([[504, 1.35], [508, 1.04], [512, 1], [526, 1.04], [528, .97], [534, 1]], f), done = f >= hit;
  g.save(); g.translate(960, 600 + sh); g.scale(z, z); g.translate(-960, -600); burst(g, 960, 690, 20, done ? GREY[2] : GREY[1], done ? GREY[3] : '#202024', done ? GREY[4] : GREY[3], f * (done ? .7 : .2), { hole: .3 });
  if (f === hit) { g.fillStyle = PAPER; g.fillRect(-900, -900, 3800, 2900); }
  twoPass(g, g => {
    title(g, 'YOU', 440, 250, 600, f, 508, { shadow: SH5, arc: -20, v: [960, 720] }); if (done) title(g, 'MERGED', 1330, 250, 960, f, 538, { shadow: SH5, arc: -24, v: [960, 720], face: WH, every: 1, dots: '#a9e8c4' }); else title(g, 'MERGE', 1330, 250, 900, f, 514, { shadow: SH5, arc: -24, v: [960, 720] });
    withShadow(g, SH5, q => { // a very big button
      const top = 610 + d, rx = 400, ry = 150, base = [ellC(960, 890, 520, 170, 70)]; extrude(q, base, [0, 64], INK, { steps: 14, lw: 14 }); stroke(q, base, INK, 16); fill(q, base, GREY[5]); fill(q, [ellC(960, 880, 470, 146, 70)], GREY[3]);
      const cap = [ellC(960, top, rx, ry, 70)]; extrude(q, cap, [0, 250 - d], INK, { steps: 26, lw: 15 }); extrude(q, [ellC(960, top + 8, rx - 6, ry - 4, 70)], [0, 226 - d], done ? '#2b8f58' : GREY[6], { steps: 26 }); halftone(q, [[[560, top + 20], [1360, top + 20], [1360, 900], [560, 900]]], 'rgba(10,10,11,.28)', 15, (x, y) => Math.abs(x - 960) < Math.sqrt(Math.max(0, 1 - ((y - top - 236 + d) / (ry * 1.0)) ** 2)) * rx - 14 || y < top + 236 - d ? clamp((x - 960) / 460, 0, .78) * (Math.abs(x - 960) < rx - 14 ? 1 : 0) * (((x - 960) / rx) ** 2 + ((y - top) / ry) ** 2 > 1 ? 1 : 0) * (((x - 960) / rx) ** 2 + ((y - top - 234 + d) / ry) ** 2 < 1 || y < top + 234 - d ? 1 : 0) : 0);
      stroke(q, cap, INK, 14); fill(q, cap, done ? GREEN : WH); fill(q, [ellC(960, top - 4, rx * .84, ry * .8, 70)], done ? '#74e2a2' : PAPER); q.save(); q.translate(960, top); q.scale(1, .42); say(q, done ? 'Merged' : 'Merge', 0, 0, 190, INK, 850, 'center'); q.restore(); });
  });
  if (f >= hit && f < hit + 8) rays(g, 960, 660, 60, f, { r0: 430, r1: 640, l0: 90, l1: 460, w0: 5, w1: 18, cols: [WH, GREEN, PAPER], taper: true, sq: .8 });
  const p = kf([[512, 1900, -200], [518, 1330, 330], [524, 1190, 300], [526, 1130, 380], [528, 1010, 610], [532, 1010, 622], [536, 1030, 590], [540, 1330, 200], [546, 1900, -400]], f); if (f >= 512 && f < 546) hand(g, p[0], p[1] + (f >= hit && f < 536 ? d * .4 : 0), 27, 212, { cuff: GREY[7], flip: true, shadow: { solid: [30, 34, 'rgba(5,5,6,.45)'] } });
  if (f >= hit) { const r = rng(77), k = f - hit; for (let i = 0; i < 70; i++) { const a = r() * 2 * Math.PI, v = 14 + r() * 30, X = 960 + Math.cos(a) * v * k * .9 * (1 - k * .008), Y = 640 + Math.sin(a) * v * k * .6 - 9 * k + k * k * .62, s = 14 + r() * 26; g.save(); g.translate(X, Y); g.rotate(r() * 6 + k * .16 * (i & 1 ? 1 : -1)); g.fillStyle = INK; g.fillRect(-s / 2 - 4, -s / 3 - 4, s + 8, s * .66 + 8); g.fillStyle = [WH, GREEN, GREY[6], PAPER, GREY[5]][i % 5]; g.fillRect(-s / 2, -s / 3, s, s * .66); g.restore(); } }
  if (f >= 542) { const h = kf([[542, 500], [546, -30], [550, 14], [554, 0]], f); withShadow(g, SH5, q => oxHead(q, 330, 850 + h, 9.6, { happy: true, rot: Math.sin(f * .35) * 7, ear: (f >> 2) & 1 ? 2 : 0, line: 2 })); }
  g.restore();
}
// ---------- 6. it learns ----------
const puff = (x, y, w) => { const c = cloudC(x, y, w, w * .3); c.nz = true; return c; };
const NOTES = [['tests run with pnpm', 588, 300, 640], ['auth lives in src/login', 612, 1560, 690], ['errors say how to fix it', 636, 330, 860], ['small, clear commits', 652, 1580, 880]];
function noteCard(g, s, x, y, k, rot, word) { if (k <= 0) return; g.save(); g.translate(x, y); g.rotate(rad(rot)); g.scale(k, k); g.fillStyle = INK; g.fillRect(-206, -58, 424, 140); g.fillStyle = WH; g.fillRect(-212, -70, 424, 132); g.fillStyle = GREY[6]; g.fillRect(-212, 50, 424, 12); say(g, s, -186, -30, 34, INK, 700); for (let i = 0; i < 6; i++) { g.fillStyle = i < word ? INK : GREY[6]; g.fillRect(-184 + i * 28, 12, 20, 20); } mono(g, '+1', 172, 22, 32, '#1f7a48', 700, 'center'); g.restore(); }
function s6(g, f) {
  const up = at(f, 576, 660), sun = lerp(700, 330, up), grow = kf([[576, 5.6], [600, 5.6], [602, 6.9], [604, 6.2], [606, 6.6], [624, 6.6], [626, 8.1], [628, 7.3], [630, 7.7], [648, 7.7], [650, 9.4], [652, 8.6], [654, 9], [664, 9], [666, 10.9], [668, 10], [672, 10.4], [684, 10.4]], f);
  pixels(g, [...DUSK, WH, '#d8d7d3', '#aaaaae'], q => {
    q.fillStyle = lin(q, 0, 0, 0, 720, [[0, mix(GREY[1], GREY[5], up)], [.5, mix(GREY[3], GREY[6], up)], [1, mix(GREY[5], WH, up)]]); q.fillRect(0, 0, W, 760); q.fillStyle = radg(q, 960, sun, 900, [[0, 'rgba(252,252,253,.95)'], [.3, 'rgba(236,235,232,.6)'], [1, 'rgba(201,200,195,0)']]); q.fillRect(0, 0, W, 760);
    for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * Math.PI + f * .006; if (i & 1) { q.globalAlpha = .28 * up; fill(q, [[[960, sun], [960 + Math.cos(a) * 1600, sun + Math.sin(a) * 1600], [960 + Math.cos(a + .13) * 1600, sun + Math.sin(a + .13) * 1600]]], WH); q.globalAlpha = 1; } } fill(q, [ellC(960, sun, 250, 250)], WH);
    for (const [x, y, w] of [[90, 210, 330], [1430, 150, 380], [1240, 420, 220]]) fill(q, puff(x + f * .3 - 180, y, w), mix(GREY[4], WH, up)); hills(q, 30, 60, 110, mix(GREY[3], GREY[5], up), 15, 740); hills(q, 90, 10, 60, mix(GREY[2], GREY[4], up), 44, 740);
    fill(q, [rectC(0, 742, W, 340)], GREY[2]); fill(q, [ground([[-40, 800], [400, 742], [960, 716], [1500, 744], [1960, 806]])], GREY[2]); for (let i = -13; i <= 13; i++) fill(q, [[[960 + i * 26, 720], [960 + i * 26 + 12, 720], [960 + i * 170 + 74, H], [960 + i * 170, H]]], GREY[3]); fill(q, [ellC(960, 1000, 44 * grow, 30)], GREY[0]);
    const r = rng(3); for (let i = 0; i < 420; i++) { const x = r() * W, y = 770 + r() * 310; fill(q, [rectC(x, y, 5, 9 + r() * 12)], [GREY[4], GREY[5], GREY[1]][i % 3]); } });
  blocks(g, 'IT LEARNS', f, 582, 420, 1500, 64, 262, { big: 3 });
  for (const [s, a, x, y] of NOTES) { const k = popAt(f, a - 18), go = at(f, a, a + 14, LEAVE); if (f >= a - 18 && go < 1) noteCard(g, s, lerp(x, 960, go), lerp(y, 780, go) - Math.sin(go * Math.PI) * 160, k * (1 - go * .8), (x < 960 ? -5 : 5) + go * 30, 1 + NOTES.findIndex(n => n[1] === a)); }
  const gulp = [602, 626, 650, 666].find(a => f >= a && f < a + 6); oxHead(g, 960, 1010 - 21 * grow, grow, { look: kf([[576, -.4, -.2], [588, -.9, 0], [600, -.4, .3], [608, .9, 0], [624, .4, .3], [632, -.9, .2], [646, .9, .2], [664, 0, 0]], f), wide: !!gulp, sx: gulp === f ? 1.12 : 1, sy: gulp === f ? .9 : 1, happy: f >= 670, blink: f === 618, ear: gulp ? 3 : 0, line: 1.8 });
  if (gulp !== undefined) rays(g, 960, 1010 - 21 * grow, 22, gulp, { r0: 24 * grow, r1: 30 * grow, l0: 40, l1: 130, w0: 4, w1: 11, cols: [WH, INK], taper: true });
}
// ---------- 7. ox ----------
function s7(g, f) {
  const t = f - 684, base = 960, drop = (f0, y) => f < f0 ? -900 : y + kf([[f0, -760], [f0 + 4, -300], [f0 + 6, 0], [f0 + 8, 14], [f0 + 10, 0]], f), sh = [696, 708, 720].some(a => f === a) ? 14 : [698, 710, 722].some(a => f === a) ? -7 : 0; g.save(); g.translate(0, sh);
  burst(g, 960, 560, 24, GREY[7], '#dfded9', GREY[6], f * .3, { hole: .34, amt: .5 }); halftone(g, [rectC(-10, 900, 1940, 200)], GREY[5], 22, (x, y) => clamp((y - 900) / 200, 0, .8));
  const big = (ch, x, y, w, h, r) => { const cs = glyphC(GLYPHS.x8[ch].c, [x, y, w * Math.cos(rad(r)), -h * Math.sin(rad(r)), w * Math.sin(rad(r)), h * Math.cos(rad(r))]), V = [960, 1700]; withShadow(g, { solid: [44, 40, '#8e8e94'], hatch: [74, 66, '#8e8e94'], gap: 11, lw: 5 }, q => { extrude(q, cs, p => [(V[0] - p[0]) * .13, 74], INK, { steps: 30, lw: 24 }); stroke(q, cs, INK, 24); fill(q, cs, WH); const b = bbox(cs); halftone(q, cs, GREY[6], 17, (x, y) => clamp((y - lerp(b[1], b[3], .3)) / (b[3] - b[1]), 0, .72)); }); };
  if (f >= 690) big('O', 600, drop(690, 590), 640, 700, -5); if (f >= 702) big('X', 1330, drop(702, 590), 640, 680, 5);
  dust(g, 600, 990, f, 696, 0, [INK, GREY[4], GREY[5]]); dust(g, 1330, 990, f, 708, 0, [INK, GREY[4], GREY[5]]);
  if (f >= 712) { const y = drop(714, 560); withShadow(g, { solid: [26, 28, 'rgba(10,10,11,.4)'] }, q => oxHead(q, 606, Math.max(-300, y), 6.4, { look: kf([[720, 0, .3], [726, .6, .1], [736, .6, .1], [740, 0, 0]], f), sy: f === 720 ? .82 : f === 722 ? 1.08 : 1, sx: f === 720 ? 1.14 : 1, blink: f === 730, happy: f >= 740, line: 2 })); }
  g.restore();
}
function endCard(g, f) {
  g.fillStyle = GREY[0]; g.fillRect(0, 0, W, H); halftone(g, null, '#17171a', 24, (x, y) => clamp(Math.hypot((x - 960) / 1100, (y - 540) / 700) * .8 - .1, 0, .8));
  const s = popAt(f, 758), a = u => clamp((f - u) / 8), rise = u => (1 - ARRIVE((f - u) / 16)) * 30;
  g.save(); g.translate(960, 340); g.scale(s * 1.22, s * 1.22); g.save(); g.beginPath(); g.roundRect(-140, -140, 280, 280, 64); g.fillStyle = lin(g, 0, -140, 0, 140, [[0, '#2b2b30'], [1, '#0e0e10']]); g.fill(); g.clip(); g.strokeStyle = '#38383e'; g.lineWidth = 20; g.lineCap = 'round'; for (const d of ['M-151 -78c28 -6 39 17 45 39s17 34 34 11 6 -62 22 -84', 'M39 -151c6 34 28 50 62 45s39 11 50 28', 'M-151 67c28 -11 50 6 56 34s0 39 11 56', 'M151 39c-28 6 -45 28 -39 56s22 39 17 62']) g.stroke(P2(d)); g.fillStyle = lin(g, 0, -140, 0, 20, [[0, 'rgba(244,243,239,.95)'], [.6, 'rgba(185,184,179,.5)'], [1, 'rgba(143,142,138,0)']]); g.fillRect(-25, -140, 50, 160); oxHead(g, 0, 16, 2.85, { line: 0, blink: f === 784 || f === 786 || f === 832, happy: f >= 840, look: kf([[770, 0, 0], [774, .5, 0], [780, .5, 0], [784, 0, 0]], f) }); g.restore(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 4; g.beginPath(); g.roundRect(-138, -138, 276, 276, 62); g.stroke(); g.restore();
  g.globalAlpha = a(764); say(g, 'Text a bug, get a pull request.', 960, 610 + rise(764), 74, WH, 700, 'center'); g.globalAlpha = a(772); say(g, 'Open source. Runs on your laptop.', 960, 694 + rise(772), 38, GREY[5], 500, 'center');
  g.globalAlpha = a(780); const y = 826 + rise(780); g.fillStyle = PAPER; g.beginPath(); g.roundRect(660, y - 48, 600, 96, 48); g.fill(); say(g, 'ox-agent.vercel.app', 960, y + 2, 46, INK, 700, 'center'); g.globalAlpha = 1;
}

// ---------- order of the film, and how one scene becomes the next ----------
const still = fn => { const c = mk(W, H); const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); fn(g); return c; };
scene('found a bug', 0, 94, s1);
scene('text the ox', 96, 238, (g, f) => {
  s2(g, f); if (f < 104) { const a = still(q => s1(q, 94)), k = [.1, .42, .78, .96][(f - 96) >> 1]; g.drawImage(slideBlur(a, -260, 0, 8), 260, 0, W - 260, H, -W * k, 0, W - 260, H); }
  if (f < 230) return; const r = kf([[230, 90], [238, 1180]], f), new_ = still(q => s3(q, 240)); reveal(g, new_, ditherMask((x, y) => clamp((r - Math.hypot(x - 960, y - 560)) / 150 + .5))); });
scene('it reads the code', 240, 406, (g, f) => { s3(g, f); if (f >= 400) { const n = still(q => s4(q, f)); reveal(g, n, ditherMask((x) => clamp((kf([[400, 0], [406, 2300]], f) - x) / 340))); } });
scene('it pulls', 408, 502, s4);
scene('you merge', 504, 574, (g, f) => { s5(g, f); if (f >= 566) reveal(g, still(q => s6(q, 576)), ditherMask((x, y) => clamp((kf([[566, 0], [574, 1500]], f) - (H - y)) / 300))); });
scene('it learns', 576, 682, (g, f) => { s6(g, f); if (f >= 676) { const z = kf([[676, 1.1], [682, 3.4]], f); const c = still(q => s6(q, f)); g.save(); g.translate(960, 780); g.scale(z, z); g.translate(-960, -780); g.drawImage(c, 0, 0); g.restore(); } });
scene('ox', 684, 754, (g, f) => { s7(g, f); if (f >= 746) { const r = kf([[746, 1250], [754, 0]], f); reveal(g, still(q => endCard(q, 746)), ditherMask((x, y) => clamp((Math.hypot(x - 606, y - 560) - r) / 120 + .5))); } });
scene('end', 756, END, endCard);

const HOLD = 2, params = new URLSearchParams(location.search), cv = document.getElementById('c'), G = cv.getContext('2d');
function drawFrame(f) { f = Math.floor(f / HOLD) * HOLD; _pass = 0; _ld = 0; G.setTransform(1, 0, 0, 1, 0, 0); G.globalAlpha = 1; G.globalCompositeOperation = 'source-over'; G.filter = 'none'; G.fillStyle = '#000'; G.fillRect(0, 0, W, H); for (const s of SCENES) if (f >= s.from && f <= s.to) { G.save(); s.draw(G, f); G.restore(); } grain(G, f, { n: f >= 756 ? 20 : 70, amt: 9, col: 'rgba(252,252,253,.5)' }); }
async function main() {
  await loadArt();
  if (params.has('render')) { for (const f of params.get('frames').split(',').map(Number)) { try { drawFrame(f); } catch (e) { await fetch('/log', { method: 'POST', body: `f${f}: ${e.stack}` }); } const b = await new Promise(r => cv.toBlob(r, 'image/png')); await fetch('/frame/' + f, { method: 'POST', body: b }); } await fetch('/done', { method: 'POST' }); return; }
  const s = document.getElementById('s'), t = document.getElementById('t'), p = document.getElementById('p'), n = document.getElementById('n'); let on = false; s.max = END - 2; for (const k of SCENES) n.add(new Option(k.name, k.from));
  const show = () => { drawFrame(+s.value); t.textContent = (s.value / 24).toFixed(2) + ' s'; }; s.oninput = show; n.onchange = () => { s.value = n.value; show(); }; p.onclick = () => { on = !on; p.textContent = on ? 'Pause' : 'Play'; (function go() { if (!on) return; s.value = +s.value >= +s.max ? 0 : +s.value + 2; show(); setTimeout(go, 60); })(); }; show();
}
main();
