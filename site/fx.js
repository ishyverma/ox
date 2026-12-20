/*
 * The page's effects, written for this page in plain JavaScript. Each is a
 * small reworking of an idea rather than a component dropped in:
 *
 *   asciiOx      the ox as characters; near the cursor it dithers into 1-bit pixels
 *   cubeSteps    a grid of cubes that flip to draw each step of a task
 *   metalCards   cards with a silver finish that tilts and catches the light
 *   wordmark     a big "ox" whose letters turn into a dashed outline under the cursor
 *   bracketCursor  corner brackets that lock onto anything you can press
 *
 * Every loop sleeps when nothing is moving, and reduced motion gets the
 * finished picture with no movement.
 */
(function () {
  "use strict";
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
  var bayer = function (x, y) { return (BAYER[(y & 7) * 8 + (x & 7)] + 0.5) / 64; };
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  function sizeCanvas(canvas) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  /* ---------- the ox, in grey, for sampling ---------- */
  var OX_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g stroke="#2a2a2a" stroke-width="3" stroke-linejoin="round">' +
    '<path d="M38 33C22 33 9 25 7 8c10 10 21 13 34 12z" fill="#e6e6e6"/><path d="M82 33c16 0 29-8 31-25-10 10-21 13-34 12z" fill="#e6e6e6"/>' +
    '<path d="M33 45c-11-3-20 1-25 8 9 5 18 5 26 0z" fill="#6e6e6e"/><path d="M87 45c11-3 20 1 25 8-9 5-18 5-26 0z" fill="#6e6e6e"/>' +
    '<path d="M60 19c-18 0-29 10-29 27 0 12 3 22 6 30 3 9 4 18 9 24 4 5 9 8 14 8s10-3 14-8c5-6 6-15 9-24 3-8 6-18 6-30 0-17-11-27-29-27z" fill="#9a9a9a"/>' +
    '<path d="M46 23c4 8 10 10 14 5 4 5 10 3 14-5" fill="none" stroke="#3a3a3a"/><ellipse cx="60" cy="86" rx="19" ry="14" fill="#c9c9c9"/></g>' +
    '<ellipse cx="47" cy="57" rx="5" ry="6.5" fill="#000"/><ellipse cx="73" cy="57" rx="5" ry="6.5" fill="#000"/>' +
    '<ellipse cx="53" cy="85" rx="3.2" ry="4.4" fill="#111"/><ellipse cx="67" cy="85" rx="3.2" ry="4.4" fill="#111"/>' +
    '<path d="M53 97a7 7 0 0 0 14 0" fill="none" stroke="#f4f4f4" stroke-width="3.5" stroke-linecap="round"/>' +
    '<path d="M40 45l12 4M80 45l-12 4" stroke="#1a1a1a" stroke-width="3.5" stroke-linecap="round"/></svg>';

  /* ---------- asciiOx ---------- */
  function asciiOx(canvas) {
    var RAMP = " .:-=+*#%@";
    var cols = 0, rows = 0, cw = 0, ch = 0, lum = null, alpha = null, born = null, reveal = null;
    var view, raf = 0, last = 0, t0 = 0, pointer = { x: -999, y: -999, in: false }, bursts = [];
    var img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(OX_SVG);

    function sample() {
      view = sizeCanvas(canvas);
      cw = view.w < 420 ? 7 : 9;
      ch = cw * 1.55;
      cols = Math.floor(view.w / cw);
      rows = Math.floor(view.h / ch);
      var s = document.createElement("canvas");
      s.width = cols; s.height = rows;
      var c = s.getContext("2d", { willReadFrequently: true });
      // Fit the square ox into the grid, allowing for tall character cells.
      var side = Math.min(cols, rows * (ch / cw)) * 0.96;
      var w = side, h = side * (cw / ch);
      c.drawImage(img, (cols - w) / 2, (rows - h) / 2, w, h);
      var d = c.getImageData(0, 0, cols, rows).data;
      lum = new Float32Array(cols * rows); alpha = new Float32Array(cols * rows);
      born = new Float32Array(cols * rows); reveal = new Float32Array(cols * rows);
      for (var i = 0; i < cols * rows; i++) {
        alpha[i] = d[i * 4 + 3] / 255;
        lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
        born[i] = still ? 0 : Math.random() * 700 + (i % cols) * 2;
      }
      view.ctx.font = "500 " + Math.round(ch * 0.82) + "px ui-monospace, 'SF Mono', Menlo, monospace";
      view.ctx.textBaseline = "top";
      t0 = performance.now();
      wake();
    }

    function frame(now) {
      raf = 0;
      var dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      var ctx = view.ctx, age = now - t0, busy = age < 1200;
      ctx.clearRect(0, 0, view.w, view.h);
      var r = Math.max(70, view.w * 0.16);
      bursts = bursts.filter(function (b) { return now - b.t < 1100; });
      for (var y = 0; y < rows; y++) {
        for (var x = 0; x < cols; x++) {
          var i = y * cols + x;
          if (alpha[i] < 0.5) continue;
          var px = x * cw, py = y * ch;
          // How revealed this cell is: near the pointer, or on a passing ring.
          var target = 0;
          if (pointer.in) {
            var dist = Math.hypot(px + cw / 2 - pointer.x, py + ch / 2 - pointer.y);
            target = Math.max(0, Math.min(1, (r - dist) / (r * 0.45)));
          }
          for (var k = 0; k < bursts.length; k++) {
            var b = bursts[k], front = (now - b.t) / 1100 * view.w * 0.9;
            var off = Math.abs(Math.hypot(px - b.x, py - b.y) - front);
            target = Math.max(target, Math.max(0, 1 - off / 40) * (1 - (now - b.t) / 1100));
          }
          // Revealed cells knit back into characters over about a second.
          reveal[i] = target > reveal[i] ? target : Math.max(target, reveal[i] - dt * 1.1);
          if (reveal[i] > 0.001) busy = true;
          var l = lum[i];
          if (age < born[i]) {
            if (Math.random() < 0.08) { ctx.fillStyle = "rgba(236,235,232,.25)"; ctx.fillText(RAMP[1 + ((Math.random() * 8) | 0)], px, py); }
            continue;
          }
          if (reveal[i] > bayer(x, y)) {
            // 1-bit dither: the same tone, as pixels instead of letters.
            var sub = cw / 3;
            for (var sy = 0; sy < 5; sy++) for (var sx = 0; sx < 3; sx++) {
              if (l > bayer(x * 3 + sx, y * 5 + sy)) { ctx.fillStyle = "#ecebe8"; ctx.fillRect(px + sx * sub, py + sy * (ch / 5), sub, ch / 5); }
            }
            continue;
          }
          var idx = Math.max(0, Math.min(RAMP.length - 1, Math.floor(l * (RAMP.length - 1) + (bayer(x, y) - 0.5) * 1.4)));
          if (idx === 0) continue;
          ctx.fillStyle = "rgba(236,235,232," + (0.28 + 0.62 * l).toFixed(2) + ")";
          ctx.fillText(RAMP[idx], px, py);
        }
      }
      if (busy || pointer.in || bursts.length) raf = requestAnimationFrame(frame); else last = 0;
    }
    function wake() { if (!raf && lum) raf = requestAnimationFrame(frame); }

    if (!still) {
      canvas.addEventListener("pointermove", function (e) {
        var b = canvas.getBoundingClientRect();
        pointer.x = e.clientX - b.left; pointer.y = e.clientY - b.top; pointer.in = true; wake();
      });
      canvas.addEventListener("pointerleave", function () { pointer.in = false; wake(); });
      canvas.addEventListener("pointerdown", function (e) {
        var b = canvas.getBoundingClientRect();
        bursts.push({ x: e.clientX - b.left, y: e.clientY - b.top, t: performance.now() }); wake();
      });
    }
    img.onload = sample;
    var resizing;
    new ResizeObserver(function () { clearTimeout(resizing); resizing = setTimeout(function () { if (img.complete) sample(); }, 120); }).observe(canvas);
  }

  /* ---------- cubeSteps ---------- */
  var GLYPHS = {
    message: ["............", ".##########.", "#..........#", "#.########.#", "#..........#", "#.######...#", "#..........#", ".###.######.", "...#.#......", "...##.......", "............", "............"],
    memory: ["............", ".####..####.", "#....##....#", "#.##.##.##.#", "#....##....#", "#.##.##.##.#", "#....##....#", "#.##.##.##.#", "#....##....#", ".####..####.", "............", "............"],
    read: ["............", "...####.....", "..#....#....", ".#......#...", ".#......#...", ".#......#...", "..#....#....", "...#####....", ".......##...", "........##..", ".........##.", "............"],
    change: ["............", ".#######....", ".#.....##...", ".#......##..", ".#.......#..", ".#...#...#..", ".#..###..#..", ".#...#...#..", ".#.......#..", ".#.......#..", ".#########..", "............"],
    learn: ["............", "............", "..........#.", ".........##.", "........##..", ".#.....##...", ".##...##....", "..##.##.....", "...###......", "....#.......", "............", "............"],
  };
  function cubeSteps(canvas) {
    var N = 12, cells = [], view, raf = 0, pointer = { x: -999, y: -999, in: false };
    for (var i = 0; i < N * N; i++) cells.push({ from: 0, to: 0, start: 0, dur: 1 });
    function show(name, origin) {
      var g = GLYPHS[name], now = performance.now();
      var ox = origin ? origin[0] : N / 2, oy = origin ? origin[1] : N / 2;
      cells.forEach(function (c, i) {
        var x = i % N, y = (i / N) | 0, on = g[y][x] === "#" ? 1 : 0;
        var settled = progress(c, now) >= 1 ? c.to : (progress(c, now) < 0.5 ? c.from : c.to);
        if (settled === on && c.to === on) return;
        c.from = settled; c.to = on;
        // A wave from the origin, slightly irregular so it doesn't read as a wipe.
        c.start = now + Math.hypot(x - ox, y - oy) * 38 + bayer(x, y) * 60;
        c.dur = still ? 0 : 460;
      });
      wake();
    }
    function progress(c, now) { return c.dur ? Math.max(0, Math.min(1, (now - c.start) / c.dur)) : 1; }
    function frame(now) {
      raf = 0;
      var ctx = view.ctx, size = Math.min(view.w, view.h), cell = size / N, gap = cell * 0.14;
      var left = (view.w - size) / 2, top = (view.h - size) / 2, moving = false;
      ctx.clearRect(0, 0, view.w, view.h);
      cells.forEach(function (c, i) {
        var x = i % N, y = (i / N) | 0, p = easeInOut(progress(c, now));
        if (p < 1) moving = true;
        var theta = p * Math.PI, face = p < 0.5 ? c.from : c.to, squash = Math.abs(Math.cos(theta));
        var cx = left + x * cell + cell / 2, cy = top + y * cell + cell / 2, s = cell - gap;
        // Cubes near the pointer lean towards it a little.
        if (pointer.in) {
          var dx = pointer.x - cx, dy = pointer.y - cy, d = Math.hypot(dx, dy), reach = cell * 3;
          if (d < reach) { var k = (1 - d / reach) * 0.16; s *= 1 - k * 0.6; cx += dx * k * 0.25; cy += dy * k * 0.25; }
        }
        var h = Math.max(1, s * squash);
        if (p > 0 && p < 1) { // the side of the cube, seen mid-turn
          ctx.fillStyle = "#3a3936";
          ctx.fillRect(cx - s / 2, cy - h / 2 + (theta < Math.PI / 2 ? h : -s * 0.12), s, s * 0.12 * Math.sin(theta));
        }
        ctx.fillStyle = face ? "#ecebe8" : "#161618";
        ctx.fillRect(cx - s / 2, cy - h / 2, s, h);
        if (!face) { ctx.strokeStyle = "#242427"; ctx.lineWidth = 1; ctx.strokeRect(cx - s / 2 + 0.5, cy - h / 2 + 0.5, s - 1, h - 1); }
      });
      if (moving || pointer.in) raf = requestAnimationFrame(frame);
    }
    function wake() { if (!raf && view) raf = requestAnimationFrame(frame); }
    new ResizeObserver(function () { view = sizeCanvas(canvas); wake(); }).observe(canvas);
    view = sizeCanvas(canvas);
    if (!still) {
      canvas.addEventListener("pointermove", function (e) { var b = canvas.getBoundingClientRect(); pointer.x = e.clientX - b.left; pointer.y = e.clientY - b.top; pointer.in = true; wake(); });
      canvas.addEventListener("pointerleave", function () { pointer.in = false; wake(); });
    }
    return { show: show };
  }

  /* ---------- metalCards ---------- */
  function metalCards(cards) {
    cards.forEach(function (card) {
      var cur = { rx: 0, ry: 0, gx: 30, gy: 20 }, goal = { rx: 0, ry: 0, gx: 30, gy: 20 }, raf = 0, t = Math.random() * 10, inside = false;
      function frame() {
        raf = 0;
        if (!inside && !still) { // a slow drift keeps the foil alive
          t += 0.012;
          goal.gx = 50 + Math.sin(t) * 40; goal.gy = 40 + Math.sin(t * 0.7) * 30;
          goal.rx = Math.sin(t * 0.8) * 2; goal.ry = Math.sin(t * 0.6) * 3;
        }
        var moved = 0;
        ["rx", "ry", "gx", "gy"].forEach(function (k) { var d = goal[k] - cur[k]; cur[k] += d * 0.12; moved += Math.abs(d); });
        card.style.transform = "perspective(900px) rotateX(" + cur.rx.toFixed(2) + "deg) rotateY(" + cur.ry.toFixed(2) + "deg)";
        card.style.setProperty("--gx", cur.gx.toFixed(1) + "%");
        card.style.setProperty("--gy", cur.gy.toFixed(1) + "%");
        if (moved > 0.05 || !inside) raf = requestAnimationFrame(frame);
      }
      if (still) return;
      var seen = new IntersectionObserver(function (e) { if (e[0].isIntersecting && !raf) raf = requestAnimationFrame(frame); else if (!e[0].isIntersecting) { cancelAnimationFrame(raf); raf = 0; } });
      seen.observe(card);
      card.addEventListener("pointermove", function (e) {
        var b = card.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
        inside = true; goal.ry = (x - 0.5) * 14; goal.rx = (0.5 - y) * 10; goal.gx = x * 100; goal.gy = y * 100;
        if (!raf) raf = requestAnimationFrame(frame);
      });
      card.addEventListener("pointerleave", function () { inside = false; goal.rx = 0; goal.ry = 0; if (!raf) raf = requestAnimationFrame(frame); });
    });
  }

  /* ---------- wordmark ---------- */
  function wordmark(svg) {
    var hole = svg.querySelector(".hole"), raf = 0, cur = { x: -400, y: 200 }, goal = { x: -400, y: 200 }, inside = false, t = 0, seen = false;
    function frame() {
      raf = 0;
      if (!inside) { t += 0.008; goal.x = 500 + Math.sin(t) * 380; goal.y = 190 + Math.sin(t * 1.7) * 90; }
      cur.x += (goal.x - cur.x) * 0.14; cur.y += (goal.y - cur.y) * 0.14;
      hole.setAttribute("cx", cur.x.toFixed(1)); hole.setAttribute("cy", cur.y.toFixed(1));
      if (seen) raf = requestAnimationFrame(frame);
    }
    if (still) return;
    new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen && !raf) raf = requestAnimationFrame(frame); }).observe(svg);
    svg.addEventListener("pointermove", function (e) {
      var p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      var q = p.matrixTransform(svg.getScreenCTM().inverse()); goal.x = q.x; goal.y = q.y; inside = true;
    });
    svg.addEventListener("pointerleave", function () { inside = false; });
  }

  /* ---------- bracketCursor ---------- */
  function bracketCursor() {
    if (!fine) return;
    var root = document.createElement("div");
    root.className = "tc"; root.setAttribute("aria-hidden", "true");
    root.innerHTML = '<i></i><i></i><i></i><i></i><b></b><span></span>';
    document.body.appendChild(root);
    var corners = root.querySelectorAll("i"), dot = root.querySelector("b"), label = root.querySelector("span");
    var p = { x: -100, y: -100, in: false }, c = { x: -100, y: -100, w: 14, h: 14, a: 0, o: 0 }, target = null, raf = 0, lastLabel = "";
    function frame() {
      raf = 0;
      var goal = { x: p.x, y: p.y, w: 14, h: 14 };
      if (target && target.isConnected) {
        var r = target.getBoundingClientRect();
        goal = { x: r.left + r.width / 2 + (p.x - r.left - r.width / 2) * 0.06, y: r.top + r.height / 2 + (p.y - r.top - r.height / 2) * 0.06, w: r.width / 2 + 6, h: r.height / 2 + 6 };
      }
      var k = target ? 0.26 : 0.4;
      c.x += (goal.x - c.x) * k; c.y += (goal.y - c.y) * k; c.w += (goal.w - c.w) * 0.24; c.h += (goal.h - c.h) * 0.24;
      // Roaming, the brackets turn slowly; locked, they settle square.
      if (target) c.a += (Math.round(c.a / 90) * 90 - c.a) * 0.25; else if (!still) c.a += 1.6;
      c.o += ((p.in ? 1 : 0) - c.o) * 0.2;
      var rad = c.a * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      [[-1, -1, 0], [1, -1, 90], [1, 1, 180], [-1, 1, 270]].forEach(function (q, i) {
        var lx = q[0] * c.w, ly = q[1] * c.h;
        corners[i].style.transform = "translate(" + (c.x + lx * cos - ly * sin).toFixed(1) + "px," + (c.y + lx * sin + ly * cos).toFixed(1) + "px) rotate(" + (q[2] + c.a).toFixed(1) + "deg)";
      });
      dot.style.transform = "translate(" + p.x + "px," + p.y + "px)";
      var text = target ? target.getAttribute("data-cursor-label") || "" : "";
      if (text && text !== lastLabel) { label.textContent = text; lastLabel = text; }
      label.style.opacity = text ? "1" : "0";
      label.style.transform = "translate(" + (c.x - c.w).toFixed(1) + "px," + (c.y - c.h - 22).toFixed(1) + "px)";
      root.style.opacity = c.o.toFixed(2);
      var moving = Math.abs(goal.x - c.x) + Math.abs(goal.y - c.y) + Math.abs(goal.w - c.w) > 0.2;
      if (moving || (!target && !still && p.in) || Math.abs((p.in ? 1 : 0) - c.o) > 0.01) raf = requestAnimationFrame(frame);
    }
    function wake() { if (!raf) raf = requestAnimationFrame(frame); }
    document.documentElement.classList.add("has-tc");
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      if (!p.in) { c.x = e.clientX; c.y = e.clientY; }
      p.x = e.clientX; p.y = e.clientY; p.in = true;
      target = e.target.closest ? e.target.closest(".cursor-target") : null;
      wake();
    }, { passive: true });
    window.addEventListener("scroll", wake, { passive: true });
    document.documentElement.addEventListener("pointerleave", function () { p.in = false; target = null; wake(); });
    window.addEventListener("pointerdown", function () { root.classList.add("press"); });
    window.addEventListener("pointerup", function () { root.classList.remove("press"); });
  }

  window.oxfx = { asciiOx: asciiOx, cubeSteps: cubeSteps, metalCards: metalCards, wordmark: wordmark, bracketCursor: bracketCursor, bayer: bayer, still: still };
})();
