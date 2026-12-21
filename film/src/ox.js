// The cast and props of the ox film. Everything is drawn; nothing is a picture.
'use strict';
const APPS = [['i-telegram-plane', '#2aa3dc'], ['i-discord', '#5865f2'], ['b-slack', '#ffffff'], ['i-whatsapp', '#25d366'], ['i-github', '#24292f']];
const art = {}; // icon images, loaded before the first drawing
async function loadArt() {
  const face = new FontFace('Figtree', 'url(src/figtree.woff2)', { weight: '300 900' }); document.fonts.add(await face.load());
  await Promise.all(Object.entries(ICONS).map(async ([k, { box, svg }]) => { const im = new Image(); im.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="400" height="400" fill="#fff" color="#fff">${svg}</svg>`); await im.decode(); art[k] = im; }));
}

// ---------- timing: one value per drawing ----------
const POP = [.3, .82, 1.2, 1.1, 1.02, .97, .99, 1], popAt = (f, f0, keys = POP) => f < f0 ? 0 : keys[Math.min(keys.length - 1, (f - f0) >> 1)];
function bez(x1, y1, x2, y2) { const B = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3; return u => { u = clamp(u); let a = 0, b = 1; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (B(x1, x2, m) < u) a = m; else b = m; } return B(y1, y2, (a + b) / 2); }; }
const LEAVE = bez(.7, .02, .84, .6), GLIDE = bez(.3, .0, .2, 1), ARRIVE = bez(.16, 1, .3, 1);
const at = (f, a, b, ease = GLIDE) => ease((f - a) / (b - a));

// ---------- the ox's head, on the logo's own 100-unit grid ----------
const P2 = d => new Path2D(d), HEAD = {
  hornL: P2('M37 46c-9 1-15-5-14-14 3 6 8 9 15 8z'), hornR: P2('M63 46c9 1 15-5 14-14-3 6-8 9-15 8z'),
  face: P2('M37 45c7-5 19-5 26 0 4 8 3 19-1 27-3 7-21 7-24 0-4-8-5-19-1-27z')
};
// x,y centre; s px per unit (the head is about 40 wide). look -1..1 both ways
function oxHead(g, x, y, s, o = {}) {
  const [lx, ly] = o.look || [0, 0], line = o.line ?? 2.6, ear = o.ear || 0;
  g.save(); g.translate(x, y); g.rotate(rad(o.rot || 0)); g.scale(s * (o.sx || 1), s * (o.sy || 1)); g.translate(-50, -58);
  const earP = side => { const p = new Path2D(); p.ellipse(50 + side * 19.5, 54 - ear, 8, 3.9, rad(side * (18 - ear * 5)), 0, 7); return p; };
  const muz = new Path2D(); muz.ellipse(50 + lx * 2.4, 73 + ly * 1.4, 12.8, 7.9, 0, 0, 7);
  const L = earP(-1), R = earP(1), all = [L, R, HEAD.hornL, HEAD.hornR, HEAD.face, muz];
  if (line) { g.strokeStyle = o.ink || INK; g.lineWidth = line * 2; g.lineJoin = 'round'; all.forEach(p => g.stroke(p)); }
  g.fillStyle = '#c4c4c9'; g.fill(L); g.fill(R); g.fillStyle = '#8e8e94';
  for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(50 + sd * 20, 54.4 - ear, 4.6, 1.7, rad(sd * (18 - ear * 5)), 0, 7); g.fill(); }
  g.fillStyle = lin(g, 0, 32, 0, 46, [[0, '#ffffff'], [1, '#b4b4b9']]); g.fill(HEAD.hornL); g.fill(HEAD.hornR);
  g.fillStyle = radg(g, 47, 48, 34, [[0, '#ffffff'], [.5, '#ececee'], [1, '#a3a3a9']]); g.fill(HEAD.face);
  g.save(); g.clip(HEAD.face); g.fillStyle = 'rgba(10,10,11,.16)'; g.beginPath(); g.ellipse(64 + lx, 62, 8, 22, 0, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(50 + lx * 1.4, 43.4, 6.4, 2.4, 0, 0, 7); g.fill(); g.restore();
  g.fillStyle = radg(g, 50 + lx * 2.4, 70, 13, [[0, '#ffffff'], [1, '#cfcfd3']]); g.fill(muz);
  g.fillStyle = '#232327'; for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(50 + sd * 4.8 + lx * 3.2, 72.4 + ly * 1.6, 1.9, 2.5, 0, 0, 7); g.fill(); }
  if (o.smile !== 0) { g.strokeStyle = '#232327'; g.lineWidth = 1.1; g.lineCap = 'round'; g.beginPath(); g.arc(50 + lx * 3.2, 75.4 + ly * 1.6, 3.2, rad(25), rad(155)); g.stroke(); }
  for (const sd of [-1, 1]) { const ex = 50 + sd * 7 + lx * 3.4, ey = 57 + ly * 3;
    if (o.blink) { g.strokeStyle = '#141416'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(ex - 2.7, ey); g.lineTo(ex + 2.7, ey); g.stroke(); continue; }
    if (o.happy) { g.strokeStyle = '#141416'; g.lineWidth = 1.7; g.lineCap = 'round'; g.beginPath(); g.arc(ex, ey + 1.2, 2.7, rad(200), rad(340)); g.stroke(); continue; }
    g.fillStyle = '#141416'; g.beginPath(); g.ellipse(ex, ey, 2.8, o.wide ? 3.6 : 3, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + .9 + lx * .3, ey - 1, .95, 0, 7); g.fill(); }
  g.restore();
}
// the whole ox from the side, walking right. x is the shoulder, y the ground, s px per unit (about 130 long)
function oxBody(g, x, y, s, step, o = {}) {
  const bob = Math.abs(Math.sin(step)) * 2.6, lean = o.lean || 0; g.save(); g.translate(x, y); g.scale(s, s);
  const leg = (bx, ph, back) => { const a = Math.sin(step + ph), lift = Math.max(0, Math.cos(step + ph)) * 5, fx = bx + a * 9, p = new Path2D(); p.moveTo(bx - 6, -34); p.lineTo(bx + 6, -34); p.lineTo(fx + 4.8, -lift - 5); p.lineTo(fx - 4.8, -lift - 5); p.closePath(); const h = new Path2D(); h.roundRect(fx - 5.6, -lift - 6, 11.4, 6, 2); g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 4.4; g.stroke(p); g.stroke(h); g.fillStyle = back ? '#7d7d83' : '#d4d3cf'; g.fill(p); g.fillStyle = '#232327'; g.fill(h); };
  leg(-70, Math.PI, true); leg(4, 0, true);
  g.translate(0, -bob); g.rotate(rad(lean));
  const tail = Math.sin(step * .5) * 6; g.strokeStyle = INK; g.lineWidth = 6.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(-84, -62); g.quadraticCurveTo(-100, -58 + tail, -99, -36 + tail); g.stroke(); g.strokeStyle = '#c4c4c9'; g.lineWidth = 2.6; g.stroke(); g.fillStyle = INK; g.beginPath(); g.ellipse(-99, -32 + tail, 4.6, 7.5, 0, 0, 7); g.fill();
  const b = P2('M-86 -60C-88 -76 -74 -80 -52 -79C-34 -78 -24 -84 -6 -92C10 -99 24 -90 27 -72C30 -54 26 -38 14 -31C-6 -24 -52 -23 -72 -29C-84 -34 -85 -48 -86 -60Z');
  g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round'; g.stroke(b); g.fillStyle = lin(g, 0, -96, 0, -24, [[0, '#ffffff'], [.45, '#ecebe8'], [.8, '#b4b4b9'], [1, '#8e8e94']]); g.fill(b);
  g.save(); g.clip(b); g.fillStyle = '#3a3a40'; for (const [cx, cy, rx, ry, r] of [[-56, -66, 17, 12, 20], [-22, -44, 13, 10, -14], [-80, -40, 10, 12, 0]]) { g.beginPath(); g.ellipse(cx, cy, rx, ry, rad(r), 0, 7); g.fill(); } g.restore();
  leg(-58, 0, false); leg(14, Math.PI, false);
  if (o.yoke !== false) { g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.moveTo(3, -96); g.quadraticCurveTo(15, -64, 7, -30); g.stroke(); g.strokeStyle = '#5a5a60'; g.lineWidth = 4.4; g.stroke(); }
  g.restore();
  oxHead(g, x + s * 30, y - s * (72 + bob * 1.4) + (o.nod || 0) * s, s * 1.36, { look: [.8, .1], line: 1.9, ...o.head });
}

// ---------- bug: a small red beetle on a grid, legs in two poses ----------
const BUG = [
  ['...k.....k...', '....k...k....', '....kkkkk....', '.k.kwkkkwk.k.', '..kkkkkkkkk..', '...rrrkrrr...', 'kkrrrrkrrrrkk', '..rkkrkrkkr..', '..rkkrkrkkr..', 'kkrrrrkrrrrkk', '..rrkrkrkrr..', '.k.rrrkrrr.k.', 'k....rrr....k'],
  ['..k.......k..', '....k...k....', '....kkkkk....', 'k..kwkkkwk..k', '.kkkkkkkkkkk.', '...rrrkrrr...', '.krrrrkrrrrk.', 'k.rkkrkrkkr.k', '..rkkrkrkkr..', '.krrrrkrrrrk.', 'k.rrkrkrkrr.k', '...rrrkrrr...', '..k..rrr..k..']];
function bug(g, x, y, u, pose, o = {}) { const m = BUG[pose & 1], c = { k: o.ink || INK, r: o.col || RED, w: WH }; g.save(); g.translate(x, y); g.rotate(rad(o.rot || 0)); g.scale(u * (o.sx || 1), u * (o.sy || 1)); if (o.rim) { g.fillStyle = o.rim; m.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') g.fillRect(i - 7.1, j - 7.1, 2.2, 2.2); })); } m.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') { g.fillStyle = c[ch]; g.fillRect(i - 6.5, j - 6.5, 1.04, 1.04); } })); g.restore(); }

// ---------- print set pieces ----------
function burst(g, cx, cy, n, a, b, dot, turn, o = {}) {
  g.fillStyle = a; g.fillRect(-900, -900, 3800, 2900); const cs = []; for (let i = 0; i < n; i++) { const t = rad(turn) + i / n * 2 * Math.PI, w = Math.PI / n / 1.05; cs.push([[cx, cy], [cx + Math.cos(t - w / 2) * 2600, cy + Math.sin(t - w / 2) * 2600], [cx + Math.cos(t + w / 2) * 2600, cy + Math.sin(t + w / 2) * 2600]]); } cs.nz = true; fill(g, cs, b);
  halftone(g, null, dot, 26, (x, y) => clamp((Math.hypot((x - cx) / 1000, (y - cy) / 640) - (o.hole ?? .25)) * (o.amt ?? .62), 0, .74));
}
const shadeOf = (col, k = 1) => ({ solid: [34 * k, 38 * k, col], hatch: [52 * k, 56 * k, col], gap: 11, lw: 5 });
// solid letters. str pops in letter by letter from f0; the sides run toward (vx,vy)
function title(g, str, cx, cy, wide, f, f0, o = {}) { // wide: the width to fill
  const em = [...str].reduce((w, c) => w + (c === ' ' ? .3 : GLYPHS.x8[c].w * .98) + .035, -.035), size = wide / em;
  const V = o.v || [960, 760], G8 = GLYPHS.x8, gap = size * .035, wob = o.wob ?? 5, list = []; let w = -gap;
  for (const c of str) w += (c === ' ' ? size * .3 : G8[c].w * size * .98) + gap; let x = cx - w / 2, i = 0;
  for (const ch of str) { const adv = ch === ' ' ? size * .3 : G8[ch].w * size * .98; if (ch !== ' ') {
      const f1 = f0 + i * (o.every ?? 2), s = popAt(f, f1), cs = G8[ch].c, b = bbox(cs), bw = (b[2] - b[0]) * size, bh = (b[3] - b[1]) * size * (o.tall || 1.3), r = rad([-1, .7, -.5, .9, -.8, .5][i % 6] * wob + (f - f1 < 6 ? [34, 14, -5][Math.max(0, (f - f1) >> 1)] || 0 : 0)), k = [.45, .86, 1.03, 1][Math.min(3, Math.max(0, f - f1) >> 1)], up = [0, -.05, .03, -.03, .04, -.02][i % 6] * size + (o.arc || 0) * ((x + adv / 2 - cx) / (w / 2)) ** 2;
      if (s) { const X = lerp(V[0], x + adv / 2, k), Y = lerp(V[1], cy + up, k), c = Math.cos(r), n = Math.sin(r); list.push(glyphC(cs, [X, Y, bw * s * c, -bh * s * n, bw * s * n, bh * s * c])); } } x += adv + gap; i++; }
  if (!list.length) return; const d = o.depth ?? .13, vec = p => { const u = V[0] - p[0], v = V[1] - p[1], l = Math.hypot(u, v) || 1, m = Math.min(l * d, size * .42); return [u / l * m, v / l * m]; };
  withShadow(g, o.shadow, q => {
    for (const c of list) extrude(q, c, vec, o.side || INK, { steps: 18, lw: size * .075 });
    for (const c of list) { stroke(q, c, INK, size * .075); fill(q, c, o.face || WH); if (o.dots !== null) { const b = bbox(c); halftone(q, c, o.dots || GREY[6], 13, (x, y) => clamp((y - lerp(b[1], b[3], .45)) / (b[3] - b[1]) * 1.25, 0, .8)); } }
  });
}
const box3 = (g, pts, vec, face, side = INK, lw = 11) => { extrude(g, [pts], vec, side, { steps: 18, lw }); stroke(g, [pts], INK, lw); fill(g, [pts], face); };
// a desk computer. s is the size, pic() paints the screen in a 440 x 300 box
function computer(g, x, y, s, rot, pic, o = {}) {
  const M = place(0, 0, x, y, s, s, rot), t = p => tp(M, p), v = [92 * s, -34 * s], sh = o.shadow;
  withShadow(g, sh, q => {
    box3(q, t([[-300, 168], [262, 168], [250, 250], [-312, 250]]), v, WH, INK, 12 * s); // base
    fill(q, [t([[-300, 168], [262, 168], [262 + 92, 134], [-300 + 92, 134]])], GREY[6]); stroke(q, [t([[-300, 168], [262, 168], [262 + 92, 134], [-300 + 92, 134]])], INK, 8 * s);
    line(q, t([[-268, 210], [-60, 210]]), INK, 9 * s); fill(q, [t(rectC(150, 200, 70, 20))], GREY[5]); fill(q, [t(ellC(120, 210, 9, 9, 20))], o.lamp || GREEN);
    const body = t([[-262, -236], [232, -222], [222, 160], [-256, 160]]); box3(q, body, v, WH, INK, 13 * s); // case
    fill(q, [t([[-262, -236], [232, -222], [324, -256], [-170, -270]])], GREY[6]); stroke(q, [t([[-262, -236], [232, -222], [324, -256], [-170, -270]])], INK, 9 * s);
    for (let i = 0; i < 5; i++) line(q, t([[262, -150 + i * 34], [306, -166 + i * 34]]), GREY[4], 8 * s);
    const sc = t(rrectC(-222, -192, 412, 296, 44)); fill(q, [sc], INK);
    q.save(); trace(q, [t(rrectC(-208, -178, 384, 268, 36))]); q.clip(); q.transform(M[0], M[3], M[1], M[4], M[2], M[5]); q.translate(-224, -190); pic(q); q.restore();
    fill(q, [t([[-196, -166], [-90, -166], [-150, -60], [-196, -40]])], 'rgba(255,255,255,.07)'); fill(q, [t(rectC(120, 124, 62, 16))], GREY[5]);
    // keyboard
    const kb = [[-372, 300], [262, 300], [312, 392], [-420, 392]]; box3(q, t(kb), [0, 26 * s], WH, INK, 12 * s); const K = quadM(t(kb)); for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) { if (r === 3 && c > 3 && c < 10) continue; fill(q, [[[.03 + c * .068, .1 + r * .21], [.088 + c * .068, .1 + r * .21], [.088 + c * .068, .25 + r * .21], [.03 + c * .068, .25 + r * .21]].map(p => ap(K, p))], (r * 14 + c) % 17 === 5 ? RED : INK); } fill(q, [[[.3, .73], [.7, .73], [.7, .88], [.3, .88]].map(p => ap(K, p))], INK);
  });
}
// rounded app tile with its real mark
function appTile(g, k, x, y, s, rot) { if (!s) return; const [name, bg] = APPS[k], a = 66 * s, M = place(0, 0, x, y, 1, 1, rot), c = [tp(M, rrectC(-a, -a, 2 * a, 2 * a, a * .5))]; withShadow(g, { solid: [20, 24, 'rgba(10,10,11,.55)'], gap: 11 }, q => { extrude(q, c, [x < 960 ? 12 * s : -12 * s, 16 * s], INK, { steps: 8, lw: 9 * s }); stroke(q, c, WH, 15 * s); fill(q, c, bg); q.save(); q.translate(x, y); q.rotate(rad(rot)); const z = a * (k === 2 ? 1.1 : 1.16); q.drawImage(art[name], -z / 2, -z / 2, z, z); q.restore(); }); }
const say = (g, s, x, y, px, col, wt = 600, al = 'left') => { g.font = `${wt} ${px}px Figtree`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
const mono = (g, s, x, y, px, col, wt = 600, al = 'left') => { g.font = `${wt} ${px}px Menlo, monospace`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };

// ---------- pixel set pieces ----------
// title in heavy blocks for the pixel world: a glow made of cells, soft sides, white faces
function blocks(g, str, f, f0, x0, x1, y0, y1, o = {}) {
  const wd = [...str].map(c => c === ' ' ? .42 : c === 'I' ? .5 : 'MW'.includes(c) ? 1.28 : 1), sum = wd.reduce((a, b) => a + b), L = []; let x = x0, n = 0;
  [...str].forEach((ch, i) => { const w = (x1 - x0) * wd[i] / sum; if (ch !== ' ') { const h = y1 - y0, big = o.big === i ? .16 : 0, up = [0, .05, -.03, .04, -.01, .06, -.03][i % 7] * h, sk = h * .045, f1 = f0 + n * (o.every ?? 2), s = popAt(f, f1, [1.42, .88, 1.08, 1]), q = [[x + sk + 4, y0 - big * h + up], [x + w + sk - 4, y0 - big * h - up * .5], [x + w - sk - 4, y1 + big * h + up * .4], [x - sk + 4, y1 + big * h]]; if (s) L.push(BLK[ch].map(c => { const M = quadM(q), cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2; return roundC(tp(M, c).map(([u, v]) => [cx + (u - cx) * s, cy + (v - cy) * s]), 5); })); n++; } x += w; });
  if (!L.length) return; const d = (y1 - y0) * .13 + 4, lay = mk(W, H), q = lay.getContext('2d'); q.filter = 'blur(15px)'; for (const c of L) stroke(q, c, '#fff', o.halo ?? 42); q.filter = 'none'; cells(g, lay, o.glow || GREY[3]);
  g.imageSmoothingEnabled = false; g.drawImage(pixels(null, null, q => { for (const c of L) extrude(q, c, [-d * .5, d], o.side || GREY[4], { steps: 8, lw: 7 }); for (const c of L) stroke(q, c, INK, 9); }), 0, 0, W, H);
  const face = pixels(null, [o.hi || WH, o.lo || GREY[6], GREY[5]], q => { q.fillStyle = lin(q, 0, y0, 0, y1 * 1.02, [[0, o.hi || WH], [.5, o.hi || WH], [1, o.lo || GREY[6]]]); q.fillRect(x0 - 80, y0 - 80, x1 - x0 + 160, y1 - y0 + 160); });
  for (const c of L) { g.save(); trace(g, c); g.clip('evenodd'); g.drawImage(face, 0, 0, W, H); g.restore(); } g.imageSmoothingEnabled = true;
}
function cells(g, lay, col) { const c = mk(W / 4, H / 4), q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(lay, 0, 0, W / 4, H / 4); const d = q.getImageData(0, 0, c.width, c.height), [r, v, b] = hex(col); for (let i = 0; i < d.data.length; i += 4) { const x = (i / 4) % c.width, y = i / 4 / c.width | 0; d.data[i + 3] = d.data[i + 3] / 255 > BAYER[y & 3][x & 3] ? 255 : 0; d.data[i] = r; d.data[i + 1] = v; d.data[i + 2] = b; } q.putImageData(d, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, W, H); g.imageSmoothingEnabled = true; }
const bits = (g, x, y, r, u, col) => { for (let j = -Math.ceil(r); j <= r; j++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - j * j))); g.fillStyle = col; g.fillRect(x - w * u, y + j * u, (2 * w + 1) * u, u); } };
// a tick on a small sign
function tick(g, x, y, s, col = GREEN) { if (!s) return; const c = [ellC(x, y, 34 * s, 34 * s, 40)]; stroke(g, c, INK, 12 * s); fill(g, c, col); line(g, [[x - 15 * s, y + 1 * s], [x - 4 * s, y + 13 * s], [x + 17 * s, y - 12 * s]], INK, 9 * s, 'round'); }
const stars = (g, f, n, seed, y1 = 520) => { const r = rng(seed); for (let i = 0; i < n; i++) { const x = (r() * 480 | 0) * 4, y = (r() * y1 / 4 | 0) * 4, b = r(); if (((f >> 1) + i) % 11) { g.fillStyle = b > .8 ? PAPER : b > .4 ? GREY[5] : GREY[4]; g.fillRect(x, y, b > .93 ? 8 : 4, 4); } } };
function dust(g, x, y, f, f0, dir = 0, cols = [WH, GREY[6], GREY[5]]) { const k = (f - f0) / 2; if (k < 0 || k > 5) return; for (const s of dir ? [dir] : [-1, 1]) for (let i = 0; i < 6; i++) { const n = Math.max(4, 28 - k * 4 - i * 3); g.fillStyle = cols[i % 3]; g.fillRect(Math.round((x + s * (60 + i * 26 + k * 32)) / 4) * 4, Math.round((y - i * (10 + k * 7) + k * k * 3) / 4) * 4, n, n); } }
