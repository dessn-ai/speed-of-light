// Deploying a new speed of light to the Sun, then rolling it back.
// Photons keep the speed they left with. Everything on screen follows from that.
import { render, text, width, glow, disc, ease, between, clamp, C, BLOOD, AU, ink, paper, dim, faint, blood, sun } from "./lib.mjs";

const W = 1080, H = 1080, L = 82, R = 998;
const SUN = 150, EARTH = 930, BEAM = 400;
const slow = AU / C, fast = AU / BLOOD;
const rollback = 600;
const RATE = 80; // seconds of Sun per second of video
const from = -50, until = 1180;
const seconds = (until - from) / RATE + 3;

const isNew = (left) => left >= 0 && left < rollback;
const flightOf = (left) => (isNew(left) ? fast : slow);

// Sunlight on Earth at time s, by version, in suns.
const received = (s) => ({ old: s - slow < 0 || s - slow >= rollback ? 1 : 0, new: s - fast >= 0 && s - fast < rollback ? 1 : 0 });
const steps = [0, fast, slow, rollback, rollback + fast, rollback + slow];

const log = [
  [-Infinity, "Production is on c."],
  [0, "Deploying Blood."],
  [fast, "Both versions are live. Two suns."],
  [slow, "Rollout complete."],
  [rollback, "On-call sees the alert. Rolls back."],
  [rollback + fast, "No sun."],
  [rollback + slow, "Rollback complete."],
];

const every = 6; // seconds between photons
const photons = [];
for (let i = 0, left = from - 520; left < until; left += every, i++) {
  // Golden-ratio rows: even coverage of the beam, no visible pattern.
  photons.push({ left, row: ((i * 0.61803) % 1) * 2 - 1 });
}

const clock = (s) => {
  const a = Math.abs(s);
  return `T${s < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(Math.floor(a % 60)).padStart(2, "0")}`;
};

function draw(g, t) {
  const s = Math.min(from + t * RATE, until);
  const end = ease(between(t, (until - from) / RATE + 0.1, (until - from) / RATE + 0.6));
  g.save();
  g.globalAlpha = 1 - end;

  text(g, "Deploying a faster speed of light", L, 112, 46, { weight: "Bold" });
  text(g, "Photons keep the version they shipped with.", L, 158, 27, { color: dim });

  // The Sun, in whichever version is live.
  const live = isNew(s) ? blood : sun;
  glow(g, SUN, BEAM, 190, live, 0.55);
  disc(g, SUN, BEAM, 66, live);

  for (const { left, row } of photons) {
    const f = (s - left) / flightOf(left);
    if (f <= 0 || f >= 1) continue;
    const x = SUN + 60 + (EARTH - SUN - 110) * f;
    const y = BEAM + row * (56 - 12 * f);
    const color = isNew(left) ? blood : sun;
    const tail = isNew(left) ? 30 : 15;
    g.save();
    g.globalAlpha *= 0.45;
    g.fillStyle = color;
    g.fillRect(x - tail, y - 1.5, tail, 3);
    g.restore();
    disc(g, x, y, 5, color);
  }

  // Earth, lit by whatever arrives.
  const now = received(s);
  const light = now.old + now.new;
  disc(g, EARTH, BEAM, 50, "#131a24");
  if (light > 0) {
    glow(g, EARTH - 14, BEAM, light === 2 ? 150 : 90, light === 2 ? "#ffffff" : "#6fa8e8", light === 2 ? 0.6 : 0.3);
    disc(g, EARTH, BEAM, 50, light === 2 ? "#e9f3ff" : "#4f8fd6");
  }
  text(g, "Sun", SUN, BEAM + 122, 25, { color: dim, align: "center" });
  text(g, "Earth", EARTH, BEAM + 122, 25, { color: dim, align: "center" });

  // Deploy log.
  const line = log.findLast(([at]) => s >= at)[1];
  const alarm = line === "No sun.";
  text(g, clock(s), L, 634, 36, { weight: "Bold", color: dim });
  text(g, line, L + 178, 634, 31, { weight: "Bold", color: alarm ? blood : paper });

  // Sunlight on Earth.
  const top = 742, floor = 962;
  const X = (at) => Math.round(L + ((at - from) / (until - from)) * (R - L));
  const Y = (suns) => floor - (suns / 2) * (floor - top);
  text(g, "Sunlight on Earth", L, 708, 25, { color: dim });
  text(g, `${light * 100}%`, R, 712, 46, { weight: "Bold", align: "right", color: light === 1 ? paper : blood });
  for (const suns of [0, 1, 2]) {
    g.fillStyle = faint;
    g.fillRect(L, Y(suns) - 1, R - L, 2);
  }
  const edges = [from, ...steps, until];
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i], b = Math.min(edges[i + 1], s);
    if (b <= a) break;
    const r = received((edges[i] + edges[i + 1]) / 2);
    g.fillStyle = sun;
    if (r.old) g.fillRect(X(a), Y(1), X(b) - X(a), floor - Y(1));
    g.fillStyle = blood;
    if (r.new) g.fillRect(X(a), Y(r.old + 1), X(b) - X(a), Y(r.old) - Y(r.old + 1));
  }
  const mark = (at, label) => {
    if (s < at) return;
    g.fillStyle = paper;
    g.fillRect(X(at) - 1.5, floor, 3, 16);
    text(g, label, X(at), floor + 44, 23, { color: dim, align: "center" });
  };
  mark(0, "deploy");
  mark(rollback, "rollback");
  // Counts beside the leading edge while it runs, then settles in the middle.
  const span = (a, b, suns, color) => {
    if (s < a) return;
    const label = `${Math.min(s - a, b - a).toFixed(1)} s`;
    const y = Y(suns) + (floor - Y(1)) / 2 + 10;
    if (s < b && suns === 2) text(g, label, X(s) + 16, y, 29, { weight: "Bold", color: blood });
    else text(g, label, (X(a) + X(b)) / 2, y, 29, { weight: "Bold", align: "center", color });
  };
  span(fast, slow, 2, ink);
  span(rollback + fast, rollback + slow, 1, blood);
  g.restore();

  if (end > 0) {
    g.save();
    g.globalAlpha = end;
    text(g, "never roll back", L, 500, 84, { weight: "Bold" });
    text(g, "the sun.", L, 604, 84, { weight: "Bold", color: sun });
    text(g, "github.com/dessn-ai/speed-of-light", L, 1010, 30, { color: dim });
    g.restore();
  }
}

const at = (s) => (s - from) / RATE;
const notes = [
  { at: at(0), hz: 523.25, gain: 0.25, decay: 3 },
  { at: at(fast), hz: 261.63, gain: 0.25, decay: 1.2 },
  { at: at(fast), hz: 523.25, gain: 0.25, decay: 1.2 },
  { at: at(slow), hz: 523.25, gain: 0.25, decay: 3 },
  { at: at(rollback), hz: 261.63, gain: 0.25, decay: 3 },
  { at: at(rollback + slow), hz: 261.63, gain: 0.3, decay: 1.5 },
];

await render({ out: process.env.OUT ?? "deploy", w: W, h: H, seconds, draw, notes });
