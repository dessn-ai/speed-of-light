// The smallest WebGL2 helper that can hold a universe.

export function context(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  gl.getExtension('OES_texture_float_linear');
  gl.parallel = gl.getExtension('KHR_parallel_shader_compile');
  return gl;
}

// A texture keeps the same unit in every shader, so one program cannot unplug another's sky.
function sameVec(a, b) {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function storeVec(u, v) {
  const a = u.val && u.val.length === v.length ? u.val : (u.val = new Array(v.length));
  for (let i = 0; i < v.length; i++) a[i] = v[i];
}

// smoothstep, but going down is allowed. In the original that's undefined, and it was only working out of kindness.
const RAMP = 'float ramp(float a, float b, float x) { x = clamp((x - a) / (b - a), 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }\nvec3 ramp(float a, float b, vec3 x) { x = clamp((x - a) / (b - a), 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }\n';

export function program(gl, vert, frag, defines = '') {
  const units = gl._units ??= {}, bound = gl._bound ??= [];
  const head = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\nprecision highp sampler2DShadow;\n' + defines + RAMP;
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, head + src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    p[type] = s;
  }
  gl.linkProgram(p);
  // Checked on first use, so drivers can compile in parallel.
  let uniforms = null;
  return {
    p,
    ready() { return uniforms !== null || !gl.parallel || gl.getProgramParameter(p, gl.parallel.COMPLETION_STATUS_KHR); },
    use() {
      if (!uniforms) {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          const logs = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((t) => gl.getShaderInfoLog(p[t])).join('\n');
          throw new Error(`shader: ${gl.getProgramInfoLog(p)}\n${logs}`);
        }
        uniforms = {};
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
          const u = gl.getActiveUniform(p, i);
          uniforms[u.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, u.name), type: u.type, size: u.size };
        }
      }
      gl.useProgram(p);
      return this;
    },
    // Anything the shader does not use is quietly ignored. Unchanged values are skipped.
    set(values) {
      for (const k in values) {
        const u = uniforms[k];
        if (!u) continue;
        const v = values[k];
        switch (u.type) {
          case gl.FLOAT:
            if (u.size > 1 || v.length) { if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniform1fv(u.at, v); }
            else { if (u.val === v) break; u.val = v; gl.uniform1f(u.at, v); }
            break;
          case gl.FLOAT_VEC2: if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniform2fv(u.at, v); break;
          case gl.FLOAT_VEC3: if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniform3fv(u.at, v); break;
          case gl.FLOAT_VEC4: if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniform4fv(u.at, v); break;
          case gl.FLOAT_MAT4: if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniformMatrix4fv(u.at, false, v); break;
          case gl.FLOAT_MAT3: if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniformMatrix3fv(u.at, false, v); break;
          case gl.BOOL_VEC2: if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniform2iv(u.at, v); break;
          case gl.INT: case gl.BOOL:
            if (u.size > 1) { if (sameVec(u.val, v)) break; storeVec(u, v); gl.uniform1iv(u.at, v); }
            else { if (u.val === v) break; u.val = v; gl.uniform1i(u.at, v); }
            break;
          default: // a sampler
            if (u.unit === undefined) { u.unit = units[k] ??= Object.keys(units).length; gl.uniform1i(u.at, u.unit); }
            if (bound[u.unit] !== v.tex) { bound[u.unit] = v.tex; gl.activeTexture(gl.TEXTURE0 + u.unit); gl.bindTexture(v.target, v.tex); }
        }
      }
      return this;
    },
  };
}

export function texture(gl, w, h, { layers = 0, format = gl.RGBA16F, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, wrapS = wrap, levels = 1, data = null } = {}) {
  const target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  const tex = gl.createTexture();
  if (gl._bound) gl._bound.length = 0;
  gl.bindTexture(target, tex);
  if (layers) gl.texStorage3D(target, levels, format, w, h, layers);
  else gl.texStorage2D(target, levels, format, w, h);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  const t = { tex, target, w, h, layers };
  if (data) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(target, 0, 0, 0, w, h, data.format, data.type, data.pixels);
    if (levels > 1) gl.generateMipmap(target);
  }
  return t;
}

// One framebuffer per texture (or per layer).
export function target(gl, t) {
  const make = (layer) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (t.layers) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t.tex, 0, layer);
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return f;
  };
  t.fbo = t.layers ? Array.from({ length: t.layers }, (_, i) => make(i)) : make();
  return t;
}

export const FULLSCREEN = `
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
}`;

export function fill(gl, t, layer = 0) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? (t.layers ? t.fbo[layer] : t.fbo) : null);
  if (t) gl.viewport(0, 0, t.w, t.h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- vectors and matrices, column-major ----

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => scale(a, 1 / Math.hypot(...a));
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
}
export function ortho(s, near, far) {
  return new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1]);
}
export function lookAt(eye, forward, up = [0, 1, 0]) {
  const z = scale(norm(forward), -1), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
// translate · rotateY · rotateX · scale
export function place([x, y, z], ry = 0, s = 1, rx = 0, rz = 0) {
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Ry * Rx * Rz
  const m = [
    cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz,
    -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz,
    sy * cx, -sx, cy * cx,
  ];
  const [a, b, c] = s.length ? s : [s, s, s]; return new Float32Array([m[0] * a, m[1] * a, m[2] * a, 0, m[3] * b, m[4] * b, m[5] * b, 0, m[6] * c, m[7] * c, m[8] * c, 0, x, y, z, 1]);
}
