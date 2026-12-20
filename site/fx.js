/*
 * The page's effects, written for this page in plain JavaScript. Each is a
 * small reworking of an idea rather than a component dropped in:
 *
 *   asciiOx      the ox as characters; near the cursor it dithers into 1-bit pixels
 *   metalCards   cards with a silver finish that tilts and catches the light
 *   wordmark     a big "ox" whose letters turn into a dashed outline under the cursor
 *   stickers     die-cut stickers you can pick up and move
 *   bento        small line drawings that answer the pointer
 *
 * Every loop sleeps when nothing is moving, and reduced motion gets the
 * finished picture with no movement.
 */
(function () {
  "use strict";
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
  var bayer = function (x, y) { return (BAYER[(y & 7) * 8 + (x & 7)] + 0.5) / 64; };
  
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

  /* ---------- stickers ---------- */
  // Each sticker is a shape with a darker copy under it for thickness, a white
  // die-cut border round both, a halftone of dots and one diagonal shine.
  var SHAPES = {
    bubble: "M22 18h56a14 14 0 0 1 14 14v26a14 14 0 0 1-14 14H46L28 88V72h-6A14 14 0 0 1 8 58V32a14 14 0 0 1 14-14Z",
    seal: (function () {
      var d = "", n = 28;
      for (var i = 0; i <= n; i++) {
        var a = (i / n) * Math.PI * 2, r = i % 2 ? 37 : 43;
        d += (i ? "L" : "M") + (50 + r * Math.cos(a)).toFixed(1) + " " + (50 + r * Math.sin(a)).toFixed(1);
      }
      return d + "Z";
    })(),
    disc: "M50 8a42 42 0 1 1 0 84a42 42 0 1 1 0-84Z",
    bolt: "M60 4 18 56h26l-10 40 46-58H54Z",
    lock: "M30 44V32a20 20 0 0 1 40 0v12h4a8 8 0 0 1 8 8v32a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8V52a8 8 0 0 1 8-8Zm12 0h16V32a8 8 0 0 0-16 0Z",
  };
  function sticker(el) {
    var shape = SHAPES[el.getAttribute("data-shape")] || SHAPES.disc;
    var color = el.getAttribute("data-color") || "#8b6cf6";
    var side = el.getAttribute("data-side") || "#5a3fc0";
    var glyph = el.getAttribute("data-glyph") || "";
    var id = "s" + Math.random().toString(36).slice(2, 8);
    el.innerHTML =
      '<svg viewBox="-8 -8 116 116" aria-hidden="true"><defs>' +
      '<pattern id="' + id + 'd" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#fff" opacity=".22"/></pattern>' +
      '<clipPath id="' + id + 'c"><path d="' + shape + '"/></clipPath></defs>' +
      '<g class="cut"><path d="' + shape + '" transform="translate(0 5)"/><path d="' + shape + '"/></g>' +
      '<path d="' + shape + '" transform="translate(0 5)" fill="' + side + '"/>' +
      '<path d="' + shape + '" fill="' + color + '"/>' +
      '<g clip-path="url(#' + id + 'c)"><rect x="-10" y="-10" width="120" height="120" fill="url(#' + id + 'd)"/>' +
      '<path class="shine" d="M-20 70 70 -20h14L-6 70Z" fill="#fff" opacity=".28"/>' +
      '<path class="shine" d="M-4 90 86 0h6L2 90Z" fill="#fff" opacity=".18"/></g>' +
      glyph + "</svg>";
    if (still) return;
    // Pick it up and put it somewhere else. It follows the pointer exactly, and tilts as it lands.
    var x = 0, y = 0, sx = 0, sy = 0, dragging = false, tilt = parseFloat(el.getAttribute("data-tilt") || "0");
    el.style.transform = "translate(0,0) rotate(" + tilt + "deg)";
    el.addEventListener("pointerdown", function (e) {
      dragging = true; sx = e.clientX - x; sy = e.clientY - y;
      el.setPointerCapture(e.pointerId); el.classList.add("held");
    });
    el.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      x = e.clientX - sx; y = e.clientY - sy;
      el.style.transform = "translate(" + x + "px," + y + "px) rotate(" + (tilt + Math.max(-12, Math.min(12, e.movementX * 1.5))) + "deg) scale(1.06)";
    });
    var drop = function () {
      if (!dragging) return;
      dragging = false; el.classList.remove("held");
      tilt = tilt + (Math.random() - 0.5) * 10;
      el.style.transform = "translate(" + x + "px," + y + "px) rotate(" + tilt.toFixed(1) + "deg)";
    };
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", drop);
  }
  function stickers(list) { list.forEach(sticker); }

  /* ---------- bento ---------- */
  function bento(root) {
    // The learning curve: hovering reads the week under the pointer.
    var chart = root.querySelector("[data-bento=chart]");
    if (chart) {
      var pts = Array.prototype.slice.call(chart.querySelectorAll(".pt"));
      var tip = chart.querySelector(".tip");
      var label = chart.querySelector("[data-read]");
      var pick = function (i) {
        pts.forEach(function (p, j) { p.classList.toggle("on", j === i); });
        var p = pts[i];
        tip.setAttribute("transform", "translate(" + p.getAttribute("cx") + " " + p.getAttribute("cy") + ")");
        label.textContent = "week " + (i + 1) + " · " + p.getAttribute("data-v") + "% merged";
      };
      chart.addEventListener("pointermove", function (e) {
        var svg = chart.querySelector("svg"), b = svg.getBoundingClientRect();
        var u = ((e.clientX - b.left) / b.width) * 400;
        var best = 0;
        pts.forEach(function (p, j) { if (Math.abs(p.getAttribute("cx") - u) < Math.abs(pts[best].getAttribute("cx") - u)) best = j; });
        pick(best);
      });
      pick(pts.length - 1);
    }
    // Reading: the line under the pointer is the one being read.
    var code = root.querySelector("[data-bento=code]");
    if (code) {
      var rows = Array.prototype.slice.call(code.querySelectorAll(".row"));
      var read = code.querySelector("[data-read]");
      rows.forEach(function (row, i) {
        row.addEventListener("pointerenter", function () {
          rows.forEach(function (r) { r.classList.toggle("on", r === row); });
          read.textContent = "src/cron.ts · line " + (38 + i);
        });
      });
    }
    // The budget: move across the dial to spend; at five dollars ox stops.
    var dial = root.querySelector("[data-bento=budget]");
    if (dial) {
      var arc = dial.querySelector(".spent"), says = dial.querySelector("[data-read]"), knob = dial.querySelector(".knob");
      var LEN = 2 * Math.PI * 70 * 0.75;
      var set = function (share) {
        share = Math.max(0, Math.min(1, share));
        arc.style.strokeDasharray = (LEN * share).toFixed(1) + " 999";
        var a = (135 + 270 * share) * Math.PI / 180;
        knob.setAttribute("cx", (100 + 70 * Math.cos(a)).toFixed(1));
        knob.setAttribute("cy", (100 + 70 * Math.sin(a)).toFixed(1));
        var spent = 5 * share;
        says.textContent = share >= 0.999 ? "$5.00 of $5.00 · ox stops for today" : "$" + spent.toFixed(2) + " of $5.00 today";
        dial.classList.toggle("full", share >= 0.999);
      };
      dial.addEventListener("pointermove", function (e) {
        var b = dial.getBoundingClientRect();
        set((e.clientX - b.left - b.width * 0.15) / (b.width * 0.7));
      });
      set(0.21);
    }
    // The cloud floats off when you come near; ox stays on the laptop.
    var sky = root.querySelector("[data-bento=cloud]");
    if (sky) {
      sky.addEventListener("pointerenter", function () { sky.classList.add("away"); });
      sky.addEventListener("pointerleave", function () { sky.classList.remove("away"); });
    }
  }

  window.oxfx = { asciiOx: asciiOx, metalCards: metalCards, wordmark: wordmark, stickers: stickers, bento: bento, bayer: bayer, still: still };
})();
