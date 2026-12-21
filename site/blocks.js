/* Bricks at the foot of the page. They tumble in when the footer comes into
   view; pick one up and it straightens, put it down and it lands square on the
   stud grid, so you can build with them.
   Physics by matter.js (MIT, vendor/matter.min.js). */
(function () {
  "use strict";
  var M = window.Matter;
  if (!M) return;

  // Greys only, from shadow to paper: face, side, stud shade, print.
  var TONES = [
    ["#2b2b2f", "#1b1b1e", "#3a3a3f", "#9a978f"],
    ["#3d3d42", "#28282c", "#4e4e54", "#c9c7c1"],
    ["#5a5a60", "#3d3d42", "#6c6c72", "#ecebe8"],
    ["#8e8e94", "#66666b", "#a3a3a8", "#121214"],
    ["#c9c8c3", "#9a9994", "#dad9d4", "#121214"],
    ["#ecebe8", "#b9b8b3", "#f7f6f3", "#121214"],
  ];
  var PRINTS = ["fix", "PR #18", "+12", "merged", "/status", "!memory", "src/", "ox", "$5", "learn", "main", "−3"];
  // Widths in studs; most bricks are full height, a few are thin plates.
  var KINDS = [[2, 1], [4, 1], [1, 1], [3, 1], [2, 1], [6, 1], [2, 0.34], [4, 0.34], [1, 1], [3, 1]];

  function pile(canvas) {
    var c = canvas.getContext("2d");
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, pitch = 40;
    var engine = M.Engine.create({ gravity: { y: 1.2 } });
    engine.positionIterations = 10; engine.velocityIterations = 8;
    var world = engine.world, walls = [], raf = 0, bricks = [], seen = false, dropped = false, quiet = 0, held = null, count = 0, letGo = 0;

    function size() {
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      pitch = Math.round(Math.max(26, Math.min(40, W / 30)));
      walls.forEach(function (w) { M.Composite.remove(world, w); });
      var o = { isStatic: true, friction: 1 };
      walls = [
        M.Bodies.rectangle(W / 2, H + 50, W * 3, 100, o),
        M.Bodies.rectangle(-50, H / 2 - 600, 100, H * 4 + 1200, o),
        M.Bodies.rectangle(W + 50, H / 2 - 600, 100, H * 4 + 1200, o),
      ];
      M.Composite.add(world, walls);
      draw();
    }

    function brick(x, y, k) {
      var kind = KINDS[k % KINDS.length];
      var w = kind[0] * pitch, h = Math.round(kind[1] * pitch * 1.2);
      var b = M.Bodies.rectangle(x, y, w, h, {
        chamfer: { radius: 2 }, restitution: 0.05, friction: 0.9, frictionStatic: 1.2, frictionAir: 0.01, density: 0.002,
        angle: (Math.random() - 0.5) * 1.2,
      });
      b.plugin = { w: w, h: h, studs: kind[0], tone: TONES[(k * 5 + 2) % TONES.length],
        print: kind[1] === 1 && kind[0] >= 2 && k % 3 !== 1 ? PRINTS[(count++) % PRINTS.length] : "", px: x, py: y, pa: b.angle };
      M.Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.15);
      M.Composite.add(world, b);
      bricks.push(b);
      return b;
    }

    function drop() {
      if (dropped) return;
      dropped = true;
      var n = W < 600 ? 14 : 26;
      for (var i = 0; i < n; i++) {
        (function (i) {
          var x = (0.06 + Math.random() * 0.88) * W;
          if (reduce) brick(x, H - 40 - (i % 4) * pitch * 1.3, i);
          else setTimeout(function () { brick(x, -60 - Math.random() * 160, i); wake(); }, i * 110);
        })(i);
      }
      if (reduce) { for (var t = 0; t < 900; t++) M.Engine.update(engine, 1000 / 60); draw(); }
      else wake();
    }

    function rr(x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }

    // Each brick is painted once, onto its own small canvas; a frame only places the pictures.
    function paint(p) {
      var w = p.w, h = p.h, t = p.tone, sw = pitch * 0.6, sh = pitch * 0.2, pad = 4;
      var pic = document.createElement("canvas"), main = c;
      pic.width = Math.ceil((w + pad * 2) * dpr); pic.height = Math.ceil((h + sh + pad * 2) * dpr);
      c = pic.getContext("2d");
      c.setTransform(dpr, 0, 0, dpr, (w / 2 + pad) * dpr, (h / 2 + sh + pad) * dpr);
      // Studs along the top.
      for (var i = 0; i < p.studs; i++) {
        var sx = -w / 2 + i * pitch + (pitch - sw) / 2;
        rr(sx, -h / 2 - sh, sw, sh + 2, 2);
        var sg = c.createLinearGradient(sx, 0, sx + sw, 0);
        sg.addColorStop(0, t[2]); sg.addColorStop(0.35, t[0]); sg.addColorStop(1, t[1]);
        c.fillStyle = sg; c.fill();
      }
      // The body, lit from above and a little from the left.
      rr(-w / 2, -h / 2, w, h, 2.5);
      c.fillStyle = t[0]; c.fill();
      var g = c.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, "rgba(255,255,255,.14)"); g.addColorStop(0.25, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.22)");
      c.fillStyle = g; c.fill();
      c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(-w / 2 + 2, -h / 2 + 1, w - 4, 1);
      c.fillStyle = t[1]; c.fillRect(-w / 2 + 1, h / 2 - 3, w - 2, 2);
      if (p.print) {
        c.fillStyle = t[3];
        c.font = "600 " + Math.round(pitch * 0.36) + "px ui-monospace, 'SF Mono', Menlo, monospace";
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(p.print, 0, 1);
      }
      c = main;
      p.pic = pic; p.ox = w / 2 + pad; p.oy = h / 2 + sh + pad; p.pw = pic.width / dpr; p.ph = pic.height / dpr;
    }

    // mix: how far between the last two physics steps this frame falls.
    function draw(mix) {
      if (mix === undefined) mix = 1;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      // Lower bricks first, so a brick sitting on another hides the studs under it.
      bricks.sort(function (a, b) { return b.position.y - a.position.y; });
      for (var i = 0; i < bricks.length; i++) {
        var b = bricks[i], p = b.plugin;
        if (!p.pic) paint(p);
        var x = p.px + (b.position.x - p.px) * mix, y = p.py + (b.position.y - p.py) * mix, a = p.pa + (b.angle - p.pa) * mix;
        if (b === held) { x = b.position.x; y = b.position.y; a = b.angle; }
        var cos = Math.cos(a) * dpr, sin = Math.sin(a) * dpr;
        c.setTransform(cos, sin, -sin, cos, x * dpr, y * dpr);
        c.drawImage(p.pic, -p.ox, -p.oy, p.pw, p.ph);
        if (b === held) { var sh = pitch * 0.2; rr(-p.w / 2 - 3, -p.h / 2 - sh - 3, p.w + 6, p.h + sh + 6, 5); c.strokeStyle = "rgba(236,235,232,.5)"; c.lineWidth = 1.5; c.stroke(); }
      }
    }

    // Physics takes fixed steps of a sixtieth, as many as the time that passed: the same
    // speed on every screen, and smooth in between on a fast one.
    var STEP = 1000 / 60, last = 0, owed = 0;
    function frame(now) {
      raf = 0;
      owed += last ? Math.min(now - last, 50) : STEP; last = now;
      for (; owed >= STEP; owed -= STEP) {
        for (var i = 0; i < bricks.length; i++) { var b = bricks[i], p = b.plugin; p.px = b.position.x; p.py = b.position.y; p.pa = b.angle; }
        if (held) {
          // A brick in the hand turns square.
          M.Body.setAngle(held, held.angle * 0.8);
          M.Body.setAngularVelocity(held, 0);
        }
        M.Engine.update(engine, STEP);
        quiet = bricks.some(function (b) { return b.speed > 0.04; }) ? 0 : quiet + 1;
      }
      draw(owed / STEP);
      if (seen && (quiet < 60 || held)) raf = requestAnimationFrame(frame); else { last = 0; owed = 0; draw(1); }
    }
    function wake() { quiet = 0; if (!raf && seen) raf = requestAnimationFrame(frame); }

    // Dragging, done here rather than with Matter's mouse: it picks the brick under the
    // pointer or the nearest one within a few pixels (the studs aren't part of the body),
    // keeps the pointer captured, and needs no pixel-ratio maths.
    var drag = null;
    var at = function (e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    var pick = function (pt) {
      var bodies = bricks;
      var under = M.Query.point(bodies, pt);
      if (under.length) return under.sort(function (a, b) { return a.position.y - b.position.y; })[0];
      var best = null, gap = 14;
      bodies.forEach(function (b) {
        var dx = Math.max(b.bounds.min.x - pt.x, 0, pt.x - b.bounds.max.x), dy = Math.max(b.bounds.min.y - pt.y, 0, pt.y - b.bounds.max.y);
        var d = Math.hypot(dx, dy);
        if (d < gap) { gap = d; best = b; }
      });
      return best;
    };
    if (!reduce) {
      canvas.addEventListener("pointerdown", function (e) {
        if (drag) return;
        var pt = at(e), b = pick(pt);
        if (!b) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        held = b;
        drag = M.Constraint.create({ pointA: pt, bodyB: b, pointB: { x: pt.x - b.position.x, y: pt.y - b.position.y }, stiffness: 0.22, damping: 0.12, length: 0 });
        M.Composite.add(world, drag);
        canvas.style.cursor = "grabbing";
        wake();
      });
      canvas.addEventListener("pointermove", function (e) {
        var pt = at(e);
        if (drag) { drag.pointA = pt; wake(); return; }
        if (e.pointerType === "mouse") canvas.style.cursor = pick(pt) ? "grab" : "";
      });
      var release = function () {
        if (!drag) return;
        var b = held;
        M.Composite.remove(world, drag);
        drag = null; held = null; letGo = Date.now();
        canvas.style.cursor = "";
        // Put down square, on the half-stud grid, and it stays square from then on.
        M.Body.setAngle(b, 0);
        M.Body.setInertia(b, Infinity);
        M.Body.setVelocity(b, { x: 0, y: Math.min(b.velocity.y, 2) });
        var half = b.plugin.studs % 2 ? pitch / 2 : 0;
        b.plugin.px = b.position.x; b.plugin.py = b.position.y; b.plugin.pa = 0;
        M.Body.setPosition(b, { x: Math.round((b.position.x - half) / pitch) * pitch + half, y: b.position.y });
        wake();
      };
      canvas.addEventListener("pointerup", release);
      canvas.addEventListener("pointercancel", release);
    }

    size();
    var t; new ResizeObserver(function () { clearTimeout(t); t = setTimeout(function () { size(); wake(); }, 120); }).observe(canvas);
    new IntersectionObserver(function (e) {
      seen = e[0].isIntersecting;
      if (seen) { drop(); wake(); }
    }, { threshold: 0.2 }).observe(canvas);
  }

  window.oxBlocks = pile;
})();
