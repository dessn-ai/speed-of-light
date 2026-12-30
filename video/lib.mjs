// Shared look and plumbing for the videos. Draws each frame with canvas, pipes it to ffmpeg.
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";

export const FPS = 60;
export const C = 299_792_458;
export const BLOOD = C * Math.sqrt(Math.PI);
export const MOON = 384_400_000;
export const AU = 149_597_870_700;

export const ink = "#0b0a0a";
export const paper = "#f3ede4";
export const dim = "#8d857c";
export const faint = "#2b2725";
export const blood = "#e5203c";
export const sun = "#ffb52e";

const fonts = process.env.FONTS;
if (!fonts) throw new Error("Set FONTS to a checkout of anomalyco/openmono/fonts/OpenMono/ttf");
for (const w of ["Regular", "Medium", "Bold", "ExtraBold"]) {
  GlobalFonts.registerFromPath(`${fonts}/OpenMono-${w}.ttf`, `Mono${w}`);
}

export function text(g, s, x, y, size, { weight = "Regular", color = paper, align = "left", alpha = 1 } = {}) {
  g.save();
  g.globalAlpha *= alpha;
  g.font = `${size}px Mono${weight}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "alphabetic";
  g.fillText(s, x, y);
  g.restore();
}

export function width(g, s, size, weight = "Regular") {
  g.font = `${size}px Mono${weight}`;
  return g.measureText(s).width;
}

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const ease = (x) => 1 - (1 - clamp(x)) ** 3;
export const between = (t, a, b) => clamp((t - a) / (b - a));

export function glow(g, x, y, r, color, alpha = 1) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, color + "00");
  g.save();
  g.globalAlpha *= alpha;
  g.globalCompositeOperation = "lighter";
  g.fillStyle = grad;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}

export function disc(g, x, y, r, color, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A decaying sine for each `{ at, hz, gain }`, as 48 kHz mono WAV. */
function score(path, notes, seconds) {
  const rate = 48000;
  const n = Math.ceil(seconds * rate);
  const mix = new Float64Array(n);
  for (const { at, hz, gain = 0.3, decay = 5 } of notes) {
    for (let i = Math.floor(at * rate); i < n; i++) {
      const t = i / rate - at;
      if (t > 12 / decay) break;
      const attack = Math.min(1, t / 0.004);
      const body = Math.sin(2 * Math.PI * hz * t) + 0.25 * Math.sin(4 * Math.PI * hz * t);
      mix[i] += gain * attack * Math.exp(-decay * t) * body;
    }
  }
  const pcm = Buffer.alloc(44 + n * 2);
  pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + n * 2, 4); pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write("data", 36); pcm.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.round(32000 * Math.tanh(mix[i])), 44 + i * 2);
  writeFileSync(path, pcm);
}

/** Renders `seconds` of `draw(g, t)`. With STILL=1.5,3 set, writes PNGs at those times instead. */
export async function render({ out, w, h, seconds, draw, notes = [] }) {
  const canvas = createCanvas(w, h);
  const g = canvas.getContext("2d");
  const frame = (t) => {
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = ink;
    g.fillRect(0, 0, w, h);
    draw(g, t);
  };
  if (process.env.STILL) {
    for (const s of process.env.STILL.split(",")) {
      frame(Number(s));
      writeFileSync(`${out}-${s}.png`, canvas.toBuffer("image/png"));
    }
    return;
  }
  score(`${out}.wav`, notes, seconds);
  const ff = spawn("ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-r", String(FPS), "-i", "-",
    "-i", `${out}.wav`,
    "-vf", "scale=out_color_matrix=bt709:out_range=tv",
    "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-profile:v", "high",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", `${out}.mp4`,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < seconds * FPS; i++) {
    frame(i / FPS);
    if (!ff.stdin.write(Buffer.from(canvas.data()))) await once(ff.stdin, "drain");
  }
  ff.stdin.end();
  await once(ff, "close");
}
