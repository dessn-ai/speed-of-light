// The benchmark. Every dot moves at its measured time from results/moon.json.
import { readFileSync } from "node:fs";
import { render, text, width, glow, disc, ease, between, C, MOON, ink, paper, dim, faint, blood } from "./lib.mjs";

const W = 1080, H = 1080, L = 96, R = 984;
const measured = Object.fromEntries(
  JSON.parse(readFileSync(new URL("../results/moon.json", import.meta.url))).results.map((r) => {
    const runs = r.measurements.map((m) => m.time_wall_clock.value);
    return [r.name, runs.reduce((a, b) => a + b) / runs.length];
  }),
);
const note = 261.63; // middle C
const lanes = [
  ["c", "the original", note],
  ["c++", "one more than c", note],
  ["c#", "a semitone above c", note * 2 ** (1 / 12)],
  ["rust", "exceeding c is undefined behaviour", note],
  ["python", "calls c", note],
  ["blood", "we took out the π", note * Math.sqrt(Math.PI)],
].map(([name, aside, hz]) => ({ name, aside, hz, seconds: measured[name] }));

const legs = 7;
const flight = MOON / C;
const stop = legs * flight + 0.12;
const seconds = 13;

function place(t, one) {
  const leg = t / one;
  const out = Math.floor(leg) % 2 === 0;
  const f = leg % 1;
  return { x: L + (R - L) * (out ? f : 1 - f), dir: out ? 1 : -1, f };
}

function draw(g, t) {
  const running = Math.min(t, stop);
  const fade = 1 - ease(between(t, stop + 0.35, stop + 0.95));
  g.save();
  g.globalAlpha = fade;
  text(g, "Speed of light, by language", L - 14, 116, 50, { weight: "Bold" });
  text(g, "Earth to Moon. Times are one way.", L - 14, 162, 27, { color: dim });

  lanes.forEach((lane, i) => {
    const y = 262 + i * 134;
    const mine = lane.name === "blood";
    const color = mine ? blood : paper;
    text(g, lane.name, L - 14, y, 38, { weight: "Bold", color });
    text(g, lane.aside, L - 14 + width(g, lane.name, 38, "Bold") + 20, y, 24, { color: dim });
    text(g, `${lane.seconds.toFixed(2)} s`, R + 14, y, mine ? 38 : 32, { weight: "Bold", color, align: "right" });

    const ty = y + 42;
    g.fillStyle = faint;
    g.fillRect(L, ty - 1.5, R - L, 3);
    disc(g, L, ty, 15, "#4f8fd6");
    disc(g, R, ty, 9, "#b9b4ac");

    const { x, dir, f } = place(running, lane.seconds);
    const tail = Math.min((mine ? 300 : 150), f * (R - L));
    const grad = g.createLinearGradient(x - dir * tail, 0, x, 0);
    grad.addColorStop(0, color + "00");
    grad.addColorStop(1, color);
    g.fillStyle = grad;
    g.fillRect(Math.min(x, x - dir * tail), ty - 4, tail, 8);
    glow(g, x, ty, mine ? 64 : 40, color, mine ? 0.75 : 0.4);
    disc(g, x, ty, mine ? 15 : 12, color);
  });
  g.restore();

  const a = ease(between(t, stop + 0.75, stop + 1.15));
  if (a > 0) {
    g.save();
    g.globalAlpha = a;
    text(g, "turns out the", L - 14, 500, 88, { weight: "Bold" });
    const lead = "bottleneck was ";
    text(g, lead, L - 14, 606, 88, { weight: "Bold" });
    text(g, "c.", L - 14 + width(g, lead, 88, "Bold"), 606, 88, { weight: "Bold", color: blood });
    text(g, "1.77× faster in a vacuum.", L - 14, 682, 34, { color: dim });
    text(g, `${(measured.c / measured.blood).toFixed(2)}× if you include starting the universe.`, L - 14, 730, 32, { color: dim });
    text(g, "github.com/dessn-ai/speed-of-light", L - 14, 1010, 30, { color: dim });
    g.restore();
  }
}

const notes = lanes.flatMap(({ name, hz, seconds: one }) => {
  const gain = { blood: 0.2, c: 0.2, "c#": 0.12 }[name] ?? 0;
  return Array.from({ length: Math.floor(stop / one) }, (_, i) => ({ at: (i + 1) * one, hz, gain }));
});
notes.push({ at: stop + 0.75, hz: note / 2, gain: 0.35, decay: 1.6 }, { at: stop + 0.75, hz: note, gain: 0.18, decay: 1.6 });

await render({ out: process.env.OUT ?? "race", w: W, h: H, seconds, draw, notes });
