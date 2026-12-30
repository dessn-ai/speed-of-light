import * as G from './gl.js';
import { makeSky } from './sky.js';
import * as S from './shaders.js';
import * as Land from './land.js';
import { random } from './noise.js';
import { CAR, WALL, SPOTS, BENCH, pole } from './props.js';
import { smooth, mix, clamp } from './gl.js';
import { BEAM_FRAG, BEAM_OVER, lamps, onDuty, glowing } from './beam.js';
import { SEEN, aberrate } from './relativity.js';
import { unfold } from './parcel.js';
import { stretch, roadside } from './slow.js';
import * as F from './firework.js';
import { makePhone } from './phone.js';
import { makeDial } from './clock.js';
import { makeGlasses } from './glasses.js';


// Roughly how bright it is, so sixteen bits can hold both noon and midnight.
const moonlight = (sun, moon) => 2.4e-6 * (0.5 - 0.5 * G.dot(sun, moon)) ** 2.2;
export function daylight(u, sun, moon) {
  const day = (y) => { const el = Math.asin(y); return el > 0 ? 0.004 + 0.9 * y : 0.004 * Math.exp(el * 54.4 - Math.max(0, -el * 57.3 - 6) * 0.35); };
  return Math.max(3e-9, (day(sun[1]) + day(moon[1]) * moonlight(sun, moon)) * u.glow * (u.suns ?? 1) / (1 + 0.15 * u.sky));
}

// Some graphics chips, asked directly, say that everything is in shadow. So ask one a question we know the answer to.
// 2: it can be trusted. 1: it can't, but it can read us the depths and we'll compare them ourselves. 0: never mind.
const COMPARE = (gl) => [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]];
const PLAIN = (gl) => [[gl.TEXTURE_COMPARE_MODE, gl.NONE], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_MIN_FILTER, gl.NEAREST]];
function depthMap(gl, size, how) {
  const tex = gl.createTexture(), fbo = gl.createFramebuffer(); if (gl._bound) gl._bound.length = 0; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
  for (const [k, v] of [...how(gl), [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  return { tex, fbo, target: gl.TEXTURE_2D };
}
function trust(gl) {
  const answer = G.target(gl, G.texture(gl, 1, 1, { format: gl.RGBA8, filter: gl.NEAREST })), said = new Uint8Array(4);
  for (const [level, how, sampler, ask] of [[2, COMPARE, 'sampler2DShadow', 'vec2(texture(uAsk, vec3(0.5, 0.5, 0.25)), texture(uAsk, vec3(0.5, 0.5, 0.75)))'], [1, PLAIN, 'sampler2D', 'step(vec2(0.25, 0.75), texelFetch(uAsk, ivec2(1), 0).rr)']]) {
    const map = depthMap(gl, 4, how); gl.viewport(0, 0, 4, 4); gl.clearDepth(0.5); gl.clear(gl.DEPTH_BUFFER_BIT); gl.clearDepth(1); // halfway
    G.program(gl, G.FULLSCREEN, `uniform highp ${sampler} uAsk; out vec4 o; void main() { o = vec4(${ask}, 0, 1); }`).use().set({ uAsk: map });
    G.fill(gl, answer); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, said); if (said[0] > 200 && said[1] < 50) return level;
  }
  return 0;
}

const runWorker = (msg, fallback) => {
  if (typeof Worker === 'undefined') return Promise.resolve(fallback());
  return new Promise((resolve) => {
    try {
      const w = new Worker(new URL('./land-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { w.terminate(); resolve(e.data); };
      w.onerror = () => { w.terminate(); resolve(fallback()); };
      w.postMessage(msg);
    } catch { resolve(fallback()); }
  });
};

// Start fetches and terrain workers before WebGL2 context creation so startup work overlaps.
export function preload(base = '') {
  const parcel = (how) => Promise.all([
    fetch(`${base}parcel.json`, how).then((r) => r.ok ? r.json() : null).catch(() => null),
    fetch(`${base}parcel.bin`, { ...how, priority: 'low' }).then((r) => r.ok ? r.arrayBuffer() : null).catch(() => null),
  ]);
  // If the label is for a different parcel, one of them is from last week.
  const worldReq = parcel().then((got) => got[0] && got[1] && got[0].sent !== got[1].byteLength ? parcel({ cache: 'reload' }) : got).then(async ([json, bin]) => json && bin && [json, await runWorker({ task: 'parcel', json, bin }, () => unfold(json, bin))]).catch(() => null);
  const starsReq = fetch(`${base}stars.bin`, { priority: 'low' }).then((r) => r.ok ? r.arrayBuffer() : null).catch(() => null);
  const grassCount = matchMedia('(pointer: coarse)').matches ? 26000 : 70000;
  return {
    worldReq, starsReq,
    nearReq: runWorker({ task: 'near' }, () => Land.nearLand()),
    farReq: runWorker({ task: 'far' }, () => Land.farLand()),
    miscReq: runWorker({ task: 'misc', grassCount }, () => ({ sea: Land.sea(), blades: Land.grass(grassCount), waves: Land.waves(256, 11, 0.030) })),
  };
}

// patience: how long the coast will wait for everything that isn't the coast, in milliseconds.
export async function makeScene(gl, air, base = '', preloaded = null, patience = 700) {
  const { worldReq, starsReq, nearReq, farReq, miscReq } = preloaded ?? preload(base);

  const sky = makeSky(gl);
  const shadows = trust(gl), P = (v, f, defines = '') => G.program(gl, v, f, `#define SHADOWS ${shadows}\n${defines}`);
  const lazy = (make) => { let prog = null; return () => prog ??= make(); };
  const surface = (defines) => P(S.SURFACE_VERT, S.SURFACE_FRAG, defines), pSurface = surface(), pNear = surface('#define MADE_OF 13\n'), pFar = surface('#define MADE_OF 15\n'), pStone = surface('#define MADE_OF 7\n'), pDial = surface('#define MADE_OF 14\n');
  const pShadow = P(S.SURFACE_VERT, S.SHADOW_FRAG), pGrass = P(S.GRASS_VERT, S.GRASS_FRAG);
  const pSea = P(S.SEA_VERT, S.SEA_FRAG), pSky = P(S.SKY_VERT, S.SKY_FRAG);
  const pDown = P(G.FULLSCREEN, S.BLOOM_DOWN), pUp = P(G.FULLSCREEN, S.BLOOM_UP), pFinish = P(S.FINISH_VERT, S.FINISH_FRAG);
  const phone = makePhone(gl, P, base), dial = makeDial(gl), sunglasses = makeGlasses(gl, P, S.SURFACE_VERT, S.LIGHT);
  // Programs only needed later (dusk, deploy, bubbles, night/fast stars) compile on demand.
  const getBubble = lazy(() => P(S.BUBBLE_VERT, S.BUBBLE_FRAG));
  const getStars = lazy(() => P(S.STARS_VERT, S.STARS_FRAG));
  const getCopy = lazy(() => P(G.FULLSCREEN, 'in vec2 uv; out vec4 o; uniform sampler2D uFrom; void main() { o = texture(uFrom, uv); }'));
  const getBeam = lazy(() => P(G.FULLSCREEN, BEAM_FRAG(S.LIGHT, S.NOISE, SEEN)));
  const getStar = lazy(() => P(F.STAR_VERT(S.EYES, SEEN), F.STAR_FRAG)), getTail = lazy(() => P(F.TAIL_VERT(S.EYES, SEEN), F.TAIL_FRAG));
  const getOver = lazy(() => P(G.FULLSCREEN, BEAM_OVER));
  const getWorn = lazy(() => surface('#define WORN\n'));

  const buffer = (data, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  const attribute = (i, size, type, normalised, stride = 0, offset = 0, divisor = 0) => {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, normalised, stride, offset); if (divisor) gl.vertexAttribDivisor(i, divisor);
  };
  const vao = (f) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); return v; };

  // Bubbles are spheres, because nobody has told them otherwise.
  const ball = [], ballIndex = [], N = 28, FLOATING = 9, floating = new Float32Array(FLOATING * 4);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N * 2; i++) {
    const a = Math.PI * j / N, b = Math.PI * i / N; ball.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b));
    if (j < N && i < N * 2) { const k = j * (N * 2 + 1) + i; ballIndex.push(k, k + 1, k + N * 2 + 1, k + 1, k + N * 2 + 2, k + N * 2 + 1); }
  }
  let shells = null, floatingBuffer, lastBubbleTime = -1; const bubble = { count: ballIndex.length, vao: vao(() => { buffer(new Float32Array(ball)); attribute(0, 3, gl.FLOAT, false); floatingBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, floatingBuffer); gl.bufferData(gl.ARRAY_BUFFER, floating, gl.DYNAMIC_DRAW); attribute(1, 4, gl.FLOAT, false, 0, 0, 1); buffer(new Uint16Array(ballIndex), gl.ELEMENT_ARRAY_BUFFER); }) };
  const dice = random(4), uNoise = G.texture(gl, 256, 256, { format: gl.R8, wrap: gl.REPEAT, data: { format: gl.RED, type: gl.UNSIGNED_BYTE, pixels: new Uint8Array(65536).map(() => dice() * 256) } });

  let moonMap = G.texture(gl, 1, 1, { format: gl.RGBA8, data: { format: gl.RGBA, type: gl.UNSIGNED_BYTE, pixels: new Uint8Array([150, 150, 150, 255]) } });
  const image = new Image(); image.src = `${base}moon.jpg`;
  image.decode().then(() => {
    const t = G.texture(gl, image.width, image.height, { format: gl.RGBA8, levels: 1 });
    gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image); moonMap = t;
  }).catch(() => {});

  const [AIR, nearMesh, farMesh, misc] = await Promise.all([air, nearReq, farReq, miscReq]);
  const RAYLEIGH = AIR.slice(0, 3), HAZE = AIR[3], OZONE = AIR.slice(4); // per km, from observer.blood

  const landVao = (m) => ({ count: m.index.length, vao: vao(() => {
    buffer(m.position); attribute(0, 3, gl.FLOAT, false);
    buffer(m.normal); attribute(1, 3, gl.FLOAT, false);
    buffer(m.paint); attribute(2, 4, gl.UNSIGNED_BYTE, true);
    buffer(m.blend); attribute(3, 2, gl.FLOAT, false);
    buffer(m.index, gl.ELEMENT_ARRAY_BUFFER);
  }) });
  const near = landVao(nearMesh), far = landVao(farMesh);
  const seaMesh = misc.sea, sea = { count: seaMesh.index.length, vao: vao(() => { buffer(seaMesh.position); attribute(0, 3, gl.FLOAT, false); buffer(seaMesh.index, gl.ELEMENT_ARRAY_BUFFER); }) };
  const blades = misc.blades, grass = { count: blades.length / 8, vao: vao(() => { buffer(blades); attribute(0, 4, gl.FLOAT, false, 32, 0, 1); attribute(1, 4, gl.FLOAT, false, 32, 16, 1); }) };
  const waves = G.texture(gl, 256, 256, { wrap: gl.REPEAT, levels: 9, data: { format: gl.RGBA, type: gl.FLOAT, pixels: misc.waves } });
  // The parts of the world you only see from a moving bicycle. Fetched the first time anybody might get on one.
  let behind = null, verge = null, sent = false;
  function furnish(now) {
    if (behind || (sent && !now)) return; sent = true;
    const lay = ({ mesh, blades, size, metres }) => { if (behind) return; behind = landVao(mesh); verge = { between: stretch(metres), stride: size * 4, thick: matchMedia('(pointer: coarse)').matches ? 0.4 : 1, vao: gl.createVertexArray(), buffer: buffer(blades) }; };
    now ? lay(roadside()) : runWorker({ task: 'roadside' }, roadside).then(lay);
  }

  // Things people made. Absent until the file arrives, which on a train can be a while after the sea does.
  const parts = {}; let models = null;
  const unpack = (got) => {
    if (!got) return null; const [json, bin] = got, drawn = Promise.all([phone.load(), dial.load()]);
    const list = Object.values(json.parts ?? json); for (const p of list) parts[p.name] = p;
    const split = json.vertexBytes; models = { bin: buffer(new Uint8Array(bin, 0, split)), index: buffer(new Uint8Array(bin, split), gl.ELEMENT_ARRAY_BUFFER) };
    for (const p of list) p.indexOffset -= split;
    for (const p of list) p.vao = vao(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, models.bin); const o = p.vertexOffset;
      attribute(0, 3, gl.FLOAT, false, 24, o); attribute(1, 3, gl.BYTE, true, 24, o + 12); attribute(4, 1, gl.UNSIGNED_BYTE, true, 24, o + 15);
      attribute(2, 4, gl.UNSIGNED_BYTE, true, 24, o + 16); attribute(3, 2, gl.UNSIGNED_SHORT, true, 24, o + 20);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, models.index);
    });
    return drawn;
  };

  const rod = pole(); parts.pole = { bounds: rod.bounds, indexCount: rod.index.length, indexOffset: 0, indexType: 'uint16', vao: vao(() => {
    buffer(rod.vertices); attribute(0, 3, gl.FLOAT, false, 24, 0); attribute(1, 3, gl.BYTE, true, 24, 12); attribute(4, 1, gl.UNSIGNED_BYTE, true, 24, 15); attribute(2, 4, gl.UNSIGNED_BYTE, true, 24, 16); attribute(3, 2, gl.UNSIGNED_SHORT, true, 24, 20); buffer(rod.index, gl.ELEMENT_ARRAY_BUFFER);
  }) };

  let stars = null, brightness = [];
  const chart = (starsBin) => {
    if (!starsBin) return;
    const u8 = new Uint8Array(starsBin), count = starsBin.byteLength / 8;
    brightness = new Array(count);
    for (let i = 0; i < count; i++) brightness[i] = u8[i * 8 + 6] / 255 * 8 - 1.5;
    stars = { count, vao: vao(() => { buffer(starsBin); attribute(0, 3, gl.SHORT, true, 8, 0); attribute(1, 2, gl.UNSIGNED_BYTE, true, 8, 6); }) };
  }

  // Shadows, for one light at a time. There is one Sun. For now.
  const SHADOW = 2048, uShadow = depthMap(gl, SHADOW, shadows === 2 ? COMPARE : PLAIN), shadowFbo = uShadow.fbo;
  let shadowKey = '', shadowView = IDENTITY;

  // The picture, in real units, before anyone's eyes get involved.
  let W = 0, H = 0, ms = null, scene = null, second = null, depth = null, beam = null, bloom = [], fbos = [];
  const most = gl.getParameter(gl.MAX_SAMPLES);
  function resize(w, h) {
    if (w === W && h === H) return; W = w; H = h;
    const samples = Math.min(most, w * h > 2e6 ? 2 : 4); // small pixels need less help
    if (ms) { gl.deleteFramebuffer(ms.f); gl.deleteRenderbuffer(ms.c); gl.deleteRenderbuffer(ms.d); }
    for (const t of [scene, second, depth, beam, ...bloom, ...fbos]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    ms = { f, c, d }; second = depth = beam = null; scene = G.target(gl, G.texture(gl, w, h)); bloom = []; fbos = [];
    for (let i = 0, x = w, y = h; i < 7; i++) {
      x = Math.max(2, x >> 1); y = Math.max(2, y >> 1);
      bloom.push(G.target(gl, G.texture(gl, x, y))); fbos.push(G.target(gl, G.texture(gl, x, y)));
    }
  }

  // Somewhere to keep the beam, and something to tell it where to stop. Not needed by day.
  function dusk() {
    depth = G.texture(gl, W, H, { format: gl.DEPTH_COMPONENT24, filter: gl.NEAREST }); depth.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, depth.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    beam = G.target(gl, G.texture(gl, Math.ceil(W / 2), Math.ceil(H / 2)));
  }

  // state: { w, h, eye, forward, fov, near, sun, moon, split (0..1), time, universes: [{…physics}, {…}], props: [{part, model, only}], adapt }
  function draw(s) {
    resize(s.w, s.h);
    const [A, B] = s.universes, two = (f) => [f(A), f(B)], flat = (f) => new Float32Array([...f(A), ...f(B)]);
    const elS = Math.asin(s.sun[1]), moonE = moonlight(s.sun, s.moon);
    const pre = two((u) => 0.35 / daylight(u, s.sun, s.moon)); if (s.both) pre[0] = pre[1] = Math.min(...pre);
    let uSplit = s.split * s.w;
    const duty = s.universes.every((u) => u.suns === 0) ? 1 : onDuty(elS), close = 1 / (1 + (Math.hypot(...G.sub(s.eye, CAR.at)) / 30) ** 2);
    const away = Math.hypot(...G.sub(s.eye, CAR.at)), uAround = s.universes.map((u, i) => (s.dark ? 0.16 * close * Math.sqrt(u.headlights) * glowing(s.flicks ?? [], i, (s.clocks?.[i] ?? 0) - 2 * away / u.c) : 0) + 0.0035 * duty); // eyes don't adjust until the light gets there
    const common = {
      uBow: smooth(0.04, 0.12, s.sun[1]) * smooth(0.60, 0.50, s.sun[1]) * smooth(0.45, 0.70, s.sun[2]), // mornings only, when the Sun is behind you
      uNoise, uUp: [s.sun[1] > -0.33, s.sun[1] < 0.05 && s.moon[1] > -0.3],
      uRayleigh: flat((u) => RAYLEIGH.map((x) => x * u.sky)), uHaze: two((u) => HAZE * u.haze), uOzone: flat((u) => OZONE.map((x) => x * u.dye)),
      uSun: s.sun, uMoon: s.moon, uEye: Math.max(0.062, s.eye[1] / 1000),
      uSunE: new Float32Array([A, B].flatMap((u, i) => [1, 0.985, 0.96].map((x) => x * u.glow * (u.suns ?? 1) * pre[i]))),
      uMoonE: new Float32Array([A, B].flatMap((u, i) => [1, 0.94, 0.86].map((x) => x * moonE * u.glow * (u.suns ?? 1) * pre[i]))),
      uNight: new Float32Array([A, B].flatMap((u, i) => [0.9, 1.0, 1.15].map((x) => x * 1.7e-9 * pre[i]))),
      uCam: s.eye, uSplit, uTime: s.time, uClock: s.clocks ?? [s.time, s.time], uC: two((u) => u.c),
      uGoldEdge: two((u) => u.goldEdge), uWave: two((u) => u.wavelength), uDye: two((u) => u.dye), uSkyK: two((u) => u.sky), uLamp: two((u) => u.headlights), uPre: pre, uFade: two((u) => u.starsFade),
      uTransmittance: sky.transmittance, uSky: sky.sky, uIrradiance: sky.irradiance, uAdapt: s.adapt ?? 1, uBoth: s.both ? 1 : 0,
      uAround, ...lamps({ universes: s.universes, pre, duty, dark: s.dark, flicks: s.flicks, bangs: s.bangs, car: CAR, wall: WALL }), uGo: STILL, uSplitNdc: s.split * 2 - 1, uShift: [0, 0],
    };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    sky.update(common);

    const dominant = s.sun[1] > -0.02 ? s.sun : s.moon, centre = s.focus ?? [1, 60, -9], reach = s.reach ?? 24;
    const things = s.props.filter((p) => parts[p.part]);
    const drawPart = (prog, p) => { const m = parts[p.part]; if (p.bothSides) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); prog.set({ uModel: p.model, uOwnAO: 1, uLit: p.lit ?? 0, uKey: p.key ?? [0, 0, 0] }); gl.bindVertexArray(m.vao); const t = m.indexType === 'uint16' || m.indexType === 5123 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; gl.drawElements(gl.TRIANGLES, m.indexCount, t, m.indexOffset); };

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    const overlook = Math.hypot(s.eye[0], s.eye[1] - 61, s.eye[2]); // most of what is up there is not worth drawing from the far end of the cliff
    // Shadows only move when something does. Up close, that includes the butterfly.
    const cast = [...dominant, ...centre, reach, overlook < 100, things.length, ...s.universes.flatMap((u) => [u.carStarts, u.metre]), reach < 5 ? s.time : 0].map((x) => typeof x === 'number' ? x.toFixed(4) : x).join();
    if (cast !== shadowKey) {
      shadowKey = cast;
      const from = G.add(centre, G.scale(dominant, 80));
      shadowView = G.mul(G.ortho(reach, 80 - reach * 1.5 - 2, 80 + reach * 1.5 + 2), G.lookAt(from, G.scale(dominant, -1), Math.abs(dominant[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]));
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      pShadow.use().set({ uView: shadowView, uModel: IDENTITY, uOwnAO: 0 });
      if (overlook < 100) for (const p of things) if (!p.noShadow && !(p.only === 0 && things.some((q) => q.twin === p.part))) drawPart(pShadow, p);
      gl.disable(gl.CULL_FACE); pShadow.set({ uModel: IDENTITY }); gl.bindVertexArray(near.vao); if (overlook < 100) gl.drawElements(gl.TRIANGLES, near.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // Two depth ranges, so that a wedding ring and a mountain range can be in the same photograph.
    const look = G.lookAt(s.eye, s.forward), lens = (a, b) => G.mul(G.perspective(s.fov, s.w / s.h, a, b), look), view = lens(s.near ?? 0.25, 2600), distant = lens(2400, 160000);
    const unview = invert(view);
    // Usually one pass does both universes. If you are moving, the slow one needs its corners moved, so each gets its own.
    const seam = Math.round(uSplit), passes = s.go ? [[0, seam, STILL], [seam, s.w, s.go]] : [[0, s.w, STILL]];
    const corner = Math.atan(Math.tan(s.fov / 2) * Math.hypot(1, s.w / s.h)), ahead = G.norm(s.forward);
    // Whether a part is in view at all, for someone moving at v, and more than a pixel across.
    const inView = (p, v) => {
      const { min, max } = parts[p.part].bounds, m = p.model, mid = min.map((a, i) => (a + max[i]) / 2), at = [0, 1, 2].map((i) => m[i] * mid[0] + m[4 + i] * mid[1] + m[8 + i] * mid[2] + m[12 + i] - s.eye[i]);
      const r = Math.hypot(...max.map((a, i) => (a - min[i]) * Math.hypot(m[i * 4], m[i * 4 + 1], m[i * 4 + 2]))) / 2, d = Math.hypot(...at); if (d < r * 1.5) return true;
      return r / d > s.fov / s.h && Math.acos(clamp(G.dot(aberrate(at.map((x) => x / d), v), ahead), -1, 1)) < corner + Math.asin(r / d) * 3;
    };
    const screen = phone.uniforms(s.universes, s.hour ?? 12, s.dark, 0.148 / Math.hypot(...G.sub(s.eye, SPOTS.phone)) * s.h / (2 * Math.tan(s.fov / 2)));
    const picture = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f); gl.viewport(0, 0, s.w, s.h); gl.clear(gl.DEPTH_BUFFER_BIT);
    if (s.go) gl.enable(gl.SCISSOR_TEST);
    for (const [from, to, uGo] of passes) {
    gl.scissor(from, 0, to - from, s.h); gl.depthRange(0, 0.5);
    const world = { ...common, ...screen, ...dial.print, ...sunglasses.uniforms(s.universes, things), uHands: s.props.find((p) => p.hands)?.hands ?? [0, 0, 0, 0, 0, 0], uSplit, uGo, uView: view, uShadow, uShadowView: shadowView, uModel: IDENTITY, uOwnAO: 0, uLit: 0, uParked: [CAR.at[0], CAR.at[2], Math.cos(CAR.turn), Math.sin(CAR.turn)] };
    // Things that are only in one universe get cut off at the seam. Asking every pixel which one it is in costs a lot more.
    const edge = clamp(Math.ceil(uSplit - 0.5), 0, s.w); gl.enable(gl.SCISSOR_TEST);
    const cloth = Math.hypot(...G.sub(s.eye, BENCH.towel)) < 4 ? getWorn() : null, under = cloth && (s.still || cloth.ready()) ? cloth : null; // what the sunglasses are standing on
    for (const [program, wanted, a = from, b = to] of [[pStone, (p) => p.part === 'wall'], [phone.program, (p) => p.part === 'phone_screen'], [pDial, (p) => p.part === 'clock_face'], [pSurface, (p) => p.part !== 'wall' && p.part !== 'phone_screen' && p.part !== 'clock_face' && p.only === undefined && !(under && p.under)], [under, (p) => under && p.under], [pSurface, (p) => p.only === 0, from, Math.min(to, edge)], [pSurface, (p) => p.only === 1, Math.max(from, edge), to]]) { if (b <= a || !program) continue; gl.scissor(a, 0, b - a, s.h); program.use().set(world); for (const p of things) if (!p.glass && wanted(p) && inView(p, uGo)) drawPart(program, p); }
    if (s.go) gl.scissor(from, 0, to - from, s.h); else gl.disable(gl.SCISSOR_TEST);
    pNear.use().set(world); gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(near.vao); gl.drawElements(gl.TRIANGLES, near.count, gl.UNSIGNED_INT, 0); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(grass.vao); pGrass.use().set({ ...world, uSplitNdc: uSplit / s.w * 2 - 1 }); if (overlook < 130) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, grass.count);
    if (verge && s.riding !== undefined) { // the same few thousand blades, several times over, each moved a bit. Mostly where you're looking
      gl.bindVertexArray(verge.vao);
      for (const [from, to, times, stray] of uGo === STILL ? [[1, 7, 40, 0.6], [7, 15, 20, 0.6], [15, 32, 7, 0.5], [32, 56, 2, 0.4]] : [[-14, 0, 5, 0.5], [0, 12, 26, 0.6], [12, 32, 8, 0.5], [32, 70, 2, 0.4]]) {
        const [first, n] = verge.between(s.riding + from, s.riding + to), at = first * verge.stride; if (n <= 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, verge.buffer);
        attribute(0, 4, gl.FLOAT, false, verge.stride, at, 1); attribute(1, 4, gl.FLOAT, false, verge.stride, at + 16, 1); attribute(2, 2, gl.FLOAT, false, verge.stride, at + 32, 1);
        for (let i = 0; i < times * verge.thick; i++) { pGrass.set({ uShift: [stray * Math.sqrt(i / times), i * 2.4] }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, n); }
      }
      pGrass.set({ uShift: [0, 0] });
    }
    gl.bindVertexArray(sea.vao); pSea.use().set({ ...world, uWaves: waves }); gl.drawElements(gl.TRIANGLES, sea.count, gl.UNSIGNED_INT, 0);
    gl.depthRange(0.5, 1); pSea.set({ uView: distant }); gl.drawElements(gl.TRIANGLES, sea.count, gl.UNSIGNED_INT, 0);
    gl.enable(gl.CULL_FACE); gl.bindVertexArray(far.vao); pFar.use().set({ ...world, uView: distant }); gl.drawElements(gl.TRIANGLES, far.count, gl.UNSIGNED_INT, 0);
    if (behind && (uGo !== STILL || G.dot(ahead, [0.88, 0, 0.47]) > -0.35)) { gl.bindVertexArray(behind.vao); gl.drawElements(gl.TRIANGLES, behind.count, gl.UNSIGNED_INT, 0); }
    gl.disable(gl.CULL_FACE); gl.bindVertexArray(null);
    pSky.use().set({ ...world, uUnview: unview, uMoonMap: moonMap, uCloud: s.cloud ?? 1, uMoonUp: s.moonUp ?? [0, 1, 0] }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (stars && (s.sun[1] < 0.15 || s.go || s.universes.some((u) => (u.suns ?? 1) === 0 || u.sky < 0.10))) {
      const pStars = getStars();
      if (s.still || pStars.ready()) {
        // Stars are drawn at the brightness your eye would give them, so the exposure is undone first.
        gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(stars.vao);
        pStars.use().set({ ...common, uGo, uView: distant, uSphere: s.sphere, uPixel: s.h / 1080, uSplitNdc: uSplit / s.w * 2 - 1, uWidth: s.w, uGainless: 1 });
        gl.drawArrays(gl.POINTS, 0, stars.count);
      }
    }
    gl.depthRange(0, 0.5); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); pSurface.use().set({ uView: view });
    for (const p of things) if (p.glass && !p.tinted && inView(p, uGo)) drawPart(pSurface, p);
    for (const p of things) if (p.tinted && inView(p, uGo)) sunglasses.draw(world, (program) => drawPart(program, p));
    if (s.bubbles && overlook < 40) {
      const pBubble = getBubble();
      if (s.still || pBubble.ready()) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE); gl.bindVertexArray(bubble.vao);
        const count = Math.min(FLOATING, s.bubbles.length);
        if (lastBubbleTime !== s.time) {
          lastBubbleTime = s.time; floating.fill(0);
          for (let i = 0; i < count; i++) floating.set(s.bubbles[i], i * 4);
          gl.bindBuffer(gl.ARRAY_BUFFER, floatingBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, floating);
        }
        pBubble.use().set({ ...world, uView: view }); for (const side of [gl.FRONT, gl.BACK]) { gl.cullFace(side); gl.drawElementsInstanced(gl.TRIANGLES, bubble.count, gl.UNSIGNED_SHORT, 0, count); }
        gl.cullFace(gl.BACK);
      }
    }
    gl.depthRange(0, 1); gl.disable(gl.CULL_FACE); gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (s.bangs?.length && !s.both) fireworks();
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST);
    };
    // Every star works out for itself where it was when it was last seen.
    const fireworks = () => {
      const pStar = getStar(), pTail = getTail(); if (!s.still && (!pStar.ready() || !pTail.ready())) return;
      const sparks = shells ??= (() => { const b = buffer(F.stars()); return [0, 1].map((each) => vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, b); attribute(0, 4, gl.FLOAT, false, 0, 0, each); })); })();
      gl.enable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.depthRange(0, 0.5);
      for (const [uSide, from, to] of [[0, 0, seam], [1, seam, s.w]]) for (const b of s.bangs) {
        const uSpeed = s.universes[uSide].c, uSince = s.clocks[uSide] - b.when[uSide], late = F.away(b, s.eye) / uSpeed; if (to <= from || uSince < late || uSince > late + F.LASTS * 3) continue;
        const own = { ...common, uGo: uSide && s.go || STILL, uView: view, uFrom: b.at, uSince, uSpeed, uSide, uPush: F.pushed(uSpeed), uPixel: s.h / 1080, uRes: [s.w, s.h], ...F.line(b) }; gl.scissor(from, 0, to - from, s.h);
        pTail.use().set(own); gl.bindVertexArray(sparks[1]); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, F.COUNT.tail, F.COUNT.stars);
        pStar.use().set(own); gl.bindVertexArray(sparks[0]); gl.drawArrays(gl.POINTS, 0, F.COUNT.stars);
      }
      gl.bindVertexArray(null); gl.depthMask(true); gl.depthRange(0, 1); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    };
    const develop = (to, lit) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
      gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, s.w, s.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (lit) { if (!beam) { dusk(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); } gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, depth.fbo); gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, s.w, s.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    };
    if (s.both) { // one world, lit by two versions of the Sun at once: draw it under each and add them up
      uSplit = s.w + 1; picture(); develop(scene);
      uSplit = -1; picture(); second ??= G.target(gl, G.texture(gl, s.w, s.h)); develop(second);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); getCopy().use().set({ uFrom: second }); G.fill(gl, scene); gl.disable(gl.BLEND);
    } else { const lit = common.uLampE[0] + common.uLampE[1] > 0; picture(); develop(scene, lit); if (lit) lighthouse(); }
    function lighthouse() {
      const pBeam = getBeam(), pOver = getOver();
      if (!s.still && (!pBeam.ready() || !pOver.ready())) return;
      const uNear = s.near ?? 0.25, half = s.w / beam.w; if (s.go) gl.enable(gl.SCISSOR_TEST);
      for (const [from, to, uGo] of passes) {
        gl.scissor(Math.round(from / half), 0, Math.ceil(to / half) - Math.round(from / half), beam.h);
        pBeam.use().set({ ...common, uGo, uUnview: unview, uForward: G.norm(s.forward), uDepth: depth, uNear, uPixelAngle: 2 * Math.tan(s.fov / 2) / beam.h, uHalf: half }); G.fill(gl, beam);
      }
      gl.disable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      pOver.use().set({ uBeam: beam, uDepth: depth, uNear, uTexel: [1 / beam.w, 1 / beam.h] }); G.fill(gl, scene); gl.disable(gl.BLEND);
    }

    pDown.use(); let from_ = scene;
    bloom.forEach((b, i) => { pDown.set({ uFrom: from_, uTexel: [1 / from_.w, 1 / from_.h], uFirst: i ? 0 : 1 }); G.fill(gl, b); from_ = b; });
    pUp.use(); for (let i = bloom.length - 2; i >= 0; i--) { pUp.set({ uFrom: from_, uSame: bloom[i], uTexel: [1 / from_.w, 1 / from_.h], uSpread: 0.62 }); G.fill(gl, fbos[i]); from_ = fbos[i]; }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.w, s.h);
    pFinish.use().set({ uAround, uScene: scene, uBloom: fbos[0], uIrradiance: sky.irradiance, uPre: pre, uAdapt: s.adapt ?? 1, uSplit, uGlare: 0.045, uGain: s.gain ?? 1, uSquint: s.squint ?? 1, uBoth: s.both ? 1 : 0, uRes: [s.w, s.h], uTime: s.time });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const rest = Promise.all([worldReq.then(unpack), starsReq.then(chart)]);
  await Promise.race([rest, new Promise((enough) => { if (patience < Infinity) setTimeout(enough, patience); })]);
  return { draw, furnish, parts, rest, starsTo: (magnitude) => brightness.filter((m) => m <= magnitude).length };
}

const STILL = [0, 0, 0], IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function invert(m) {
  const a = Array.from(m), n = 4, aug = [];
  for (let r = 0; r < n; r++) { aug.push([]); for (let c = 0; c < n; c++) aug[r].push(a[c * 4 + r]); for (let c = 0; c < n; c++) aug[r].push(r === c ? 1 : 0); }
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(aug[r][i]) > Math.abs(aug[p][i])) p = r;
    [aug[i], aug[p]] = [aug[p], aug[i]]; const d = aug[i][i]; for (let c = 0; c < 2 * n; c++) aug[i][c] /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const f = aug[r][i]; for (let c = 0; c < 2 * n; c++) aug[r][c] -= f * aug[i][c]; }
  }
  const o = new Float32Array(16); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) o[c * 4 + r] = aug[r][c + n]; return o;
}
