// Drawing tools from retro-motion-film by keemfinity (MIT, see ../LICENSE-retro-motion-film.txt),
// without that film's characters and props.
// Drawing kit: geometry, print look, pixel look, LED look, shared props.
// Every function takes the canvas context first. Coordinates are frame pixels at 1920 x 1080.
'use strict';
const W = 1920, H = 1080, PX = 4;           // PX = art pixel size in the pixel scenes (measured: 4)
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ilerp = (a, b, v) => clamp((v - a) / (b - a));
const rad = d => d * Math.PI / 180;
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => { a = hex(a); b = hex(b); return '#' + a.map((v, i) => Math.round(lerp(v, b[i], t)).toString(16).padStart(2, '0')).join(''); };

// ---------- keyframes ----------
// keys: [[frame, v] ...] or [[frame, v1, v2, ...] ...]; linear between drawings, held outside the range
function kf(keys, f) {
  if (f <= keys[0][0]) return keys[0].length > 2 ? keys[0].slice(1) : keys[0][1];
  for (let i = 1; i < keys.length; i++) if (f <= keys[i][0]) {
    const a = keys[i - 1], b = keys[i], t = (f - a[0]) / (b[0] - a[0]);
    const o = a.slice(1).map((v, k) => lerp(v, b[k + 1], t)); return o.length > 1 ? o : o[0];
  }
  const l = keys[keys.length - 1]; return l.length > 2 ? l.slice(1) : l[1];
}

// ---------- transforms (3x3, row major) ----------
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6]); return o; };
const ap = (M, p) => { const w = M[6] * p[0] + M[7] * p[1] + M[8]; return [(M[0] * p[0] + M[1] * p[1] + M[2]) / w, (M[3] * p[0] + M[4] * p[1] + M[5]) / w]; };
// place something drawn around (ox,oy): move to (x,y), scale, rotate degrees
const place = (ox, oy, x, y, sx = 1, sy = sx, r = 0) => { const c = Math.cos(rad(r)), s = Math.sin(rad(r)); const a = c * sx, b = -s * sy, d = s * sx, e = c * sy; return [a, b, x - a * ox - b * oy, d, e, y - d * ox - e * oy, 0, 0, 1]; };
const scaleOf = M => M.s || Math.sqrt(Math.abs(M[0] * M[4] - M[1] * M[3]));
const tp = (M, pts) => pts.map(p => ap(M, p));
// map the unit square to a quad tl,tr,br,bl
function quadM(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const d = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / d, h = (dx1 * dy3 - dx3 * dy1) / d;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

// ---------- shapes: arrays of contours, each contour an array of points ----------
const rectC = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const ellC = (x, y, rx, ry = rx, n = 48, r = 0) => { const o = [], c = Math.cos(rad(r)), s = Math.sin(rad(r)); for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, u = Math.cos(a) * rx, v = Math.sin(a) * ry; o.push([x + u * c - v * s, y + u * s + v * c]); } return o; };
function rrectC(x, y, w, h, r, n = 6) { r = Math.min(r, w / 2, h / 2); const o = []; [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].forEach(([cx, cy, a]) => { for (let i = 0; i <= n; i++) { const t = rad(a + 90 * i / n); o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } }); return o; }
// round the corners of a polygon
function roundC(p, r) { const o = [], n = p.length; for (let i = 0; i < n; i++) { const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n]; const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), d = Math.min(r, la * .45, lc * .45); const s = [b[0] + (a[0] - b[0]) * d / la, b[1] + (a[1] - b[1]) * d / la], e = [b[0] + (c[0] - b[0]) * d / lc, b[1] + (c[1] - b[1]) * d / lc]; for (let k = 0; k <= 4; k++) { const t = k / 4; o.push([(1 - t) * (1 - t) * s[0] + 2 * t * (1 - t) * b[0] + t * t * e[0], (1 - t) * (1 - t) * s[1] + 2 * t * (1 - t) * b[1] + t * t * e[1]]); } } return o; }
function trace(g, cs, close = true) { g.beginPath(); for (const c of cs) { c.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); } }
function fill(g, cs, col) { trace(g, cs); g.fillStyle = col; g.fill(cs.nz ? 'nonzero' : 'evenodd'); }
function stroke(g, cs, col, lw, close = true, join = 'round') { trace(g, cs, close); g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = join; g.lineCap = 'butt'; g.stroke(); }
const line = (g, pts, col, lw, cap = 'butt') => { trace(g, [pts], false); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = cap; g.lineJoin = 'round'; g.stroke(); };
const bbox = cs => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const k of cs) for (const [x, y] of k) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
const lin = (g, x0, y0, x1, y1, st) => { const G = g.createLinearGradient(x0, y0, x1, y1); st.forEach(([t, c]) => G.addColorStop(t, c)); return G; };
const radg = (g, x, y, r, st, r0 = 0) => { const G = g.createRadialGradient(x, y, r0, x, y, r); st.forEach(([t, c]) => G.addColorStop(t, c)); return G; };

// ---------- text as outlines ----------
// returns contours with the text box starting at (0,0) baseline, 1 em = size
function textC(str, font, size, track = 0) { let x = 0; const o = []; o.nz = true; for (const ch of str) { const gl = GLYPHS[font][ch]; if (!gl) continue; for (const c of gl.c) o.push(c.map(p => [(p[0] + x) * size, p[1] * size])); x += gl.w + track; } o.width = (x - track) * size; return o; }
// one glyph mapped so its ink box centre sits at tr[0..1] and box axes are tr[2..5] (the tracked values)
function glyphC(cs, tr) { const [a, b, c, d] = bbox(cs), cx = (a + c) / 2, cy = (b + d) / 2, w = c - a, h = d - b, o = cs.map(k => k.map(([x, y]) => { const u = (x - cx) / w, v = (y - cy) / h; return [tr[0] + tr[2] * u + tr[3] * v, tr[1] + tr[4] * u + tr[5] * v]; })); o.nz = cs.nz; return o; }
for (const f in GLYPHS) for (const k in GLYPHS[f]) GLYPHS[f][k].c.nz = true;

// ---------- extrusion: sweep a shape toward a vanishing point ----------
function extrude(g, cs, vec, col, o = {}) { // vec: [dx,dy] or a function(point)->[dx,dy]
  const n = o.steps || 22, v = typeof vec === 'function' ? vec : () => vec;
  g.fillStyle = col; g.strokeStyle = o.edge || col; g.lineJoin = 'round';
  if (o.edge) { g.lineWidth = o.edgeW || 6; for (let i = n; i >= 0; i--) { const t = i / n; trace(g, cs.map(c => c.map(p => { const d = v(p); return [p[0] + d[0] * t, p[1] + d[1] * t]; }))); g.stroke(); } }
  for (let i = n; i >= 0; i--) { const t = i / n; trace(g, cs.map(c => c.map(p => { const d = v(p); return [p[0] + d[0] * t, p[1] + d[1] * t]; }))); g.fill(cs.nz ? 'nonzero' : 'evenodd'); if (o.lw) { g.strokeStyle = o.edge || col; g.lineWidth = o.lw; if (!o.edge) g.stroke(); } }
}

// ---------- print look ----------
const _pat = {};
function hatchPat(g, col, gap = 13, lw = 6) { const k = 'h' + col + gap + lw; if (!_pat[k]) { const s = Math.round(gap * Math.SQRT2), c = mk(s, s), q = c.getContext('2d'); q.strokeStyle = col; q.lineWidth = lw; q.beginPath(); for (const o of [-s, 0, s]) { q.moveTo(o - 2, s + 2); q.lineTo(o + s + 2, -2); } q.stroke(); _pat[k] = c; } return g.createPattern(_pat[k], 'repeat'); }
// draw paint(ctx) on its own layer, put its shadows underneath, then the layer itself
const _lay = [mk(W, H), mk(W, H), mk(W, H)]; let _ld = 0, _pass = 0; // _pass 1: shadows only, 2: objects only
function twoPass(g, fn) { if (_pass) return fn(g); _pass = 1; fn(g); _pass = 2; fn(g); _pass = 0; }
function withShadow(g, sh, paint) { // sh: {solid:[dx,dy,col], hatch:[dx,dy,col]}
  const L = _lay[_ld++] || (_lay.push(mk(W, H)), _lay[_lay.length - 1]), q = L.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, W, H); paint(q);
  if (sh && _pass !== 2) {
    const T = mk(W, H), t = T.getContext('2d');
    const tint = (f) => { t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H); t.drawImage(L, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = f; t.fillRect(0, 0, W, H); t.globalCompositeOperation = 'source-over'; };
    if (sh.hatch) { const s = mk(W, H), u = s.getContext('2d'); u.drawImage(L, sh.hatch[0], sh.hatch[1]); u.globalCompositeOperation = 'source-in'; u.fillStyle = hatchPat(u, sh.hatch[2], sh.gap, sh.lw); u.fillRect(0, 0, W, H); g.drawImage(s, 0, 0); }
    if (sh.solid) { tint(sh.solid[2]); g.globalAlpha = sh.alpha || 1; g.drawImage(T, sh.solid[0], sh.solid[1]); g.globalAlpha = 1; }
  }
  if (_pass !== 1) g.drawImage(L, 0, 0); _ld--;
}
// halftone dots clipped to a shape; size(x,y) returns 0..1 of half the pitch
function halftone(g, clip, col, pitch, size, o = {}) {
  g.save(); if (clip) { trace(g, clip); g.clip(clip.nz ? 'nonzero' : 'evenodd'); } const b = clip ? bbox(clip) : [0, 0, W, H]; g.fillStyle = col; g.beginPath();
  const a = pitch / 2, A = o.row || a, ox = o.ox || 0, oy = o.oy || 0;
  for (let j = Math.floor((Math.max(0, b[1]) - oy) / A) - 1; j * A + oy < Math.min(H, b[3]) + a; j++) for (let i = Math.floor((Math.max(0, b[0]) - ox) / pitch) - 1; i * pitch + ox < Math.min(W, b[2]) + pitch; i++) { const x = i * pitch + (j & 1 ? a : 0) + ox, y = j * A + oy, r = size(x, y) * a; if (r > .5) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } }
  g.fill(); g.restore();
}
let _grain = null;
function grain(g, f, o = {}) { // paper tooth plus white flecks, reseeded every second drawing
  if (!_grain) { _grain = mk(512, 512); const q = _grain.getContext('2d'), d = q.createImageData(512, 512), r = rng(7); for (let i = 0; i < d.data.length; i += 4) { const v = r() * r() > .55 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = r() > .5 ? 255 : 0; d.data[i + 3] = r() * (o.amt || 11); } q.putImageData(d, 0, 0); }
  const r = rng(91 + (f >> 2)), ox = r() * 512 | 0, oy = r() * 512 | 0; for (let y = -oy; y < H; y += 512) for (let x = -ox; x < W; x += 512) g.drawImage(_grain, x, y);
  g.fillStyle = o.col || 'rgba(245,235,255,.8)'; const n = o.n ?? 170; for (let i = 0; i < n; i++) { const x = r() * W, y = r() * H, s = 1 + r() * r() * 5; g.fillRect(x, y, s, s * (.5 + r() * .8)); }
}
// rough ink edge: shift rows and columns by a pixel of noise
// ---------- pixel look ----------
const BAYER = (() => { let m = [[0]]; for (let k = 0; k < 2; k++) { const n = m.length, o = []; for (let y = 0; y < 2 * n; y++) { o.push([]); for (let x = 0; x < 2 * n; x++) o[y].push(4 * m[y % n][x % n] + [[0, 2], [3, 1]][y < n ? 0 : 1][x < n ? 0 : 1]); } m = o; } const n = m.length; return m.map(r => r.map(v => (v + .5) / (n * n))); })();
const _lut = {};
// ordered dither to a palette: each colour becomes a mix of its two best palette neighbours
function dither(c, pal, x0 = 0, y0 = 0, w = c.width, h = c.height) {
  const g = c.getContext('2d', { willReadFrequently: true }), d = g.getImageData(x0, y0, w, h), a = d.data, key = pal.join(), L = _lut[key] || (_lut[key] = new Map()), P = pal.map(hex);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    if (a[i + 3] < 100) { a[i + 3] = 0; continue; } a[i + 3] = 255;
    const k = (a[i] >> 3) << 10 | (a[i + 1] >> 3) << 5 | a[i + 2] >> 3; let e = L.get(k);
    if (!e) {
      const q = [(a[i] >> 3) * 8 + 4, (a[i + 1] >> 3) * 8 + 4, (a[i + 2] >> 3) * 8 + 4]; let best = 1e9;
      for (let m = 0; m < P.length; m++) for (let n = m; n < P.length; n++) { const A = P[m], B = P[n]; let t = 0; const v = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2]; if (vv) t = clamp(((q[0] - A[0]) * v[0] + (q[1] - A[1]) * v[1] + (q[2] - A[2]) * v[2]) / vv); const er = (A[0] + v[0] * t - q[0]) ** 2 + (A[1] + v[1] * t - q[1]) ** 2 + (A[2] + v[2] * t - q[2]) ** 2 + vv * .035 * Math.min(1, 4 * t * (1 - t) + (t ? .1 : 0)); if (er < best) { best = er; e = [A, B, t]; } }
      L.set(k, e);
    }
    const p = e[2] > BAYER[(y + y0) & 3][(x + x0) & 3] ? e[1] : e[0]; a[i] = p[0]; a[i + 1] = p[1]; a[i + 2] = p[2];
  }
  g.putImageData(d, x0, y0); return c;
}
// paint a layer at art-pixel size, dither it, scale it up with hard edges. paint() still uses frame pixels
function pixels(g, pal, paint, o = {}) { const p = o.px || PX, c = mk(Math.ceil(W / p), Math.ceil(H / p)), q = c.getContext('2d', { willReadFrequently: true }); q.setTransform(1 / p, 0, 0, 1 / p, 0, 0); paint(q); q.setTransform(1, 0, 0, 1, 0, 0); if (pal) dither(c, pal); if (g) { g.imageSmoothingEnabled = false; g.drawImage(c, o.dx || 0, o.dy || 0, c.width * p, c.height * p); g.imageSmoothingEnabled = true; } return c; }
// ---------- LED look: 8 px cells, the symbol grows with brightness: dot, plus, cross, ring, full ----------
function led(g, paint, o = {}) {
  const p = 8, w = W / p, h = H / p, c = mk(w, h), q = c.getContext('2d', { willReadFrequently: true }); q.setTransform(1 / p, 0, 0, 1 / p, 0, 0); paint(q); const a = q.getImageData(0, 0, w, h).data;
  g.save(); if (o.clip) { trace(g, o.clip); g.clip(); } if (o.bg !== null) { g.fillStyle = o.bg || '#03040b'; g.fillRect(0, 0, W, H); }
  if (o.glow) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = o.glow; g.filter = 'blur(14px)'; g.drawImage(c, 0, 0, W, H); g.filter = 'none'; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    if (a[i + 3] < 90) continue; const r = a[i], G = a[i + 1], b = a[i + 2], l = Math.max(r, G, b) / 255; if (l < .06) continue; const X = x * p, Y = y * p, k = Math.max(1, Math.min(1.9, .55 / l + .45)), C = `rgb(${Math.min(255, r * k)},${Math.min(255, G * k)},${Math.min(255, b * k)})`;
    if (o.bg !== null || o.solid) { g.fillStyle = `rgb(${r * .16 + 3},${G * .16 + 4},${b * .16 + 10})`; g.fillRect(X, Y, p, p); } g.fillStyle = C;
    if (l < .16) g.fillRect(X + 3, Y + 3, 2, 2); else if (l < .34) { g.fillRect(X + 3, Y + 1, 2, 6); g.fillRect(X + 1, Y + 3, 6, 2); } else if (l < .5) { for (let s = 1; s < 7; s++) { g.fillRect(X + s, Y + s, 1.6, 1.6); g.fillRect(X + 7 - s - .6, Y + s, 1.6, 1.6); } } else if (l < .82) { g.fillRect(X + 1, Y + 1, 6, 6); g.fillStyle = `rgb(${r * .3},${G * .3},${b * .35})`; g.fillRect(X + 3, Y + 3, 2, 2); } else g.fillRect(X + .6, Y + .6, 6.8, 6.8);
  }
  g.restore();
}
// radial (zoom) or straight blur by stacking copies
function smear(c, n, fn) { const o = mk(c.width, c.height), q = o.getContext('2d'); for (let i = 0; i < n; i++) { q.globalAlpha = 1 / (i + 1); q.save(); fn(q, i / (n - 1 || 1) - .5); q.drawImage(c, 0, 0); q.restore(); } return o; }
const zoomBlur = (c, cx, cy, amt, n = 10) => smear(c, n, (q, t) => { const s = 1 + amt * t; q.translate(cx * (1 - s), cy * (1 - s)); q.scale(s, s); });
const slideBlur = (c, dx, dy, n = 14) => smear(c, n, (q, t) => q.translate(dx * t, dy * t));
// dithered edge between two pictures. v(x,y) 0..1 is the share of the new picture
function ditherMask(v, cell = 8) { const c = mk(W / cell, H / cell), q = c.getContext('2d'), d = q.createImageData(c.width, c.height); for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) d.data[i] = v((x + .5) * cell, (y + .5) * cell) > BAYER[y & 3][x & 3] ? 255 : 0; q.putImageData(d, 0, 0); return c; }
function reveal(g, pic, mask) { const t = mk(W, H), q = t.getContext('2d'); q.imageSmoothingEnabled = false; q.drawImage(mask, 0, 0, W, H); q.globalCompositeOperation = 'source-in'; q.drawImage(pic, 0, 0); g.drawImage(t, 0, 0); }

const _cache = {}; const cached = (k, fn) => _cache[k] || (_cache[k] = fn());

// ---------- shared props ----------
// pixel-stepped pointing hand on a grid (columns 1.025 u, rows 1.163 u); origin is the top left of the fingertip
const HAND = [[0, 0], [2, 0], [2, 9], [3, 9], [3, 5], [5, 5], [5, 9], [6, 9], [6, 6], [8, 6], [8, 10], [9, 10], [9, 7], [10, 7], [10, 8], [11, 8], [11, 15], [10, 15], [10, 17], [9, 17], [9, 19], [1, 19], [1, 18], [0, 18], [0, 16], [-1, 16], [-1, 14], [-2, 14], [-2, 12], [-3, 12], [-3, 11], [-4, 11], [-4, 9], [-2, 9], [-2, 10], [-1, 10], [-1, 12], [0, 12]].map(([a, b]) => [a * 1.025, b * 1.163]);
function hand(g, x, y, u, rot, o = {}) { // u = one grid step in px. flip mirrors it. depth is given in hand units
  const M = place(0, 0, x, y, u * (o.flip ? -1 : 1), u, rot), P = tp(M, HAND), cuff = tp(M, rectC(.93, 23.2, 8.1, 2.3)), K = INK, body = [P, tp(M, rectC(.95, 21.5, 8.1, 4))], dv = o.depth || [2.1, 1.95], v = ap([M[0], M[1], 0, M[3], M[4], 0, 0, 0, 1], dv), n = 16;
  withShadow(g, o.shadow, q => {
    q.lineJoin = 'miter'; q.strokeStyle = q.fillStyle = K; q.lineWidth = u * 2.1;
    for (let i = n; i >= 0; i--) { const t = i / n; for (const c of body) { trace(q, [c.map(p => [p[0] + v[0] * t, p[1] + v[1] * t])]); q.stroke(); q.fill(); } }
    fill(q, [P], WH); fill(q, [cuff], o.cuff || GREY[5]);
  });
}
function rays(g, cx, cy, n, seed, o) { const r = rng(seed); for (let i = 0; i < n; i++) { const a = r() * 2 * Math.PI, d0 = lerp(o.r0, o.r1, r()), L = lerp(o.l0, o.l1, r()), w = lerp(o.w0, o.w1, r()), c = o.cols[r() * o.cols.length | 0], x = Math.cos(a), y = Math.sin(a), ax = cx + x * d0, ay = cy + y * d0 * (o.sq || 1), bx = cx + x * (d0 + L), by = cy + y * (d0 + L) * (o.sq || 1); if (o.taper) fill(g, [[[ax, ay], [bx - y * w, by + x * w], [bx + y * w, by - x * w]]], c); else line(g, [[ax, ay], [bx, by]], c, w); } }
// stippled gradient: each cell picks one of the two nearest colours at random (the grainy skies)
const _stip = {};
function stipple(key, w, h, stops, o = {}) { // stops [[0..1, colour]], vertical unless o.at(x,y) is given
  if (_stip[key]) return _stip[key]; const s = o.cell || 2.5, c = mk(Math.ceil(w / s), Math.ceil(h / s)), q = c.getContext('2d'), d = q.createImageData(c.width, c.height), r = rng(o.seed || 5), P = stops.map(([t, k]) => [t, hex(k)]);
  for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) { let t = o.at ? o.at(x * s, y * s) : y / c.height; t = clamp(t); let k = 0; while (k < P.length - 2 && t > P[k + 1][0]) k++; const u = (t - P[k][0]) / (P[k + 1][0] - P[k][0]), n = r(), e = clamp((u - n) * (o.hard || 5) + .5), A = P[k][1], B = P[k + 1][1]; for (let j = 0; j < 3; j++) d.data[i + j] = A[j] + (B[j] - A[j]) * e; d.data[i + 3] = 255; }
  q.putImageData(d, 0, 0); return (_stip[key] = c);
}
// smooth curve through points (horizontal terrain lines)
function curve(pts, n = 14) { const o = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push([0, 1].map(j => .5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3))); } } o.push(pts[pts.length - 1]); return o; }
const ground = (pts, y = H + 40) => { const c = curve(pts); return [...c, [c[c.length - 1][0], y], [c[0][0], y]]; };
function hull(p) { p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), f = q => { const r = []; for (const t of q) { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], t) <= 0) r.pop(); r.push(t); } r.pop(); return r; }; return f(p).concat(f(p.slice().reverse())); }
// puffy cloud in a box, flat bottom
function cloudC(x, y, w, h) { const b = [[.13, .74, .13, .26], [.3, .5, .19, .34], [.5, .34, .2, .34], [.7, .56, .18, .34], [.87, .76, .13, .24]]; return b.map(([a, c, r, s]) => ellC(x + a * w, y + c * h, r * w, s * h, 36)).concat([rrectC(x, y + h * .56, w, h * .44, h * .22)]); }
