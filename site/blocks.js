/* The pile at the foot of the page: chunky blocks with ox's words on them fall
   in from the sides when the footer comes into view. Drag them, or click empty
   space to drop another. Physics by matter.js (MIT, vendor/matter.min.js). */
(function () {
  "use strict";
  var M = window.Matter;
  if (!M) return;

  // Greys only, from shadow to paper; one block in five carries a word.
  var TONES = [
    ["#2a2a2e", "#1a1a1d", "#9a978f"],
    ["#3a3a3f", "#242428", "#c9c7c1"],
    ["#56565c", "#38383d", "#ecebe8"],
    ["#8d8d93", "#5f5f65", "#121214"],
    ["#d9d8d3", "#9d9c97", "#121214"],
    ["#ecebe8", "#b3b2ad", "#121214"],
  ];
  var WORDS = ["fix", "PR #18", "+12", "−3", "ox", "$5", "merged", "/status", "!memory", "src/", "{ }", "learn", "diff", "main", "✓", "pnpm"];

  function pile(canvas, letters) {
    var c = canvas.getContext("2d");
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, unit = 44;
    var engine = M.Engine.create({ gravity: { y: 1.1 } });
    var world = engine.world, walls = [], raf = 0, seen = false, dropped = false, quiet = 0;

    function size() {
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      unit = Math.max(30, Math.min(46, W / 26));
      walls.forEach(function (w) { M.Composite.remove(world, w); });
      var o = { isStatic: true, friction: 0.8 };
      walls = [
        M.Bodies.rectangle(W / 2, H + 50, W * 3, 100, o),
        M.Bodies.rectangle(-50, H / 2 - 400, 100, H * 4, o),
        M.Bodies.rectangle(W + 50, H / 2 - 400, 100, H * 4, o),
      ];
      // The wordmark's letters are solid: blocks land on the o and catch in the x.
      if (letters) {
        var cb = canvas.getBoundingClientRect(), lb = letters.getBoundingClientRect();
        var k = lb.width / 1000, ox0 = lb.left - cb.left, oy0 = lb.top - cb.top;
        var P = function (x, y) { return [ox0 + x * k, oy0 + y * k]; };
        var oc = P(421, 228);
        walls.push(M.Bodies.circle(oc[0], oc[1], 98 * k, o));
        var len = 205 * k, thick = 52 * k;
        walls.push(M.Bodies.rectangle(P(600, 230)[0], P(600, 230)[1], thick, len, { isStatic: true, angle: -0.72, friction: 0.8, chamfer: { radius: 6 } }));
        walls.push(M.Bodies.rectangle(P(600, 230)[0], P(600, 230)[1], thick, len, { isStatic: true, angle: 0.72, friction: 0.8, chamfer: { radius: 6 } }));
        M.Composite.add(world, walls.slice(3));
      }
      M.Composite.add(world, walls.slice(0, 3));
      draw();
    }

    function block(x, y, k) {
      var shapes = [[1, 1], [2, 1], [3, 1], [2, 1], [1, 1], [2, 2], [4, 1]];
      var s = shapes[k % shapes.length];
      var w = s[0] * unit, h = s[1] * unit;
      var b = M.Bodies.rectangle(x, y, w, h, {
        chamfer: { radius: Math.min(9, unit * 0.2) }, restitution: 0.18, friction: 0.6, frictionAir: 0.012, density: 0.002,
        angle: (Math.random() - 0.5) * 1.4,
      });
      b.plugin = { w: w, h: h, tone: TONES[(k * 7 + 3) % TONES.length], word: s[0] >= 2 || k % 5 === 0 ? WORDS[k % WORDS.length] : "", studs: s[0] === 1 && !(k % 5 === 0) };
      M.Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.2);
      M.Composite.add(world, b);
      return b;
    }

    // Two piles, left and right, so the middle stays open for the wordmark.
    function drop() {
      if (dropped) return;
      dropped = true;
      var n = W < 600 ? 16 : 30;
      for (var i = 0; i < n; i++) {
        (function (i) {
          var side = i % 2 ? 1 : 0;
          var x = side ? W - (0.04 + Math.random() * 0.26) * W : (0.04 + Math.random() * 0.26) * W;
          var make = function () { block(x, -80 - Math.random() * 120, i); };
          if (reduce) { block(x, H - 60 - (i >> 1) * unit * 0.9, i); } else setTimeout(make, i * 90);
        })(i);
      }
      if (reduce) { for (var t = 0; t < 900; t++) M.Engine.update(engine, 1000 / 60); draw(); }
      else wake();
    }

    function round(x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }

    function draw() {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      var bodies = M.Composite.allBodies(world);
      var r = Math.min(9, unit * 0.2), depth = Math.max(4, unit * 0.13);
      bodies.forEach(function (b) {
        if (b.isStatic) return;
        var p = b.plugin, w = p.w, h = p.h, t = p.tone;
        // The side of the block: the same shape, pushed down in screen space.
        c.save(); c.translate(b.position.x, b.position.y + depth); c.rotate(b.angle);
        round(-w / 2, -h / 2, w, h, r); c.fillStyle = t[1]; c.fill();
        c.restore();
        c.save(); c.translate(b.position.x, b.position.y); c.rotate(b.angle);
        round(-w / 2, -h / 2, w, h, r); c.fillStyle = t[0]; c.fill();
        // Light from above the page, whichever way the block has turned.
        var g = c.createLinearGradient(0, -h / 2, 0, h / 2);
        g.addColorStop(0, "rgba(255,255,255,.16)"); g.addColorStop(0.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.16)");
        c.fillStyle = g; c.fill();
        c.lineWidth = 1; c.strokeStyle = "rgba(255,255,255,.08)"; c.stroke();
        if (p.word) {
          c.fillStyle = t[2];
          c.font = "600 " + Math.round(unit * 0.34) + "px ui-monospace, 'SF Mono', Menlo, monospace";
          c.textAlign = "center"; c.textBaseline = "middle";
          c.fillText(p.word, 0, 1);
        } else if (p.studs) {
          // Not studs: a recessed key, the way a keycap is dished.
          round(-w * 0.28, -h * 0.28, w * 0.56, h * 0.56, r * 0.7);
          c.fillStyle = "rgba(0,0,0,.18)"; c.fill();
          c.strokeStyle = "rgba(255,255,255,.1)"; c.stroke();
        }
        c.restore();
      });
    }

    function frame() {
      raf = 0;
      M.Engine.update(engine, 1000 / 60);
      draw();
      var moving = M.Composite.allBodies(world).some(function (b) { return !b.isStatic && b.speed > 0.05; });
      quiet = moving ? 0 : quiet + 1;
      if (seen && (quiet < 90 || held)) raf = requestAnimationFrame(frame);
    }
    function wake() { quiet = 0; if (!raf && seen) raf = requestAnimationFrame(frame); }

    var held = false;
    if (fine && !reduce) {
      var mouse = M.Mouse.create(canvas);
      mouse.pixelRatio = 1;
      // Matter listens to the wheel; give scrolling back to the page.
      ["mousewheel", "DOMMouseScroll", "wheel"].forEach(function (n) { canvas.removeEventListener(n, mouse.mousewheel); });
      var grab = M.MouseConstraint.create(engine, { mouse: mouse, constraint: { stiffness: 0.2, render: { visible: false } } });
      M.Composite.add(world, grab);
      M.Events.on(grab, "startdrag", function () { held = true; canvas.style.cursor = "grabbing"; wake(); });
      M.Events.on(grab, "enddrag", function () { held = false; canvas.style.cursor = ""; wake(); });
      canvas.addEventListener("mousemove", function () {
        var over = M.Query.point(M.Composite.allBodies(world).filter(function (b) { return !b.isStatic; }), mouse.position).length;
        if (!held) canvas.style.cursor = over ? "grab" : "";
        if (held) wake();
      });
      canvas.addEventListener("mousedown", function () { wake(); });
    }
    canvas.addEventListener("click", function (e) {
      if (reduce) return;
      var b = canvas.getBoundingClientRect(), x = e.clientX - b.left;
      var hit = M.Query.point(M.Composite.allBodies(world).filter(function (q) { return !q.isStatic; }), { x: x, y: e.clientY - b.top }).length;
      if (hit) return;
      if (M.Composite.allBodies(world).length > 90) return;
      block(x, -60, Math.floor(Math.random() * 40));
      wake();
    });

    size();
    var t; new ResizeObserver(function () { clearTimeout(t); t = setTimeout(function () { size(); wake(); }, 120); }).observe(canvas);
    new IntersectionObserver(function (e) {
      seen = e[0].isIntersecting;
      if (seen) { drop(); wake(); }
    }, { threshold: 0.25 }).observe(canvas);
  }

  window.oxBlocks = pile;
})();
