// The sorting desk: how one task goes through ox, as a machine on a bench.
//
// A carriage carries a paper slip (your message) along two rails past five
// stations. At the inbox the slip drops in. At the card index a drawer slides
// out and lifts the notes ox recalls. Under the reading bridge a head scans
// the slip. The stamp press stamps it: that is the pull request. At the dial
// the grade comes back and the needle moves one credit.
//
// Run: node site/rig/build.mjs   (writes the figure into site/index.html,
// between its rig markers, and the live script to site/rig.js)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "./kit/iso-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = join(HERE, "..");

const WIDTH = 620;
const HEIGHT = 440;

const PLATE = { x: -150, y: -66, w: 300, d: 132, r: 8 };
const PLATE_H = 10;
const FOOT_H = 5;
const RAIL_Y = [-17, 12];
const RAIL_FROM = -138;
const RAIL_TO = 138;
const CAR = { x: -17, y: -22, w: 34, d: 44, r: 3 };
const CAR_Z = 3;
const CAR_TOP = 9;
const SLIP = { x: -12, y: -16, w: 24, d: 32, r: 1 };
const SLIP_H = 1.2;
const STATIONS = [-112, -56, 0, 56, 112];

// Station geometry
const INBOX = { x: -128, y: -62, w: 32, d: 22, r: 2 };
const INBOX_Z = 58;
const CAB = { x: -80, y: -64, w: 48, d: 30, r: 2 };
const CAB_H = 46;
const DRAWER = { x: -76, y: -52, w: 40, d: 18, r: 1.5 };
const FRONT = CAB.y + CAB.d;
const TRAVEL = 12;
const DRAWER_Z = 30;
const DRAWER_H = 12;
const CARDS = [-71, -64, -57, -50, -43];
const RECALLED = [0, 2, 3, 4];
const BRIDGE_POSTS = [[-4, -42], [-4, 38]];
const BEAM_Z = 58;
const PRESS = { x: 44, y: -62, w: 24, d: 22, r: 2 };
const PRESS_TOP = 78;
const STAMP = [56, -1];
const DIAL = [126, 42];
const DIAL_R = 15;
const DIAL_Z = 40;
const DIAL_H = 7;
const DIAL_TOP = DIAL_Z + DIAL_H;
const CREDIT_STEP = 1 / 16;

const P = k.fitProjection(
  [...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0), [-128, -62, INBOX_Z + 18], [56, -60, PRESS_TOP + 6], [DIAL[0] + DIAL_R, DIAL[1], DIAL_TOP + 2]],
  WIDTH,
  HEIGHT,
  { pad: 26, azimuth: 40 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) => [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

// A shadow with a soft edge made of rings. A blur filter would be worked out
// again on every frame in which anything over it moves.
const halo = (d, soft) =>
  [1, 0.72, 0.46, 0.2]
    .map((w) => `<path d="${d}" style="fill:var(--anatomy-halo);stroke:var(--anatomy-halo);stroke-width:${(2 * soft * w).toFixed(1)};stroke-linejoin:round;opacity:.3;transform:translateY(3px)"/>`)
    .join("");

function bench() {
  const out = [halo(k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P), 13)];
  for (const [x, y] of byDepth(k.corners(PLATE, 22))) {
    out.push(S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "lo" }));
  const screws = k.corners(PLATE, 10);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  // A ruler along the front edge, one tick per 5 units.
  const strip = { x: -124, y: PLATE.y + PLATE.d - 14, w: 236, d: 7, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: "lo", crease: "none" }));
  const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(ticks.minor, { tone: "lo" }), L(ticks.major, { tone: "mid" }));
  out.push(D([at([strip.x + 2, strip.y + 3.5, 0.6]), at([strip.x + strip.w - 2, strip.y + 3.5, 0.6])], { size: 0.45 }));
  // A label plate, front left, with three engraved rules.
  const label = { x: -136, y: 30, w: 30, d: 16, r: 1.5 };
  out.push(S(k.slabOf(label, 0, 0.8, P, 4), { tone: "lo", crease: "none" }));
  [5, 8.5, 12].forEach((dy, i) => out.push(L(k.lineOnTop([label.x + 4, label.y + dy], [label.x + (i === 2 ? 16 : 26), label.y + dy], 0.8, P), { tone: "faint", free: "end" })));
  out.push(D(k.corners(label, 2).map(([x, y]) => at([x, y, 0.8])), { size: 0.4 }));
  // Station marks: a short groove where the carriage stops at each station.
  STATIONS.forEach((x) => out.push(L(k.lineOnTop([x, RAIL_Y[1] + 9], [x, RAIL_Y[1] + 15], 0, P), { tone: "mid" })));
  return out.join("");
}

function rails() {
  const out = [];
  for (const y of RAIL_Y) {
    out.push(S(k.slabOf({ x: RAIL_FROM, y, w: RAIL_TO - RAIL_FROM, d: 5, r: 1 }, 0, 3, P, 3, 0.4), { tone: "mid" }));
    out.push(D([RAIL_FROM + 8, -56, 0, 56, RAIL_TO - 8].map((x) => at([x, y + 2.5, 3])), { size: 0.4 }));
  }
  for (const x of [RAIL_FROM - 6, RAIL_TO]) {
    out.push(S(k.slabOf({ x, y: RAIL_Y[0] - 4, w: 6, d: RAIL_Y[1] - RAIL_Y[0] + 13, r: 1.2 }, 0, 8, P, 3, 0.5), { tone: "mid" }));
    out.push(D([at([x + 3, RAIL_Y[0], 8]), at([x + 3, RAIL_Y[1] + 5, 8])], { size: 0.45 }));
  }
  return out.join("");
}

function inbox() {
  const out = [];
  // Two posts carry a hopper above the first station; the slip drops from its mouth.
  for (const [x, y] of byDepth([[INBOX.x + 4, INBOX.y + 4], [INBOX.x + INBOX.w - 4, INBOX.y + 4]])) {
    out.push(S(k.cylinder(x, y, 3.2, 0, 1.5, P, 20), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 2, 1.5, INBOX_Z - 1.5, P, 16), { tone: "mid", crease: "none" }));
  }
  out.push(S(k.slabOf(INBOX, INBOX_Z, 14, P, 4, 0.6), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(INBOX, 3), INBOX_Z + 14, P, 4), { tone: "faint" }));
  // The slot, and an arm reaching over the rail to the drop point.
  const arm = { x: -118, y: INBOX.y + INBOX.d - 2, w: 12, d: 46, r: 1.5 };
  out.push(S(k.slabOf(arm, INBOX_Z + 4, 5, P, 3, 0.4), { tone: "mid" }));
  const mouth = { x: -120, y: -10, w: 16, d: 20, r: 2 };
  out.push(S(k.slabOf(mouth, INBOX_Z - 2, 7, P, 4, 0.5), { tone: "mid" }));
  out.push(L(k.planOutline({ x: -118, y: -5, w: 12, d: 10, r: 1 }, INBOX_Z + 5, P, 3), { tone: "lo" }));
  out.push(D([at([arm.x + 6, arm.y + 4, INBOX_Z + 9]), at([arm.x + 6, arm.y + arm.d - 6, INBOX_Z + 9])], { size: 0.45 }));
  out.push(k.faceTextSvg(k.topMatrix([INBOX.x + 5, INBOX.y + 12], INBOX_Z + 14, P), "IN", { size: 5, tone: "lo" }));
  return out.join("");
}

function cabinet() {
  const out = [];
  out.push(S(k.slabOf(CAB, 0, CAB_H, P, 4, 0.8), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(CAB, 3), CAB_H, P, 4), { tone: "faint" }));
  // The lower drawer stays shut: a front panel, a handle and a card holder.
  const front = CAB.y + CAB.d;
  const lower = { x: CAB.x + 4, y: front, w: CAB.w - 8, d: 1.4, r: 0.4 };
  out.push(S(k.slabOf(lower, 8, 14, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(k.slabOf({ x: CAB.x + 18, y: front + 1.4, w: 12, d: 2.4, r: 0.8 }, 12, 2.6, P, 2), { tone: "hi", crease: "none" }));
  out.push(L(k.planOutline({ x: CAB.x + 20, y: front + 1.4, w: 8, d: 0.1, r: 0 }, 18, P, 1), { tone: "lo" }));
  out.push(D([at([CAB.x + 6, front + 1.4, 20]), at([CAB.x + CAB.w - 6, front + 1.4, 20])], { size: 0.4 }));
  return out.join("");
}

// The upper drawer's front panel, built shut (flush with the cabinet) and moved out along y.
// The drawer box behind it is rebuilt each frame from how far it is out: only the part
// outside the cabinet is ever drawn, so nothing shows through the cabinet.
function drawerFront() {
  const out = [];
  out.push(S(k.slabOf({ x: DRAWER.x - 1, y: FRONT, w: DRAWER.w + 2, d: 1.6, r: 0.4 }, DRAWER_Z - 1, DRAWER_H + 2, P, 2, 0.3), { tone: "mid" }));
  out.push(S(k.slabOf({ x: DRAWER.x + 14, y: FRONT + 1.6, w: 12, d: 2.4, r: 0.8 }, DRAWER_Z + 4, 2.6, P, 2), { tone: "hi", crease: "none" }));
  out.push(L(k.planOutline({ x: DRAWER.x + 16, y: FRONT + 1.6, w: 8, d: 0.1, r: 0 }, DRAWER_Z + 10, P, 1), { tone: "lo" }));
  out.push(D([at([DRAWER.x + 3, FRONT + 1.6, DRAWER_Z + 9]), at([DRAWER.x + DRAWER.w - 3, FRONT + 1.6, DRAWER_Z + 9])], { size: 0.4 }));
  return out.join("");
}
function drawerBox(out) {
  if (out < 0.3) return "";
  const plan = { x: DRAWER.x, y: FRONT, w: DRAWER.w, d: out, r: 0 };
  return S(k.slabOf(plan, DRAWER_Z, DRAWER_H, P, 1, 0.3), { tone: "mid" }) + L(k.lineOnTop([DRAWER.x + 1.6, FRONT], [DRAWER.x + 1.6, FRONT + out], DRAWER_Z + DRAWER_H, P) + k.lineOnTop([DRAWER.x + DRAWER.w - 1.6, FRONT], [DRAWER.x + DRAWER.w - 1.6, FRONT + out], DRAWER_Z + DRAWER_H, P), { tone: "lo" });
}

// Index cards standing in the drawer, seen once it is out; the recalled ones lift, and are the lit parts.
function card(x, index) {
  const plan = { x, y: FRONT + 1.5 - TRAVEL, w: 1.4, d: TRAVEL - 3, r: 0.2 };
  const lit = RECALLED.includes(index);
  return S(k.slabOf(plan, DRAWER_Z + 2, DRAWER_H + 3, P, 2), { tone: lit ? "hi" : "lo", lit, crease: "none" });
}

function bridgeBack() {
  const [x, y] = BRIDGE_POSTS[0];
  return S(k.cylinder(x, y, 3.6, 0, 2, P, 24), { tone: "lo" }) + S(k.slabOf({ x: x - 3, y: y - 3, w: 6, d: 6, r: 1 }, 2, BEAM_Z - 2, P, 2, 0.4), { tone: "mid" });
}

function bridgeFront() {
  const [x, y] = BRIDGE_POSTS[1];
  const out = [S(k.cylinder(x, y, 3.6, 0, 2, P, 24), { tone: "lo" }), S(k.slabOf({ x: x - 3, y: y - 3, w: 6, d: 6, r: 1 }, 2, BEAM_Z - 2, P, 2, 0.4), { tone: "mid" })];
  const beam = { x: -7, y: -45, w: 6, d: 86, r: 1 };
  out.push(S(k.slabOf(beam, BEAM_Z, 6, P, 2, 0.5), { tone: "mid" }));
  out.push(L(k.lineOnTop([-4, -40], [-4, 36], BEAM_Z + 6, P), { tone: "faint" }));
  out.push(D([at([-4, -42, BEAM_Z + 6]), at([-4, 38, BEAM_Z + 6])], { size: 0.45 }));
  // A cable from the beam end down the front post to a terminal on the bench.
  out.push(k.wireSvg(at([-1, 41, BEAM_Z + 2]), at([3, 41, 0.5]), { tone: "lo", via: [at([0, 42, BEAM_Z - 10]), at([2, 42, 4])] }));
  return out.join("");
}

// The read head rides the beam; built at y = 0 and moved along y as it scans.
function head() {
  const out = [];
  out.push(S(k.slabOf({ x: -9, y: -6, w: 10, d: 12, r: 1.5 }, BEAM_Z - 4, 14, P, 3, 0.5), { tone: "mid" }));
  out.push(S(k.cylinder(-4, 0, 2.6, BEAM_Z - 14, 10, P, 20), { tone: "mid" }));
  out.push(S(k.cylinder(-4, 0, 3.4, BEAM_Z - 16, 2, P, 24), { tone: "hi", lit: true }));
  out.push(S(k.cylinder(-4, 4.5, 1.8, BEAM_Z + 10, 3, P, 18), { tone: "mid" }));
  out.push(L(k.knurl(-4, 4.5, 1.8, BEAM_Z + 10, BEAM_Z + 13, 14, P), { tone: "lo" }));
  return out.join("");
}

function beamOfLight() {
  // The lamp's light on the slip, as a dotted line down to it.
  return L(k.segment([-4, 0, BEAM_Z - 16], [-4, 0, CAR_TOP + SLIP_H + 0.4], P), { tone: "lit", dotted: true });
}

function pressFrame() {
  const out = [];
  out.push(S(k.slabOf(PRESS, 0, 6, P, 4, 0.6), { tone: "mid" }));
  out.push(S(k.slabOf({ x: PRESS.x + 7, y: PRESS.y + 5, w: 10, d: 10, r: 1.5 }, 6, PRESS_TOP - 6, P, 3, 0.5), { tone: "mid" }));
  out.push(D(k.corners(PRESS, 3).map(([x, y]) => at([x, y, 6])), { size: 0.45 }));
  const arm = { x: PRESS.x + 6, y: PRESS.y + 5, w: 12, d: 66, r: 2 };
  out.push(S(k.slabOf(arm, PRESS_TOP - 10, 10, P, 3, 0.6), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(arm, 2.5), PRESS_TOP, P, 3), { tone: "faint" }));
  // The guide the plunger slides through.
  out.push(S(k.cylinder(STAMP[0], STAMP[1], 5.2, PRESS_TOP - 14, 4, P, 28), { tone: "mid" }));
  // The lever's knob on top.
  out.push(S(k.cylinder(STAMP[0] + 3, STAMP[1] - 20, 2.6, PRESS_TOP, 6, P, 20), { tone: "mid" }));
  out.push(S(k.cylinder(STAMP[0] + 3, STAMP[1] - 20, 3.6, PRESS_TOP + 6, 3, P, 24), { tone: "hi" }));
  out.push(L(k.knurl(STAMP[0] + 3, STAMP[1] - 20, 3.6, PRESS_TOP + 6, PRESS_TOP + 9, 20, P), { tone: "lo" }));
  return out.join("");
}

// The plunger and stamp, built raised and moved down along z to stamp.
const STAMP_REST = 30;
function stamp() {
  const [x, y] = STAMP;
  const out = [];
  out.push(S(k.cylinder(x, y, 1.8, STAMP_REST + 6, PRESS_TOP - 14 - STAMP_REST - 6 + 4, P, 16), { tone: "hi", crease: "none" }));
  out.push(S(k.cylinder(x, y, 6.5, STAMP_REST + 3, 3, P, 32, 0.5), { tone: "mid" }));
  out.push(S(k.cylinder(x, y, 5.5, STAMP_REST, 3, P, 32), { tone: "hi", lit: true }));
  return out.join("");
}

function stampSpring() {
  // A coil around the plunger, between the stamp's collar and the guide.
  const [x, y] = STAMP;
  const turns = 6;
  const pts = [];
  for (let i = 0; i <= turns * 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const z = STAMP_REST + 6 + ((PRESS_TOP - 14 - STAMP_REST - 6) * i) / (turns * 18);
    pts.push(at([x + 3.4 * Math.cos(a), y + 3.4 * Math.sin(a), z]));
  }
  return pts;
}

function dial() {
  const out = [];
  const [x, y] = DIAL;
  out.push(S(k.cylinder(x, y, 6, 0, 2, P, 28), { tone: "lo" }));
  out.push(S(k.cylinder(x, y, 2.6, 2, DIAL_Z - 2, P, 20), { tone: "mid", crease: "none" }));
  out.push(L(k.sideArc(x, y, 2.6, 18, P, 12), { tone: "lo" }));
  out.push(S(k.cylinder(x, y, DIAL_R, DIAL_Z, DIAL_H, P, 64, 0.8), { tone: "hi", crease: "lo" }));
  out.push(L(k.knurl(x, y, DIAL_R, DIAL_TOP - 3, DIAL_TOP, 72, P, 0.3), { tone: "lo" }));
  out.push(L(k.ring(x, y, DIAL_R - 2, DIAL_TOP, P, 64), { tone: "lo" }));
  const ticks = k.radialTicks(x, y, DIAL_R - 2.6, 32, 4, DIAL_TOP, [1.2, 2.6], P);
  out.push(L(ticks.minor, { tone: "lo" }), L(ticks.major, { tone: "mid" }));
  out.push(L(k.ring(x, y, 1.4, DIAL_TOP, P, 16), { tone: "mid" }));
  out.push(k.faceTextSvg(k.topMatrix([x, y + 7], DIAL_TOP, P), "+1", { size: 2.4, tone: "lo", anchor: "middle" }));
  return out.join("");
}

const needleAt = (credit) => {
  const angle = credit * Math.PI * 2;
  const [x, y] = DIAL;
  return k.lineOnTop([x - Math.sin(angle) * 3, y + Math.cos(angle) * 3], [x + Math.sin(angle) * (DIAL_R - 4), y - Math.cos(angle) * (DIAL_R - 4)], DIAL_TOP + 0.2, P);
};

function carriage() {
  const out = [halo(k.haloOf(k.insetPlan(CAR, 3), CAR_Z, 0.1, P), 6)];
  // Four bushings on the rails, then the deck.
  for (const [x, y] of byDepth([[-11, RAIL_Y[0] + 2.5], [11, RAIL_Y[0] + 2.5], [-11, RAIL_Y[1] + 2.5], [11, RAIL_Y[1] + 2.5]])) {
    out.push(S(k.cylinder(x, y, 3.2, 3, 2.4, P, 20), { tone: "lo" }));
  }
  out.push(S(k.slabOf(CAR, CAR_Z + 2, CAR_TOP - CAR_Z - 2, P, 5, 0.6), { tone: "mid" }));
  out.push(D([-12, 12].flatMap((x) => [at([x, CAR.y + 2.5, CAR_TOP]), at([x, CAR.y + CAR.d - 2.5, CAR_TOP])]), { size: 0.4, tone: "lo" }));
  // Two clips that hold the slip.
  for (const x of [-14.5, 12.5]) out.push(S(k.slabOf({ x, y: -3, w: 2, d: 6, r: 0.5 }, CAR_TOP, 2, P, 2), { tone: "mid", crease: "none" }));
  // A pull handle at the front.
  const handle = [CAR.x + CAR.w - 8, CAR.y + CAR.d + 3];
  out.push(S(k.slabOf({ x: handle[0] - 2, y: CAR.y + CAR.d - 1, w: 4, d: 4, r: 1 }, CAR_Z + 2, 3, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(k.cylinder(handle[0], handle[1] + 1, 2.8, CAR_Z + 1, 5, P, 20), { tone: "mid" }));
  out.push(L(k.knurl(handle[0], handle[1] + 1, 2.8, CAR_Z + 1, CAR_Z + 6, 16, P), { tone: "lo" }));
  return out.join("");
}

// The slip itself: the message. Printed lines, and a stamp mark that appears once stamped.
function slip() {
  const out = [S(k.slabOf(SLIP, CAR_TOP, SLIP_H, P, 2), { tone: "hi", lit: true, crease: "none" })];
  const top = CAR_TOP + SLIP_H;
  [-11, -7, -3].forEach((dy, i) => out.push(L(k.lineOnTop([SLIP.x + 4, dy], [SLIP.x + (i === 2 ? 13 : 20), dy], top, P), { tone: "mid", free: "end" })));
  return out.join("");
}
function mark() {
  const top = CAR_TOP + SLIP_H + 0.05;
  return L(k.ring(0, 8, 5.4, top, P, 32), { tone: "hi" }) + L(k.lineOnTop([-2.6, 8.2], [-0.6, 10.4], top, P) + k.lineOnTop([-0.6, 10.4], [3, 5.6], top, P), { tone: "hi" });
}

const springPath = k.pathOf(stampSpring());
const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "A sorting desk on a bench. A carriage carries a paper slip along two rails past five stations: an inbox where the slip drops in, a card index whose drawer slides out and lifts the cards ox recalls, a reading bridge whose head scans the slip, a stamp press that stamps it, and a dial whose needle moves one credit when the result comes back.",
  body: [
    bench(),
    inbox(),
    cabinet(),
    pressFrame(),
    bridgeBack(),
    rails(),
    `<g data-part="drawerbox"></g>`,
    `<g data-part="cards" style="opacity:0">${CARDS.map((x, i) => `<g data-card="${i}">${card(x, i)}</g>`).join("")}</g>`,
    `<g data-part="drawer">${drawerFront()}</g>`,
    `<g data-part="carriage" transform="${k.translateAlong(P, [STATIONS[0], 0, 0])}">${carriage()}<g data-part="slip">${slip()}<g data-part="mark" style="opacity:0">${mark()}</g></g></g>`,
    `<g data-part="light" style="opacity:0">${beamOfLight()}</g>`,
    `<g data-part="head">${head()}</g>`,
    bridgeFront(),
    `<path class="iso-line" data-tone="mid" data-part="spring" d="${springPath}"/>`,
    `<g data-part="stamp">${stamp()}</g>`,
    dial(),
    `<path data-part="needle" class="iso-line" data-tone="lit" data-free="start" d="${needleAt(0)}" style="stroke-width:1.1"/>`,
  ],
});

const live = `
(function () {
const P = ${JSON.stringify(P)};
const STATIONS = ${JSON.stringify(STATIONS)};
const DIAL = ${JSON.stringify(DIAL)}, DIAL_R = ${DIAL_R}, DIAL_TOP = ${DIAL_TOP}, STEP = ${CREDIT_STEP};
const STAMP = ${JSON.stringify(STAMP)}, STAMP_REST = ${STAMP_REST}, PRESS_TOP = ${PRESS_TOP}, CAR_TOP = ${CAR_TOP};
const stage = document.querySelector(".rig .iso-stage");
if (!stage) return;
const svg = stage.querySelector("svg");
const q = (name) => svg.querySelector('[data-part="' + name + '"]');
const DRAWER = ${JSON.stringify(DRAWER)}, FRONT = ${FRONT}, TRAVEL = ${TRAVEL}, DRAWER_Z = ${DRAWER_Z}, DRAWER_H = ${DRAWER_H};
const drawerBox = ${drawerBox.toString().replace(/k\.(slabOf|lineOnTop)/g, "$1").replace(/\bS\(/g, "solidSvg(").replace(/\bL\(/g, "lineSvg(")};
const parts = { box: q("drawerbox"), cardset: q("cards"), carriage: q("carriage"), slip: q("slip"), mark: q("mark"), drawer: q("drawer"), head: q("head"), light: q("light"), stamp: q("stamp"), spring: q("spring"), needle: q("needle") };
const cards = Array.prototype.slice.call(svg.querySelectorAll("[data-card]"));
const RECALLED = ${JSON.stringify(RECALLED)};
const readout = document.querySelector(".rig [data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const SAYS = ["message in", "recalled 4 notes", "reading src/cron.ts", "stamped: dply#141", "merged as is · +1 credit"];
const needleAt = ${needleAt.toString().replace(/k\.lineOnTop/g, "lineOnTop")};
const springAt = (drop) => {
  const pts = [];
  for (let i = 0; i <= 108; i++) {
    const a = (i / 18) * Math.PI * 2;
    const from = STAMP_REST + 6 - drop, to = PRESS_TOP - 14;
    pts.push(iso([STAMP[0] + 3.4 * Math.cos(a), STAMP[1] + 3.4 * Math.sin(a), from + ((to - from) * i) / 108], P));
  }
  return pathOf(pts);
};
const s = { x: STATIONS[0], drop: 1, drawer: 0, lift: 0, scan: 0, light: 0, stamp: 0, mark: 0, credit: 0, show: 1 };
const want = Object.assign({}, s, { drop: 0 });
let station = 0, arrived = 0, credits = 0, frame = 0, last = 0, clock = 0, visible = false, touring = true, idle = 0;
const listeners = [];
function setStation(i, fromUser) {
  if (i === 0 && station !== 0) { s.show = 0; s.drop = 1; s.mark = 0; want.mark = 0; }
  station = i; arrived = 0;
  if (fromUser) { touring = false; clearTimeout(idle); idle = setTimeout(function () { touring = !still.matches; clock = 0; run(); }, 9000); }
  listeners.forEach(function (fn) { fn(i); });
  run();
}
// Writes a value only when it differs from the last one written there.
const wrote = new Map();
const put = (el, name, value) => {
  let was = wrote.get(el);
  if (!was) wrote.set(el, (was = {}));
  if (was[name] === value) return;
  was[name] = value;
  if (name === "opacity") el.style.opacity = value; else if (name === "text") el.textContent = value; else if (name === "html") el.innerHTML = value; else el.setAttribute(name, value);
};
let drew = {};
const moved = (key) => (drew[key] === s[key] ? false : ((drew[key] = s[key]), true));
function draw() {
  if (moved("x")) put(parts.carriage, "transform", translateAlong(P, [s.x, 0, 0]));
  if (moved("drop")) put(parts.slip, "transform", translateAlong(P, [0, 0, s.drop * 48]));
  put(parts.slip, "opacity", s.show.toFixed(3));
  put(parts.mark, "opacity", s.mark.toFixed(3));
  if (moved("drawer")) {
    const out = s.drawer * TRAVEL, slide = translateAlong(P, [0, out, 0]);
    put(parts.drawer, "transform", slide);
    put(parts.box, "html", drawerBox(out));
    put(parts.cardset, "transform", slide);
    put(parts.cardset, "opacity", Math.max(0, Math.min(1, (s.drawer - 0.75) * 4)).toFixed(3));
  }
  if (moved("lift")) cards.forEach(function (c, i) { if (RECALLED.indexOf(i) >= 0) put(c, "transform", translateAlong(P, [0, 0, s.lift * 7])); });
  if (moved("scan")) {
    const scan = translateAlong(P, [0, s.scan, 0]);
    put(parts.head, "transform", scan);
    put(parts.light, "transform", scan);
  }
  put(parts.light, "opacity", s.light.toFixed(3));
  if (moved("stamp")) {
    const drop = s.stamp * (STAMP_REST - CAR_TOP - 1.4);
    put(parts.stamp, "transform", translateAlong(P, [0, 0, -drop]));
    put(parts.spring, "d", springAt(drop));
  }
  if (moved("credit")) put(parts.needle, "d", needleAt(s.credit * STEP));
  if (readout) put(readout, "text", SAYS[station] + (station === 4 ? " · total " + credits : ""));
}
const ease = (key, tau, dt) => { s[key] += (want[key] - s[key]) * (1 - Math.exp(-dt / tau)); if (Math.abs(want[key] - s[key]) < 0.002) s[key] = want[key]; };
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  if (touring) { clock += dt; if (clock > 2.6) { clock = 0; setStation((station + 1) % STATIONS.length); } }
  want.x = STATIONS[station];
  ease("x", 0.3, dt);
  const here = Math.abs(s.x - want.x) < 0.6;
  if (here) arrived += dt;
  // What each station does once the carriage is there; everything else rests.
  want.drop = station === 0 && s.show < 1 ? 1 : 0;
  if (station === 0) { s.show = Math.min(1, s.show + dt * 2.5); }
  want.drawer = station === 1 && here ? 1 : 0;
  want.lift = station === 1 && arrived > 0.35 ? 1 : 0;
  want.light = station === 2 && here ? 1 : 0;
  want.scan = station === 2 && here ? Math.sin(arrived * 2.4) * 11 : 0;
  want.stamp = station === 3 && arrived > 0.2 && arrived < 0.75 ? 1 : 0;
  if (station === 3 && arrived > 0.5) want.mark = 1;
  if (station === 4 && here && arrived > 0.2 && arrived - dt <= 0.2) { credits += 1; want.credit = credits; }
  ease("drop", 0.12, dt); ease("drawer", 0.18, dt); ease("lift", 0.14, dt); ease("light", 0.15, dt);
  ease("scan", 0.08, dt); ease("stamp", 0.07, dt); ease("mark", 0.12, dt); ease("credit", 0.25, dt);
  if (still.matches) Object.keys(want).forEach(function (key) { s[key] = want[key]; });
  draw();
  const settled = !touring && arrived > 1.5 && station !== 2;
  frame = visible && !settled ? requestAnimationFrame(tick) : 0;
}
function run() { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } }
new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "80px 0px" }).observe(stage);
if (still.matches) touring = false;
stage.addEventListener("keydown", function (event) {
  let to = null;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") to = Math.min(STATIONS.length - 1, station + 1);
  if (event.key === "ArrowLeft" || event.key === "ArrowUp") to = Math.max(0, station - 1);
  if (to === null) return;
  event.preventDefault();
  setStation(to, true);
});
stage.addEventListener("click", function (event) {
  const box = svg.getBoundingClientRect();
  const share = (event.clientX - box.left) / box.width;
  setStation(Math.max(0, Math.min(STATIONS.length - 1, Math.round(share * 6 - 1))), true);
});
draw();
window.oxRig = { go: function (i) { setStation(i, true); }, onStation: function (fn) { listeners.push(fn); } };
})();
`;

const plate = k.plateHtml({
  fig: "Fig 1",
  title: "One task",
  hint: "Click a station · arrow keys",
  readout: "message in",
  caption: "",
  body: `<div class="iso-stage" tabindex="0" role="group" aria-label="The sorting desk. Arrow keys move the carriage from station to station.">${svg}</div>`,
});

// The page keeps an empty slot between its markers; the figure itself ships
// inside rig.js, which the page loads only when the section comes near. It is
// most of the page's weight and all of it below the fold.
const page = join(SITE, "index.html");
const html = readFileSync(page, "utf8");
const start = "<!-- rig:start -->";
const end = "<!-- rig:end -->";
if (!html.includes(start) || !html.includes(end)) throw new Error("index.html has no rig markers");
writeFileSync(page, html.slice(0, html.indexOf(start) + start.length) + '<div class="rig-slot"></div>' + html.slice(html.indexOf(end)));
const kit = readFileSync(join(HERE, "kit", "iso-kit.mjs"), "utf8").replace(/^export /gm, "");
const fill = `var slot = document.querySelector(".rig-slot");\nif (slot && !slot.firstChild) slot.innerHTML = ${JSON.stringify(plate)};\n`;
writeFileSync(join(SITE, "rig.js"), `/* Built by site/rig/build.mjs from the Anatomy kit (MIT, see site/rig/kit/LICENSE). Do not edit. */\n(function () {\n${fill}${kit}\n${live}\n})();\n`);
writeFileSync(join(SITE, "rig.css"), k.ISO_CSS);
console.log("wrote the rig slot into index.html, and the figure into rig.js and rig.css");
