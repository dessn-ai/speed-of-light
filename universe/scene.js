import * as G from './gl.js';
import { makeSky } from './sky.js';
import * as S from './shaders.js';
import * as Land from './land.js';
import { smooth, mix, clamp } from './gl.js';

// Clean air at sea level, per km (Bodhaine et al. 1999), and ozone at 25 km
const RAYLEIGH = [4.848e-3, 11.487e-3, 28.71e-3], OZONE = [0.65e-3, 1.881e-3, 0.085e-3], HAZE = 0.0135;
export const LUX = 128000;

export async function makeScene(gl, base = '') {
  const sky = makeSky(gl);
  const P = (v, f) => G.program(gl, v, f);
  const pSurface = P(S.SURFACE_VERT, S.SURFACE_FRAG), pShadow = P(S.SURFACE_VERT, S.SHADOW_FRAG), pGrass = P(S.GRASS_VERT, S.GRASS_FRAG);
  const pSea = P(S.SEA_VERT, S.SEA_FRAG), pSky = P(G.FULLSCREEN, S.SKY_FRAG), pStars = P(S.STARS_VERT, S.STARS_FRAG);
  const pDown = P(G.FULLSCREEN, S.BLOOM_DOWN), pUp = P(G.FULLSCREEN, S.BLOOM_UP), pFinish = P(S.FINISH_VERT, S.FINISH_FRAG);

  const buffer = (data, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  const attribute = (i, size, type, normalised, stride = 0, offset = 0, divisor = 0) => {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, normalised, stride, offset); if (divisor) gl.vertexAttribDivisor(i, divisor);
  };
  const vao = (f) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); return v; };

  const landVao = (m) => ({ count: m.index.length, vao: vao(() => {
    buffer(m.position); attribute(0, 3, gl.FLOAT, false);
    buffer(m.normal); attribute(1, 3, gl.FLOAT, false);
    buffer(m.paint); attribute(2, 4, gl.UNSIGNED_BYTE, true);
    buffer(m.blend); attribute(3, 2, gl.FLOAT, false);
    buffer(m.index, gl.ELEMENT_ARRAY_BUFFER);
  }) });
  const near = landVao(Land.nearLand()), far = landVao(Land.farLand());
  const seaMesh = Land.sea(), sea = { count: seaMesh.index.length, vao: vao(() => { buffer(seaMesh.position); attribute(0, 3, gl.FLOAT, false); buffer(seaMesh.index, gl.ELEMENT_ARRAY_BUFFER); }) };
  const blades = Land.grass(matchMedia('(pointer: coarse)').matches ? 26000 : 70000);
  const grass = { count: blades.length / 8, vao: vao(() => { buffer(blades); attribute(0, 4, gl.FLOAT, false, 32, 0, 1); attribute(1, 4, gl.FLOAT, false, 32, 16, 1); }) };
  const waves = G.texture(gl, 256, 256, { wrap: gl.REPEAT, levels: 9, data: { format: gl.RGBA, type: gl.FLOAT, pixels: Land.waves(256, 11, 0.030) } });

  // Things people made. Absent until the file arrives.
  const parts = {}; let models = null;
  try {
    const [json, bin] = await Promise.all([fetch(`${base}world.json`).then((r) => r.ok ? r.json() : null), fetch(`${base}world.bin`).then((r) => r.ok ? r.arrayBuffer() : null)]);
    if (json && bin) {
      const list = json.parts ?? json; for (const p of Array.isArray(list) ? list : Object.values(list)) parts[p.name] = p;
      models = vao(() => {
        buffer(bin); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer(bin, gl.ELEMENT_ARRAY_BUFFER));
      });
      models = { bin: buffer(bin), index: buffer(bin, gl.ELEMENT_ARRAY_BUFFER) };
      for (const p of Object.values(parts)) p.vao = vao(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, models.bin); const o = p.vertexOffset;
        attribute(0, 3, gl.FLOAT, false, 24, o); attribute(1, 3, gl.BYTE, true, 24, o + 12); attribute(4, 1, gl.UNSIGNED_BYTE, true, 24, o + 15);
        attribute(2, 4, gl.UNSIGNED_BYTE, true, 24, o + 16); attribute(3, 2, gl.UNSIGNED_SHORT, true, 24, o + 20);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, models.index);
      });
    }
  } catch { /* the universe is fine without a car */ }

  let stars = null, brightness = [];
  try {
    const bin = await fetch(`${base}stars.bin`).then((r) => r.ok ? r.arrayBuffer() : null);
    if (bin) brightness = Array.from(new Uint8Array(bin)).filter((_, i) => i % 8 === 6).map((m) => m / 255 * 8 - 1.5);
    if (bin) stars = { count: bin.byteLength / 8, vao: vao(() => { buffer(bin); attribute(0, 3, gl.SHORT, true, 8, 0); attribute(1, 2, gl.UNSIGNED_BYTE, true, 8, 6); }) };
  } catch { /* overcast */ }

  let moonMap = G.texture(gl, 1, 1, { format: gl.RGBA8, data: { format: gl.RGBA, type: gl.UNSIGNED_BYTE, pixels: new Uint8Array([150, 150, 150, 255]) } });
  const image = new Image(); image.src = `${base}moon.jpg`;
  image.decode().then(() => {
    const t = G.texture(gl, image.width, image.height, { format: gl.RGBA8, levels: 1 });
    gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image); moonMap = t;
  }).catch(() => {});

  // Shadows, for one light at a time. There is one Sun. For now.
  const SHADOW = 2048, shadowMap = gl.createTexture(), shadowFbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shadowMap); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  const uShadow = { tex: shadowMap, target: gl.TEXTURE_2D };

  // The picture, in real units, before anyone's eyes get involved.
  let W = 0, H = 0, ms = null, scene = null, bloom = [], fbos = [];
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  function resize(w, h) {
    if (w === W && h === H) return; W = w; H = h;
    if (ms) { gl.deleteFramebuffer(ms.f); gl.deleteRenderbuffer(ms.c); gl.deleteRenderbuffer(ms.d); }
    for (const t of [scene, ...bloom, ...fbos]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    ms = { f, c, d }; scene = G.target(gl, G.texture(gl, w, h)); bloom = []; fbos = [];
    for (let i = 0, x = w, y = h; i < 7; i++) {
      x = Math.max(2, x >> 1); y = Math.max(2, y >> 1);
      bloom.push(G.target(gl, G.texture(gl, x, y))); fbos.push(G.target(gl, G.texture(gl, x, y)));
    }
  }

  // state: { w, h, eye, forward, fov, near, sun, moon, split (0..1), time, universes: [{…physics}, {…}], props: [{part, model, only}], adapt }
  function draw(s) {
    resize(s.w, s.h);
    const [A, B] = s.universes, two = (f) => [f(A), f(B)], flat = (f) => new Float32Array([...f(A), ...f(B)]);
    // Rough guess at how bright it is, so sixteen bits can hold both noon and midnight.
    const day = (el) => mix(1.2e-9, 1, 0) + (el > 0 ? 0.004 + 0.9 * Math.sin(el) : 0.004 * Math.exp(el * 57.3 * 0.95 - Math.max(0, -el * 57.3 - 6) * 0.35));
    const elS = Math.asin(s.sun[1]), elM = Math.asin(s.moon[1]), phase = 0.5 - 0.5 * G.dot(s.sun, s.moon), moonE = 2.4e-6 * phase ** 2.2;
    const guess = (u) => Math.max(3e-9, (day(elS) + day(elM) * moonE) * u.glow / (1 + 0.15 * u.sky)), pre = two((u) => 0.35 / guess(u));
    const uSplit = s.split * s.w;
    const common = {
      uRayleigh: flat((u) => RAYLEIGH.map((x) => x * u.sky)), uHaze: two((u) => HAZE * u.haze), uOzone: flat((u) => OZONE.map((x) => x * u.dye)),
      uSun: s.sun, uMoon: s.moon, uEye: 0.062,
      uSunE: new Float32Array([A, B].flatMap((u, i) => [1, 0.985, 0.96].map((x) => x * u.glow * (u.suns ?? 1) * pre[i]))),
      uMoonE: new Float32Array([A, B].flatMap((u, i) => [1, 0.94, 0.86].map((x) => x * moonE * u.glow * pre[i]))),
      uNight: new Float32Array([A, B].flatMap((u, i) => [0.9, 1.0, 1.15].map((x) => x * 1.7e-9 * pre[i]))),
      uCam: s.eye, uSplit, uTime: s.time, uC: two((u) => u.c),
      uGoldEdge: two((u) => u.goldEdge), uWave: two((u) => u.wavelength), uDye: two((u) => u.dye), uSkyK: two((u) => u.sky), uLamp: two((u) => u.headlights), uPre: pre, uFade: two((u) => u.starsFade),
      uTransmittance: sky.transmittance, uSky: sky.sky, uIrradiance: sky.irradiance, uAdapt: s.adapt ?? 1,
    };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    sky.update(common);

    const dominant = s.sun[1] > -0.02 ? s.sun : s.moon, centre = s.focus ?? [1, 60, -9], reach = s.reach ?? 24;
    const from = G.add(centre, G.scale(dominant, 80));
    const shadowView = G.mul(G.ortho(reach, 1, 200), G.lookAt(from, G.scale(dominant, -1), Math.abs(dominant[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]));
    const things = s.props.filter((p) => parts[p.part]);
    const drawPart = (prog, p) => { const m = parts[p.part]; if (p.bothSides) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); prog.set({ uModel: p.model, uOwnAO: 1, uOnly: p.only ?? -1, uLit: p.lit ?? 0, uKey: p.key ?? [0, 0, 0] }); gl.bindVertexArray(m.vao); const t = m.indexType === 'uint16' || m.indexType === 5123 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; gl.drawElements(gl.TRIANGLES, m.indexCount, t, m.indexOffset); };

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    pShadow.use().set({ uView: shadowView, uModel: IDENTITY, uOwnAO: 0 });
    for (const p of things) if (!p.noShadow && !(p.only === 0 && things.some((q) => q.twin === p.part))) drawPart(pShadow, p);
    gl.disable(gl.CULL_FACE); pShadow.set({ uModel: IDENTITY }); gl.bindVertexArray(near.vao); gl.drawElements(gl.TRIANGLES, near.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    const view = G.mul(G.perspective(s.fov, s.w / s.h, s.near ?? 0.25, 160000), G.lookAt(s.eye, s.forward));
    const unview = invert(view);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f); gl.viewport(0, 0, s.w, s.h); gl.clear(gl.DEPTH_BUFFER_BIT);
    const world = { ...common, uView: view, uShadow, uShadowView: shadowView, uModel: IDENTITY, uOwnAO: 0, uOnly: -1, uLit: 0 };
    pSurface.use().set(world);
    for (const p of things) if (!p.glass) drawPart(pSurface, p);
    gl.disable(gl.CULL_FACE); pSurface.set({ uModel: IDENTITY, uOwnAO: 0, uOnly: -1, uLit: 0 });
    gl.bindVertexArray(near.vao); gl.drawElements(gl.TRIANGLES, near.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(grass.vao); pGrass.use().set(world); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, grass.count);
    gl.bindVertexArray(far.vao); pSurface.use().set({ uModel: IDENTITY, uOwnAO: 0, uOnly: -1 }); gl.drawElements(gl.TRIANGLES, far.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(sea.vao); pSea.use().set({ ...world, uWaves: waves }); gl.drawElements(gl.TRIANGLES, sea.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    pSky.use().set({ ...world, uUnview: unview, uMoonMap: moonMap, uCloud: s.cloud ?? 1, uMoonUp: s.moonUp ?? [0, 1, 0] }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (stars) {
      // Stars are drawn at the brightness your eye would give them, so the exposure is undone first.
      gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(stars.vao);
      pStars.use().set({ ...common, uView: view, uSphere: s.sphere, uPixel: s.h / 1080, uSplitNdc: s.split * 2 - 1, uWidth: s.w, uGainless: 1 });
      gl.drawArrays(gl.POINTS, 0, stars.count);
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); pSurface.use();
    for (const p of things) if (p.glass) drawPart(pSurface, p);
    gl.disable(gl.CULL_FACE); gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.fbo);
    gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, s.w, s.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

    pDown.use(); let from_ = scene;
    bloom.forEach((b, i) => { pDown.set({ uFrom: from_, uTexel: [1 / from_.w, 1 / from_.h], uFirst: i ? 0 : 1 }); G.fill(gl, b); from_ = b; });
    pUp.use(); for (let i = bloom.length - 2; i >= 0; i--) { pUp.set({ uFrom: from_, uSame: bloom[i], uTexel: [1 / from_.w, 1 / from_.h], uSpread: 0.62 }); G.fill(gl, fbos[i]); from_ = fbos[i]; }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.w, s.h);
    pFinish.use().set({ uScene: scene, uBloom: fbos[0], uIrradiance: sky.irradiance, uPre: pre, uAdapt: s.adapt ?? 1, uSplit, uGlare: 0.045, uGain: s.gain ?? 1, uRes: [s.w, s.h], uTime: s.time });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { draw, parts, starsTo: (magnitude) => brightness.filter((m) => m <= magnitude).length };
}

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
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
