// Everything anybody made, folded up small for the journey. It arrives as lists of small differences, because gzip likes
// a list of small differences, and leaves as vertices and triangles. media/parcel.mjs does the folding.
//
// Triangles come in walking order. Most of them share an edge with the last one, so all you need is which edge, and whether
// the far corner is new. A new corner is guessed by carrying on across that edge. Only the mistakes get sent.
export const FINE = 14; // bits. A fifth of a millimetre on the car
export const LISTS = ['x', 'y', 'z', 'x+', 'y+', 'z+', 'nx', 'ny', 'nz', 'ao', 'r', 'g', 'b', 'material', 'u', 'v', 'u+', 'v+'];

export function unfold(json, bin) {
  const parts = Object.values(json.parts), send = new Uint8Array(bin), out = new ArrayBuffer(json.byteLength), f = new Float32Array(out), b = new Uint8Array(out), signed = new Int8Array(out), short = new Uint16Array(out), { triangles: T, vertices: V, turns: N } = json;
  const at = (k) => T + 2 * N + k * V; let t = 0, n = 0, v = 0; const now = [0, 0, 0], was = [0, 0, 0], guess = [0, 0, 0];
  for (const p of parts) {
    const lo = p.bounds.min, step = grain(p), q = new Int32Array(p.vertexCount * 3); let made = 0;
    const corner = (c, far) => { // the next corner: one from before, by how long ago it was, or 0 for a new one
      const back = send[T + n] | send[T + N + n] << 8; n++; now[c] = back ? made - back : fresh(c ? now[c - 1] : made - 1, far);
    };
    const fresh = (near, far) => {
      const o = p.vertexOffset + made * 24, i = p.vertexOffset + near * 24, m = made++;
      for (let a = 0; a < 3; a++) {
        guess[a] = m ? far === undefined ? q[near * 3 + a] : q[now[0] * 3 + a] + q[now[1] * 3 + a] - q[far * 3 + a] : 0;
        f[o / 4 + a] = lo[a] + (q[m * 3 + a] = guess[a] + unzig(send[at(a) + v] | send[at(a + 3) + v] << 8)) * step;
      }
      for (let a = 0; a < 8; a++) if (a !== 2) b[o + 12 + a] = (m ? b[i + 12 + a] : 0) + unzig(send[at(6 + a) + v]);
      signed[o + 14] = up(signed[o + 12], signed[o + 13], m ? signed[i + 14] : 1) + unzig(send[at(8) + v]);
      for (let a = 0; a < 2; a++) short[o / 2 + 10 + a] = (m ? short[i / 2 + 10 + a] : 0) + unzig(send[at(14 + a) + v] | send[at(16 + a) + v] << 8);
      v++; return m;
    };
    for (let i = 0; i < p.indexCount; i += 3) {
      const how = send[t++]; was[0] = now[0]; was[1] = now[1]; was[2] = now[2];
      if (how < 6) { const e = how % 3; now[0] = was[(e + 1) % 3]; now[1] = was[e]; const far = was[(e + 2) % 3]; if (how < 3) now[2] = fresh(now[1], far); else corner(2, far); }
      else { corner(0); corner(1); corner(2); }
      for (let c = 0; c < 3; c++) short[p.indexOffset / 2 + i + c] = now[c];
    }
    if (made !== p.vertexCount) throw new Error(`${p.name} arrived with ${made} of ${p.vertexCount} vertices`);
  }
  return out;
}
const unzig = (x) => x >>> 1 ^ -(x & 1);
export const grain = (p) => Math.max(...p.bounds.max.map((x, k) => x - p.bounds.min[k])) / (2 ** FINE - 1);
export const up = (x, y, like) => Math.round(Math.sqrt(Math.max(0, 127 * 127 - x * x - y * y))) * (like < 0 ? -1 : 1); // a normal is one long, so the third number is mostly known
