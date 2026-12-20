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
    var tilt = parseFloat(el.getAttribute("data-tilt") || "0");
    el.style.transform = "rotate(" + tilt + "deg)";
    // Only the stickers on the ox come off, and they stay on the ox.
    var board = el.closest(".stickers");
    if (still || !board) return;
    el.classList.add("loose");
    var x = 0, y = 0, sx = 0, sy = 0, dragging = false;
    var fence = function (nx, ny) {
      var bw = board.clientWidth, bh = board.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
      var m = w * 0.12; // the white border may hang over the edge a little
      return [Math.max(-el.offsetLeft - m, Math.min(bw - el.offsetLeft - w + m, nx)),
              Math.max(-el.offsetTop - m, Math.min(bh - el.offsetTop - h + m, ny))];
    };
    el.addEventListener("pointerdown", function (e) {
      if (dragging) return;
      dragging = true; sx = e.clientX - x; sy = e.clientY - y;
      el.setPointerCapture(e.pointerId); el.classList.add("held");
    });
    el.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var p = fence(e.clientX - sx, e.clientY - sy); x = p[0]; y = p[1];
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
  // A 5 x 7 dot-matrix face for the big numbers, drawn as SVG dots.
  var DOTS = {
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
    "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    "/": ["00001", "00001", "00010", "00100", "01000", "10000", "10000"],
    ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
    " ": ["000", "000", "000", "000", "000", "000", "000"],
  };
  function dotText(svg, text) {
    var step = 6, r = 2.3, x = 0, out = "";
    text.split("").forEach(function (ch) {
      var g = DOTS[ch] || DOTS[" "];
      g.forEach(function (row, j) {
        row.split("").forEach(function (on, i) {
          if (on === "1") out += '<circle cx="' + (x + i * step + r) + '" cy="' + (j * step + r) + '" r="' + r + '"/>';
        });
      });
      x += (g[0].length + 1) * step;
    });
    svg.setAttribute("viewBox", "0 0 " + Math.max(1, x - step) + " " + (6 * step + 2 * r));
    svg.style.width = ((x - step) / (6 * step + 2 * r)) + "em";
    svg.innerHTML = out;
  }

  // Text that changes slides up and sharpens instead of swapping.
  function roll(el, text) {
    if (el.textContent === text) return;
    if (still) { el.textContent = text; return; }
    el.classList.add("out");
    setTimeout(function () { el.textContent = text; el.classList.remove("out"); el.classList.add("in"); el.offsetWidth; el.classList.remove("in"); }, 140);
  }

  function bento(root) {
    // 1. The live status: ox walks through a task, the border fills as it goes.
    var live = root.querySelector("[data-bento=live]");
    if (live) {
      var STEPS = [
        ["Got it", "fix the “1 parts” wording", "0.00"],
        ["Remembering", "2 notes about this repo", "0.04"],
        ["Reading", "src/cron.ts, line 41", "0.19"],
        ["Writing", "2 files, +12 −3", "0.33"],
        ["PR #18 open", "waiting for you to look", "0.42"],
      ];
      var ring = live.querySelector(".ring-on"), head = live.querySelector("[data-head]"), sub = live.querySelector("[data-sub]");
      var cost = live.querySelector("[data-cost]"), count = live.querySelector("[data-count]"), pill = live.querySelector(".pill");
      var i = 0, timer = 0, seen = false;
      var show = function (n) {
        i = n;
        ring.style.strokeDashoffset = String(100 - (100 * (n + 1)) / STEPS.length);
        roll(head, STEPS[n][0]); roll(sub, STEPS[n][1]); roll(cost, "$" + STEPS[n][2]);
        dotText(count, (n + 1) + "/5");
        pill.classList.toggle("done", n === STEPS.length - 1);
      };
      var tick = function () {
        clearTimeout(timer);
        if (!seen || still) return;
        timer = setTimeout(function () { show((i + 1) % STEPS.length); tick(); }, i === STEPS.length - 1 ? 3200 : 1900);
      };
      show(STEPS.length - 1);
      new IntersectionObserver(function (e) {
        seen = e[0].isIntersecting;
        if (seen && !still) { show(0); tick(); } else clearTimeout(timer);
      }, { threshold: 0.4 }).observe(live);
      pill.addEventListener("click", function () { show((i + 1) % STEPS.length); tick(); });
    }

    // 2. The budget: a slider whose thumb carries the number.
    var slide = root.querySelector("[data-bento=slider]");
    if (slide) {
      var track = slide.querySelector(".track"), thumb = slide.querySelector(".thumb"), fill = slide.querySelector(".fill");
      var num = slide.querySelector("[data-num]"), says = slide.querySelector("[data-says]");
      var MIN = 1, MAX = 20, value = 5;
      var set = function (v) {
        value = Math.max(MIN, Math.min(MAX, Math.round(v)));
        var t = (value - MIN) / (MAX - MIN);
        thumb.style.left = (t * 100) + "%";
        fill.style.width = (t * 100) + "%";
        num.textContent = value;
        thumb.setAttribute("aria-valuenow", value);
        thumb.setAttribute("aria-valuetext", "$" + value + " a day");
        says.textContent = "OX_DAILY_BUDGET=" + value;
      };
      var fromX = function (x) { var b = track.getBoundingClientRect(); set(MIN + ((x - b.left) / b.width) * (MAX - MIN)); };
      var held = false;
      track.parentNode.addEventListener("pointerdown", function (e) {
        if (held) return; held = true; thumb.classList.add("held");
        track.parentNode.setPointerCapture(e.pointerId); fromX(e.clientX);
      });
      track.parentNode.addEventListener("pointermove", function (e) { if (held) fromX(e.clientX); });
      var let_go = function () { held = false; thumb.classList.remove("held"); };
      track.parentNode.addEventListener("pointerup", let_go);
      track.parentNode.addEventListener("pointercancel", let_go);
      thumb.addEventListener("keydown", function (e) {
        var d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
        if (e.key === "Home") d = MIN - value; if (e.key === "End") d = MAX - value;
        if (d) { e.preventDefault(); set(value + d); }
      });
      set(5);
    }

    // 3. The pull request and what ox learns from it: merge it, and the note moves.
    var pr = root.querySelector("[data-bento=pr]"), learn = root.querySelector("[data-bento=learn]");
    if (pr && learn) {
      var prNum = pr.querySelector("[data-dots]"), state = pr.querySelector("[data-state]"), merge = pr.querySelector("[data-merge]");
      var big = learn.querySelector("[data-dots]"), verdict = learn.querySelector("[data-verdict]"), when = learn.querySelector("[data-when]"), lit = learn.querySelector(".lit");
      dotText(prNum, "#18");
      var merged = false;
      var paint = function () {
        roll(state, merged ? "merged" : "open");
        merge.querySelector("span").textContent = merged ? "Undo" : "Merge it";
        pr.classList.toggle("merged", merged);
        dotText(big, merged ? "+1" : "0");
        roll(verdict, merged ? "merged as-is" : "waiting for you");
        roll(when, merged ? "graded just now" : "not graded yet");
        learn.classList.toggle("on", merged);
        lit.textContent = merged ? "Proved" : "Learning";
      };
      merge.addEventListener("click", function () { merged = !merged; paint(); });
      paint();
    }

    // 4. The cloud floats off when you come near; ox stays on the laptop.
    var sky = root.querySelector("[data-bento=cloud]");
    if (sky) {
      sky.addEventListener("pointerenter", function () { sky.classList.add("away"); });
      sky.addEventListener("pointerleave", function () { sky.classList.remove("away"); });
    }
  }

  window.oxfx = { asciiOx: asciiOx, metalCards: metalCards, wordmark: wordmark, stickers: stickers, bento: bento, bayer: bayer, still: still };
})();
