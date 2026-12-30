// Folds up everything people made. node media/parcel.mjs <folder with world.bin and world.json in it>. Unfolds it again afterwards and counts everything.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { LISTS, grain, unfold, up } from '../universe/parcel.js';

const universe = new URL('../universe/', import.meta.url), from = pathToFileURL(`${process.argv[2] ?? '.'}/`), json = JSON.parse(readFileSync(new URL('world.json', from))), raw = readFileSync(new URL('world.bin', from)), view = new DataView(raw.buffer, raw.byteOffset, raw.length);
const zig = (d) => d << 1 ^ d >> 31, SEE_THROUGH = /glass|lens|wand|pot|bubble/, PRINTED = /screen|face/; // back to front matters for the first lot, so leave them alone. Only the second lot have anything printed on them

// What each part is really made of. Vertices that only differ in where they are on a picture there isn't are the same vertex.
const read = (p, d, u) => { const o = p.vertexOffset + u * 24, step = grain(p), a = (k) => d.getUint8(o + k); return [...[0, 1, 2].map((k) => Math.round((d.getFloat32(o + k * 4, true) - p.bounds.min[k]) / step)), d.getInt8(o + 12), d.getInt8(o + 13), d.getInt8(o + 14), Math.round(Math.round(a(15) / 255 * 63) * 255 / 63), a(16), a(17), a(18), a(19), ...PRINTED.test(p.name) ? [d.getUint16(o + 20, true), d.getUint16(o + 22, true)] : [0, 0]]; };
const known = Object.values(json.parts).map((p) => {
  const seen = new Map(), corners = [], tris = []; const name = Array.from({ length: p.vertexCount }, (_, u) => { const c = read(p, view, u), key = c.join(); if (!seen.has(key)) { seen.set(key, corners.length); corners.push(c); } return seen.get(key); });
  for (let n = 0; n < p.indexCount; n += 3) { const t = [0, 1, 2].map((c) => name[p.indexType === 'uint16' ? view.getUint16(p.indexOffset + (n + c) * 2, true) : view.getUint32(p.indexOffset + (n + c) * 4, true)]); if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t); } // and some of the triangles were edge on
  return { p, corners, tris };
});

// Walk from triangle to triangle, across an edge if there's one going, round a corner if not.
function walk(tris, count) {
  const around = Array.from({ length: count }, () => []); tris.forEach((t, i) => t.forEach((u) => around[u].push(i)));
  const done = new Uint8Array(tris.length), left = around.map((a) => a.length), order = [], recent = []; let last = [], next = 0;
  while (order.length < tris.length) {
    let best = -1, most = -1e9;
    for (const u of last) for (const i of around[u]) if (!done[i]) { const s = tris[i].filter((x) => last.includes(x)).length * 100 - Math.min(...tris[i].map((x) => left[x])); if (s > most) { most = s; best = i; } }
    while (best < 0 && recent.length) { const u = recent.pop(); best = around[u].find((i) => !done[i]) ?? -1; }
    if (best < 0) { while (done[next]) next++; best = next; }
    done[best] = 1; last = tris[best]; order.push(best); for (const u of last) { left[u]--; recent.push(u); }
  }
  return order.map((i) => tris[i]);
}

const how = [], turns = [], lists = LISTS.map(() => []); let vertexOffset = 0;
for (const { p, corners, tris } of known) {
  const name = new Int32Array(corners.length).fill(-1), q = []; let made = 0, now = [-1, -1, -1];
  const say = (list, x) => { if (x > 65535) throw new Error('that is a very big step'); lists[list].push(x & 255); lists[list + (list < 3 ? 3 : 2)].push(x >> 8); };
  const fresh = (u, near, far) => {
    const c = corners[u], like = made ? q[near] : corners[0].map(() => 0), guess = made && far !== undefined ? [0, 1, 2].map((a) => q[now[0]][a] + q[now[1]][a] - q[far][a]) : like;
    for (let a = 0; a < 3; a++) say(a, zig(c[a] - guess[a]));
    for (let a = 0; a < 8; a++) lists[6 + a].push(zig((c[3 + a] - (a === 2 ? up(c[3], c[4], made ? like[5] : 1) : like[3 + a])) << 24 >> 24) & 255);
    for (let a = 0; a < 2; a++) say(14 + a, zig((c[11 + a] - like[11 + a]) << 16 >> 16) & 65535);
    q[made] = c; name[u] = made; return made++;
  };
  const corner = (c, u, far) => { const old = name[u], back = old < 0 ? 0 : made - old; turns.push(back); now[c] = old < 0 ? fresh(u, c ? now[c - 1] : made - 1, far) : old; };
  for (const t of SEE_THROUGH.test(p.name) ? tris : walk(tris, corners.length)) {
    const was = [...now], ids = t.map((u) => name[u]); let edge = -1, turn = 0;
    for (let e = 0; e < 3 && edge < 0; e++) for (let r = 0; r < 3; r++) if (was[e] >= 0 && ids[r] === was[(e + 1) % 3] && ids[(r + 1) % 3] === was[e]) { edge = e; turn = r; break; }
    if (edge >= 0) { const far = was[(edge + 2) % 3], u = t[(turn + 2) % 3]; now[0] = ids[turn]; now[1] = ids[(turn + 1) % 3]; if (name[u] < 0) { how.push(edge); now[2] = fresh(u, now[1], far); } else { how.push(3 + edge); corner(2, u, far); } }
    else { how.push(6); const r = ids.findIndex((x, k) => x >= 0 && ids[(k + 2) % 3] < 0), s = Math.max(0, r); for (let c = 0; c < 3; c++) corner(c, t[(s + c) % 3]); }
  }
  Object.assign(p, { vertexOffset, vertexCount: made, indexCount: tris.length * 3, triangles: tris.length, indexType: 'uint16' }); vertexOffset += made * 24;
}
json.vertexBytes = vertexOffset; json.vertices = vertexOffset / 24; json.triangles = how.length; json.bin = 'parcel.bin'; json.turns = turns.length; let at = vertexOffset; for (const { p } of known) { p.indexOffset = at; at += p.indexCount * 2; } json.byteLength = at + 3 & ~3; delete json.fnv1a;
const out = Buffer.from([...how, ...turns.map((x) => x & 255), ...turns.map((x) => x >> 8), ...lists.flat()]); json.sent = out.length;

// Is it all there?
const began = performance.now(), again = new DataView(unfold(json, new Uint8Array(out).buffer)), took = performance.now() - began; let worst = 0;
const facing = (t) => [0, 1, 2].map((s) => [t[s], t[(s + 1) % 3], t[(s + 2) % 3]].map((c) => c.join()).join('|')).sort()[0];
for (const { p, corners, tris } of known) {
  const a = tris.map((t) => facing(t.map((u) => corners[u]))).sort(), b = tris.map((_, n) => facing([0, 1, 2].map((c) => read(p, again, again.getUint16(p.indexOffset + (n * 3 + c) * 2, true))))).sort();
  if (a.some((x, n) => x !== b[n])) throw new Error(`${p.name} was damaged in transit`); worst = Math.max(worst, grain(p) / 2);
}
writeFileSync(new URL('parcel.bin', universe), out); writeFileSync(new URL('parcel.json', universe), JSON.stringify(json));
const wire = (x) => gzipSync(x, { level: 9 }).length; console.log(`${known.length} parts, ${json.triangles} triangles, ${json.vertices} vertices, all present. ${wire(raw)} → ${wire(out)} bytes on the wire. Unfolds in ${took.toFixed(0)} ms. Nothing moved more than ${(worst * 1000).toFixed(2)} mm.`);
if (process.argv[3]) { let k = 0; const cut = (n) => wire(out.subarray(k, k += n)); console.log('how', cut(how.length), 'turns', cut(turns.length), cut(turns.length), LISTS.map((l) => `${l} ${cut(json.vertices)}`).join(', ')); }
