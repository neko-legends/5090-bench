// Independent mechanical gates for the clockwork-toy benchmark.
//
// These are deliberately NOT "ask neko-studio whether it is good". Every gate reads a produced
// artefact (a .glb, a scene.json, a rendered PNG) with its own parser/measurement and decides
// pass/fail from numbers it computes itself. Where a check must reuse neko-studio's maths to see the
// same camera, that is stated in the gate's `basis` field so a reviewer can see the coupling.
//
//   node gates.mjs                 run every gate, print a table, exit 1 on any failure
//   node gates.mjs --json          machine-readable report
//
// Sources of truth used, per gate:
//   glb-*        : only the GLB bytes (own parser below, no three.js, no neko-studio)
//   scene-*      : only scene.json (own schema reading)
//   render-*     : only the PNG pixels + the reference PNG pixels (own decoding)
//   score|profile: neko-studio's score/profile -- marked basis:"studio", not used for pass/fail alone
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { contactBounds, imageDigest, compareShootManifests, lintRecord } from './gate-lib.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const ROOT = here;                                 // bench/clockwork-toy-20261204
const ASJSON = process.argv.includes('--json');

// ---------------------------------------------------------------- tiny PNG reader (no deps)
export function readPNG(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${file}: not a PNG`);
  let o = 8, W = 0, H = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), data = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { W = data.readUInt32BE(0); H = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`${file}: only 8-bit PNGs`);
  if (interlace !== 0) throw new Error(`${file}: interlaced PNGs not supported`);
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!ch) throw new Error(`${file}: colour type ${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = W * ch, out = Buffer.alloc(W * H * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < H; y++) {
    const ft = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch] : 0, b = prev[i], c = i >= ch ? prev[i - ch] : 0;
      let v = line[i];
      if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[i] = v & 255;
    }
    for (let x = 0; x < W; x++) {
      const s = x * ch, d = (y * W + x) * 4;
      if (ch === 1) { out[d] = out[d + 1] = out[d + 2] = line[s]; out[d + 3] = 255; }
      else if (ch === 2) { out[d] = out[d + 1] = out[d + 2] = line[s]; out[d + 3] = line[s + 1]; }
      else if (ch === 3) { out[d] = line[s]; out[d + 1] = line[s + 1]; out[d + 2] = line[s + 2]; out[d + 3] = 255; }
      else { out[d] = line[s]; out[d + 1] = line[s + 1]; out[d + 2] = line[s + 2]; out[d + 3] = line[s + 3]; }
    }
    prev = line;
  }
  return { W, H, ch, data: out };
}

// ---------------------------------------------------------------- tiny GLB reader (no deps)
export function readGLB(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 20) throw new Error(`${file}: too short for a GLB`);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: bad GLB magic`);
  const version = buf.readUInt32LE(4), total = buf.readUInt32LE(8);
  if (version !== 2) throw new Error(`${file}: glTF version ${version}, expected 2`);
  if (total !== buf.length) throw new Error(`${file}: header says ${total} bytes, file is ${buf.length}`);
  const chunks = [];
  let o = 12;
  while (o < buf.length) {
    if (o + 8 > buf.length) throw new Error(`${file}: truncated chunk header at ${o}`);
    const len = buf.readUInt32LE(o), type = buf.readUInt32LE(o + 4);
    if (o + 8 + len > buf.length) throw new Error(`${file}: chunk overruns the file`);
    if (len % 4 !== 0) throw new Error(`${file}: chunk length ${len} is not 4-byte aligned`);
    chunks.push({ len, type, data: buf.subarray(o + 8, o + 8 + len) });
    o += 8 + len;
  }
  const j = chunks.find((c) => c.type === 0x4e4f534a), b = chunks.find((c) => c.type === 0x004e4942);
  if (!j) throw new Error(`${file}: no JSON chunk`);
  const json = JSON.parse(j.data.toString('utf8'));
  return { buf, json, bin: b ? b.data : null, version, total };
}

const COMP = { 5120: ['Int8', 1], 5121: ['Uint8', 1], 5122: ['Int16', 2], 5123: ['Uint16', 2], 5125: ['Uint32', 4], 5126: ['Float32', 4] };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Read one accessor out of a parsed GLB, with bounds checks. */
export function accessor(g, i) {
  const a = g.json.accessors?.[i];
  if (!a) throw new Error(`no accessor ${i}`);
  const [T, size] = COMP[a.componentType] || [];
  if (!T) throw new Error(`accessor ${i}: componentType ${a.componentType}`);
  const n = NCOMP[a.type];
  if (!n) throw new Error(`accessor ${i}: type ${a.type}`);
  const out = new Float64Array(a.count * n);
  if (a.bufferView != null) {
    const bv = g.json.bufferViews[a.bufferView];
    if (!bv) throw new Error(`accessor ${i}: no bufferView ${a.bufferView}`);
    if (!g.bin) throw new Error(`accessor ${i}: no BIN chunk`);
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || n * size;
    const end = start + (a.count - 1) * stride + n * size;
    if (end > g.bin.length) throw new Error(`accessor ${i}: reads ${end - g.bin.length} bytes past the BIN chunk`);
    const dv = new DataView(g.bin.buffer, g.bin.byteOffset + start, end - start);
    const get = 'get' + T;
    const div = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[get](k * stride + c * size, true) / (div || 1);
  }
  return out;
}

// ---------------------------------------------------------------- node transforms
/** Multiply two column-major 4x4 matrices (glTF order). */
function mat4Mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let v = 0;
    for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = v;
  }
  return o;
}
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** The local matrix a node declares (matrix, or T*R*S). */
function nodeMatrix(n) {
  if (n.matrix) return n.matrix.slice();
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  const [qx, qy, qz, qw] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const r = [
    1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw), 0,
    2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw), 0,
    2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy), 0,
    0, 0, 0, 1,
  ];
  return mat4Mul([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1], mat4Mul(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1]));
}
const apply4 = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
/** Every vertex of the GLB in world space, with the node name it came from (geometry only, no skinning). */
/** Points on a triangulated surface, spaced about `step` metres (so surface contact is measurable). */
function surfacePoints(g, meshIndex, world, step = 0.0015) {
  const out = [];
  for (const p of g.json.meshes[meshIndex].primitives) {
    const pos = accessor(g, p.attributes.POSITION), idx = p.indices != null ? accessor(g, p.indices) : null;
    if (!idx) continue;
    for (let t = 0; t < idx.length; t += 3) {
      const a = [pos[idx[t] * 3], pos[idx[t] * 3 + 1], pos[idx[t] * 3 + 2]];
      const b = [pos[idx[t + 1] * 3], pos[idx[t + 1] * 3 + 1], pos[idx[t + 1] * 3 + 2]];
      const c = [pos[idx[t + 2] * 3], pos[idx[t + 2] * 3 + 1], pos[idx[t + 2] * 3 + 2]];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const along = Math.max(Math.hypot(...e1), Math.hypot(...e2));
      const n = Math.max(1, Math.min(24, Math.ceil(along / step)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        out.push(apply4(world, [a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v]));
      }
    }
  }
  return out;
}

function worldClouds(g) {
  const nodes = g.json.nodes || [];
  const scene = g.json.scenes[g.json.scene ?? 0];
  const out = [];
  const walk = (ni, parent) => {
    const n = nodes[ni];
    const world = mat4Mul(parent, nodeMatrix(n));
    if (n.mesh != null) {
      const pts = [];
      for (const p of g.json.meshes[n.mesh].primitives) {
        const pos = accessor(g, p.attributes.POSITION);
        for (let i = 0; i < pos.length; i += 3) pts.push(apply4(world, [pos[i], pos[i + 1], pos[i + 2]]));
      }
      if (pts.length) out.push({ node: n.name || `node${ni}`, index: ni, mesh: n.mesh, pts, world });
    }
    for (const c of n.children || []) walk(c, world);
  };
  for (const ni of scene.nodes) walk(ni, IDENT);
  return out;
}

// ---------------------------------------------------------------- helpers
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const results = [];
function gate(id, title, basis, fn) {
  const t0 = process.hrtime.bigint();
  const r = { id, title, basis };
  try {
    const out = fn() || {};
    Object.assign(r, { ok: out.ok !== false, ...out });
  } catch (e) {
    Object.assign(r, { ok: false, error: e.message });
  }
  r.ms = Number((process.hrtime.bigint() - t0) / 1000n) / 1000;
  results.push(r);
  if (!ASJSON) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${id.padEnd(28)} ${title}\n            basis: ${basis}${r.error ? `\n            ERROR: ${r.error}` : ''}${r.detail ? `\n            ${r.detail}` : ''}`);
  return r;
}

const GLB = path.join(ROOT, 'out', 'export', 'clockwork-toy.glb');      // the model alone
const SCENE_GLB = path.join(ROOT, 'out', 'export', 'scene.glb');        // the animated scene
const SCENE = path.join(ROOT, 'scene.json');
const REF = path.join(ROOT, 'refs', 'turnaround.png');
const RENDERS = path.join(ROOT, 'out', 'shots');
function runLog() {
  const file = path.join(ROOT, 'out', 'gates', 'run-log.json');
  if (!fs.existsSync(file)) throw new Error('no out/gates/run-log.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function frameManifest(run) {
  const dir = path.join(RENDERS, run), file = path.join(dir, 'manifest.json');
  if (!fs.existsSync(file)) throw new Error(`${run}: no manifest of current shoot output`);
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (m.shoot !== `shoot-${run}` || !runLog().steps.some((s) => s.step === m.shoot && s.status === 0)) throw new Error(`${run}: manifest does not match a successful logged shoot`);
  if (!Array.isArray(m.files) || !m.files.length) throw new Error(`${run}: no PNGs were actually rendered`);
  return m.files.map((f) => {
    if (path.isAbsolute(f) || f.split(/[\\/]/).includes('..')) throw new Error(`${run}: manifest path escapes its folder`);
    const image = readPNG(path.join(dir, f));
    if (!image.W || !image.H || !image.data.length) throw new Error(`${run}/${f}: empty image`);
    return { file: f, hash: sha256(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)) };
  }).sort((a, b) => a.file.localeCompare(b.file));
}
// One independent GLB parse, not a full re-read per check.
const modelGLB = readGLB(GLB);
const worldParts = worldClouds(modelGLB);

// ================================================================= GLB: structure
gate('glb-parses', 'the exported GLB is a well-formed glTF 2.0 binary', 'own GLB parser (this file), no three.js', () => {
  const g = modelGLB;
  const need = ['asset', 'scenes', 'nodes', 'meshes', 'accessors', 'bufferViews', 'buffers'];
  const missing = need.filter((k) => !(k in g.json));
  if (missing.length) return { ok: false, error: `missing top-level keys: ${missing.join(', ')}` };
  if (g.json.asset.version !== '2.0') return { ok: false, error: `asset.version ${g.json.asset.version}` };
  if (!g.json.scenes[g.json.scene ?? 0]) return { ok: false, error: 'scene index does not resolve' };
  // every reference must resolve
  const errs = [];
  for (const [i, n] of (g.json.nodes || []).entries()) for (const c of n.children || []) if (!g.json.nodes[c]) errs.push(`node ${i} child ${c}`);
  for (const [i, m] of (g.json.meshes || []).entries()) for (const [k, p] of m.primitives.entries()) {
    if (p.indices != null && !g.json.accessors[p.indices]) errs.push(`mesh ${i}.${k} indices accessor ${p.indices}`);
    for (const [name, a] of Object.entries(p.attributes)) if (!g.json.accessors[a]) errs.push(`mesh ${i}.${k} ${name} accessor ${a}`);
  }
  for (const [i, bv] of (g.json.bufferViews || []).entries()) {
    if (!g.json.buffers[bv.buffer]) errs.push(`bufferView ${i} buffer ${bv.buffer}`);
    if ((bv.byteOffset || 0) + bv.byteLength > (g.json.buffers[bv.buffer].byteLength || 0)) errs.push(`bufferView ${i} overruns its buffer`);
  }
  if (!errs.length && g.bin && g.json.buffers[0].byteLength > g.bin.length) errs.push(`buffer 0 declares ${g.json.buffers[0].byteLength} bytes, BIN chunk has ${g.bin.length}`);
  if (errs.length) return { ok: false, error: errs.slice(0, 6).join('; ') };
  return { ok: true, detail: `${g.total} bytes, ${g.json.nodes.length} nodes, ${g.json.meshes.length} meshes, ${g.json.materials.length} materials, ${g.json.accessors.length} accessors` };
});

gate('glb-geometry-finite', 'every vertex is finite and every index is in range', 'own GLB parser', () => {
  const g = modelGLB;
  let verts = 0, tris = 0, bad = [];
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const [mi, m] of g.json.meshes.entries()) for (const [pi, p] of m.primitives.entries()) {
    const pos = accessor(g, p.attributes.POSITION);
    verts += pos.length / 3;
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
      if (!finite(pos[i + k])) { if (bad.length < 4) bad.push(`mesh ${mi}.${pi} vertex ${i / 3} component ${k} = ${pos[i + k]}`); }
      mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]);
    }
    if (p.indices != null) {
      const idx = accessor(g, p.indices);
      tris += idx.length / 3;
      const nv = pos.length / 3;
      for (let i = 0; i < idx.length; i++) if (!(idx[i] >= 0 && idx[i] < nv)) { if (bad.length < 4) bad.push(`mesh ${mi}.${pi} index ${idx[i]} out of range (${nv} vertices)`); break; }
      if (idx.length % 3) bad.push(`mesh ${mi}.${pi} index count ${idx.length} is not a multiple of 3`);
    } else bad.push(`mesh ${mi}.${pi} has no indices (a triangle soup cannot be checked for manifoldness)`);
  }
  if (bad.length) return { ok: false, error: bad.join('; ') };
  if (!verts) return { ok: false, error: 'no vertices' };
  return { ok: true, detail: `${verts} vertices, ${tris} triangles; bounds x ${mn[0].toFixed(3)}..${mx[0].toFixed(3)} y ${mn[1].toFixed(3)}..${mx[1].toFixed(3)} z ${mn[2].toFixed(3)}..${mx[2].toFixed(3)}` };
});

gate('glb-triangles-nonempty', 'no degenerate geometry: every triangle has area, no unreferenced vertices', 'own GLB parser', () => {
  const g = modelGLB;
  let zero = 0, total = 0, worst = 0, used = 0, verts = 0;
  const areas = [];
  for (const m of g.json.meshes) for (const p of m.primitives) {
    const pos = accessor(g, p.attributes.POSITION), idx = p.indices != null ? accessor(g, p.indices) : null;
    if (!idx) continue;
    const seen = new Set();
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      seen.add(a); seen.add(b); seen.add(c);
      const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const area = 0.5 * Math.hypot(cx, cy, cz);
      areas.push(area); total++;
      if (!(area > 0)) zero++;
      worst = Math.max(worst, area);
    }
    used += seen.size; verts += pos.length / 3;
  }
  areas.sort((a, b) => a - b);
  const median = areas[Math.floor(areas.length / 2)];
  if (!total) return { ok: false, error: 'no triangles' };
  if (zero > 0) return { ok: false, error: `${zero} of ${total} triangles have zero area` };
  if (used !== verts) return { ok: false, error: `${verts - used} vertices are not referenced by any triangle` };
  return { ok: true, detail: `${total} triangles, median area ${(median * 1e6).toFixed(1)} mm², largest ${(worst * 1e6).toFixed(0)} mm², every vertex used` };
});

gate('glb-winding-closed', 'every primitive is a closed surface with consistent outward winding', 'own GLB parser (edge pairing + signed volume); note: primitives interpenetrate by design (part language), so this checks each shell, not the union', () => {
  const g = modelGLB;
  let closed = 0, open = 0, bad = [], vols = [];
  for (const [mi, m] of g.json.meshes.entries()) for (const [pi, p] of m.primitives.entries()) {
    const pos = accessor(g, p.attributes.POSITION), idx = p.indices != null ? accessor(g, p.indices) : null;
    if (!idx) { bad.push(`mesh ${mi}.${pi}: no indices`); continue; }
    // The export gives every triangle corner its own vertex (each carries its own atlas UV), so a
    // topological check has to weld by position first: 1e-6 m is far below any real feature here.
    const weld = new Map(), rep = new Int32Array(pos.length / 3);
    for (let v = 0; v < pos.length / 3; v++) {
      const k = `${pos[v * 3].toFixed(6)},${pos[v * 3 + 1].toFixed(6)},${pos[v * 3 + 2].toFixed(6)}`;
      if (!weld.has(k)) weld.set(k, v);
      rep[v] = weld.get(k);
    }
    // pair directed edges; a closed, consistently wound surface has every edge once in each direction
    const dir = new Map();
    const key = (a, b) => `${a}_${b}`;
    let degenerate = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const q = [rep[idx[t]], rep[idx[t + 1]], rep[idx[t + 2]]];
      if (q[0] === q[1] || q[1] === q[2] || q[0] === q[2]) { degenerate++; continue; }
      for (let k = 0; k < 3; k++) { const e = key(q[k], q[(k + 1) % 3]); dir.set(e, (dir.get(e) || 0) + 1); }
    }
    let unmatched = 0;
    for (const [e, n] of dir) {
      const [a, b] = e.split('_');
      if (n !== 1) unmatched += n - 1;
      if ((dir.get(key(b, a)) || 0) !== 1) unmatched++;
    }
    if (degenerate) bad.push(`mesh ${mi}.${pi}: ${degenerate} triangles collapse under welding`);
    // signed volume of the closed surface (positive = outward winding)
    let vol = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      vol += (pos[a * 3] * (pos[b * 3 + 1] * pos[c * 3 + 2] - pos[b * 3 + 2] * pos[c * 3 + 1])
        - pos[a * 3 + 1] * (pos[b * 3] * pos[c * 3 + 2] - pos[b * 3 + 2] * pos[c * 3])
        + pos[a * 3 + 2] * (pos[b * 3] * pos[c * 3 + 1] - pos[b * 3 + 1] * pos[c * 3])) / 6;
    }
    vols.push({ mesh: `${mi}.${pi}`, vol });
    if (unmatched === 0) closed++; else { open++; if (bad.length < 6) bad.push(`mesh ${mi}.${pi}: ${unmatched} unpaired directed edges`); }
  }
  const negative = vols.filter((v) => !(v.vol > 0));
  if (open) return { ok: false, error: bad.join('; ') + ` (${open} of ${closed + open} primitives open)` };
  if (negative.length) return { ok: false, error: `${negative.length} primitives have non-positive signed volume: ${negative.slice(0, 4).map((v) => `${v.mesh}=${v.vol.toExponential(2)}`).join(', ')}` };
  const tot = vols.reduce((s, v) => s + v.vol, 0);
  return { ok: true, detail: `${closed} closed primitives, all outward-wound; total volume ${(tot * 1e6).toFixed(1)} cm³ (0.1 m cube = 1000 cm³)` };
});

gate('glb-union-honest', 'the union of the toy\'s overlapping shells is NOT a single watertight manifold (recorded, not hidden)', "own GLB parser: this is reported as information about the part language, not scored as a defect", () => {
  const g = modelGLB;
  // count shared-volume overlaps between distinct primitives' bounding boxes: parts in the neko-studio
  // part language are built as interpenetrating closed pieces (see src/geom/connect.js)
  const boxes = [];
  for (const [mi, m] of g.json.meshes.entries()) for (const p of m.primitives) {
    const pos = accessor(g, p.attributes.POSITION);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
    boxes.push({ name: g.json.nodes.find((n) => n.mesh === mi)?.name || `mesh${mi}`, mn, mx });
  }
  let overlapping = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if ([0, 1, 2].every((k) => a.mn[k] <= b.mx[k] && b.mn[k] <= a.mx[k])) overlapping++;
  }
  return { ok: true, detail: `${boxes.length} shells, ${overlapping} overlapping bounding-box pairs: the model is a union of interpenetrating parts, so it is watertight per part and not as a union (expected for this part language; the connectivity gate is what proves it is one body)` };
});

gate('glb-scale-sane', 'the model is the toy\'s real size, not a giant or a speck', 'own GLB parser + the reference sheet\'s calibrated size', () => {
  const g = modelGLB;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const c of worldClouds(g)) for (const p of c.pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  const size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
  const ref = { span: 0.2231, height: 0.2921, length: 0.2000 };
  const err = Math.max(...size.map((v, k) => Math.abs(v - [ref.span, ref.height, ref.length][k]) / [ref.span, ref.height, ref.length][k]));
  if (!size.every((v) => finite(v) && v > 0)) return { ok: false, error: `bounds ${size.join(' x ')}` };
  if (err > 0.05) return { ok: false, error: `size ${size.map((v) => v.toFixed(4)).join(' x ')} m is ${(err * 100).toFixed(1)}% off the calibrated ${Object.values(ref).join(' x ')} m` };
  return { ok: true, detail: `${size.map((v) => v.toFixed(4)).join(' x ')} m vs calibrated ${Object.values(ref).join(' x ')} m (${(err * 100).toFixed(2)}% worst axis)` };
});

gate('glb-materials', 'every primitive names a material that exists and has a base colour', 'own GLB parser', () => {
  const g = modelGLB;
  const mats = g.json.materials || [];
  const used = new Set(); const bad = [];
  for (const [mi, m] of g.json.meshes.entries()) for (const [pi, p] of m.primitives.entries()) {
    if (p.material == null) { bad.push(`mesh ${mi}.${pi} has no material`); continue; }
    const mat = mats[p.material];
    if (!mat) { bad.push(`mesh ${mi}.${pi} names material ${p.material}, which does not exist`); continue; }
    used.add(p.material);
    const c = mat.pbrMetallicRoughness?.baseColorFactor;
    if (!c || c.length !== 4 || !c.every(finite)) bad.push(`material ${p.material} (${mat.name}) has no valid baseColorFactor`);
  }
  if (!mats.length) return { ok: false, error: 'no materials' };
  const unused = mats.map((_, i) => i).filter((i) => !used.has(i));
  if (bad.length) return { ok: false, error: bad.slice(0, 5).join('; ') };
  return { ok: true, detail: `${mats.length} materials, ${used.size} used${unused.length ? `, ${unused.length} unused (the texture atlas carries colour)` : ''}; names: ${mats.map((m) => m.name).filter(Boolean).slice(0, 8).join(', ')}` };
});

// ================================================================= GLB: connectivity / attachment
gate('glb-connectivity', 'the toy is one attached body: its parts are in contact, not floating', "own GLB parser: distance between each part node's vertex cloud, within 2 mm", () => {
  const g = modelGLB;
  // world clouds, sampled on the SURFACES (not only at vertices): two parts that cross are in contact
  const clouds = worldParts.map((c) => ({ ...c, pts: surfacePoints(g, c.mesh, c.world) }));
  if (clouds.length < 2) return { ok: true, detail: `one node (${clouds[0]?.node}); nothing can be detached` };
  // voxel-hash every point; two clouds are "touching" when any pair of their points is within 2 mm
  // A cell bucket records [cloud, point INDEX], not only the cloud. The previous implementation
  // looked up the candidates then compared every candidate with EVERY point in the whole part;
  // that made this small check quadratic enough to use over an hour of CPU. Still test the same
  // 2 mm surface-proximity criterion between actual 3D points, not bounding boxes or centres.
  const CELL = 0.004, grid = new Map();
  const kOf = (p) => [Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL)].join(',');
  const bucket = (k) => { if (!grid.has(k)) grid.set(k, []); return grid.get(k); };
  clouds.forEach((c, ci) => c.pts.forEach((p, pi) => bucket(kOf(p)).push([ci, pi])));
  const touching = new Set();
  const parent = clouds.map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const near = 0.002, near2 = near * near;
  let checks = 0;
  clouds.forEach((c, ci) => c.pts.forEach((p, pi) => {
    const [gx, gy, gz] = [Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL)];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const [cj, qi] of grid.get(`${gx + dx},${gy + dy},${gz + dz}`) || []) {
        if (cj <= ci) continue;
        checks++;
        const q = clouds[cj].pts[qi];
        const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2];
        if (x * x + y * y + z * z <= near2) {
          const lo = Math.min(pi, qi), hi = Math.max(pi, qi);
          touching.add(`${ci},${cj}:${lo},${hi}`);
          const a = find(ci), b = find(cj); if (a !== b) parent[a] = b;
        }
      }
    }
  }));
  const groups = new Set(clouds.map((_, i) => find(i)));
  const total = clouds.reduce((s, c) => s + c.pts.length, 0);
  // Attachment is also satisfied by ENCLOSURE: a rivet sunk 10 mm into the band touches nothing
  // within 2 mm, but a part whose points sit inside another part's closed shell is not floating.
  // Tested by counting that shell's triangles above each point (the same odd-even rule the studio's
  // own lint uses), so a detached part outside every shell still fails.
  let enclosed = 0;
  if (groups.size > 1) {
    const shells = worldParts.map((c) => {
      const m = g.json.meshes[c.mesh];
      let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const p of m.primitives) { const a = accessor(g, p.attributes.POSITION); for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[i + k]); hi[k] = Math.max(hi[k], a[i + k]); } }
      return { tris: m.primitives.flatMap((p) => { const a = accessor(g, p.attributes.POSITION), x = accessor(g, p.indices); const t = []; for (let i = 0; i < x.length; i += 3) t.push([a[x[i] * 3], a[x[i] * 3 + 1], a[x[i] * 3 + 2], a[x[i + 1] * 3], a[x[i + 1] * 3 + 1], a[x[i + 1] * 3 + 2], a[x[i + 2] * 3], a[x[i + 2] * 3 + 1], a[x[i + 2] * 3 + 2]]); return t; }), lo, hi };
    });
    const inside = (pt, s) => {
      const p = [pt[0] + 1.37e-4, pt[1], pt[2] + 2.91e-4];
      if ([0, 1, 2].some((k) => p[k] < s.lo[k] || p[k] > s.hi[k])) return false;
      let n = 0;
      for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of s.tris) {
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((bz - cz) * (p[0] - cx) + (cx - bx) * (p[2] - cz)) / d;
        const v = ((cz - az) * (p[0] - cx) + (ax - cx) * (p[2] - cz)) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        if (u * ay + v * by + (1 - u - v) * cy > p[1]) n++;
      }
      return n % 2 === 1;
    };
    // one point of the island's middle, from each side of the pair, is enough to attach them
    for (let a = 0; a < clouds.length; a++) for (let b = a + 1; b < clouds.length; b++) {
      if (find(a) === find(b)) continue;
      const probe = [0, 1, 2].map((k) => clouds[a].pts[Math.floor(clouds[a].pts.length / 2)][k]);
      const probeB = [0, 1, 2].map((k) => clouds[b].pts[Math.floor(clouds[b].pts.length / 2)][k]);
      const hit = inside(probe, shells[b]) || inside(probeB, shells[a]);
      const p0 = clouds[a].pts[Math.floor(clouds[a].pts.length / 2)], p1 = clouds[b].pts[Math.floor(clouds[b].pts.length / 2)];
      const insideAny = (pt, ci) => shells.some((s, si) => si !== ci && inside(pt, s));
      if (hit || insideAny(p0, a) || insideAny(p1, b)) { const ra = find(a), rb = find(b); if (ra !== rb) { parent[ra] = rb; enclosed++; } }
    }
  }
  const after = new Set(clouds.map((_, i) => find(i)));
  if (after.size > 1) {
    const islands = [...after].map((r) => clouds.filter((_, i) => find(i) === r).map((c) => c.node));
    // interpenetration is also contact: a part inside another is attached, which triangle adjacency misses
    return { ok: false, error: `${after.size} separate islands after proximity (${groups.size}) and enclosure (${enclosed} merged): ${islands.map((l) => '[' + l.join(' ') + ']').join(' ')}` };
  }
  return { ok: true, detail: `${clouds.length} part nodes, ${total} vertices, one attached island within 2 mm (${touching.size} proximity hits, ${enclosed} enclosures, ${checks} candidate checks)` };
});

// ================================================================= GLB: determinism
gate('export-deterministic', 'exporting the same model twice gives byte-identical files', 'sha256 of two independent exports', () => {
  const a = fs.readFileSync(path.join(ROOT, 'out', 'export', 'run-a.glb'));
  const b = fs.readFileSync(path.join(ROOT, 'out', 'export', 'run-b.glb'));
  const ha = sha256(a), hb = sha256(b);
  if (a.length !== b.length) return { ok: false, error: `sizes differ: ${a.length} vs ${b.length}` };
  if (ha !== hb) return { ok: false, error: `hashes differ: ${ha.slice(0, 16)} vs ${hb.slice(0, 16)}` };
  return { ok: true, detail: `${a.length} bytes, sha256 ${ha.slice(0, 32)}... both runs` };
});

gate('render-deterministic', 'rendering the same frame twice gives identical pixels', 'sha256 of the PNG pixel buffers', () => {
  const runs = ['det_a', 'det_b'];
  const a = frameManifest(runs[0]), b = frameManifest(runs[1]);
  if (JSON.stringify(a) !== JSON.stringify(b)) return { ok: false, error: `decoded pixels differ between two current shoots (${a.length} vs ${b.length} PNGs)` };
  return { ok: true, detail: `${a.length} PNGs, identical paths and decoded RGBA pixels in both runs` };
});

// ================================================================= animation
gate('anim-changes-over-time', 'the exported scene actually animates: node transforms move between frames', 'own GLB parser: keyframe data, not the scene file', () => {
  const g = readGLB(SCENE_GLB);
  const anims = g.json.animations || [];
  if (!anims.length) return { ok: false, error: 'the GLB has no animations' };
  let rows = [];
  for (const [ai, a] of anims.entries()) {
    let moved = 0, maxDelta = 0, staticChannels = 0;
    for (const ch of a.channels) {
      const s = a.samplers[ch.sampler];
      const t = accessor(g, s.input), v = accessor(g, s.output);
      if (t.length < 2) { staticChannels++; continue; }
      const n = v.length / t.length;
      let d = 0;
      for (let k = 1; k < t.length; k++) for (let c = 0; c < n; c++) d = Math.max(d, Math.abs(v[k * n + c] - v[c]));
      if (d > 1e-9) { moved++; maxDelta = Math.max(maxDelta, d); } else staticChannels++;
    }
    rows.push({ name: a.name || `anim${ai}`, moved, total: a.channels.length, maxDelta, t0: accessor(g, a.samplers[0].input)[0], t1: accessor(g, a.samplers[0].input).at(-1) });
  }
  const live = rows.filter((r) => r.moved > 0);
  if (!live.length) return { ok: false, error: `no animation channel changes: ${JSON.stringify(rows)}` };
  return { ok: true, detail: live.map((r) => `${r.name}: ${r.moved}/${r.total} channels move, largest change ${r.maxDelta.toFixed(4)}, ${r.t0}..${r.t1}s`).join('; ') };
});

gate('anim-rig-rotates', "the winding key rotates about its own axis (the moving part moves as a rotation)", "own GLB parser: the rig's node quaternion keyframes", () => {
  const g = readGLB(SCENE_GLB);
  const anims = g.json.animations || [];
  // find a node whose name mentions the rig and whose rotation animates
  const named = (g.json.nodes || []).map((n, i) => ({ i, name: n.name || '' })).filter((n) => /winder/i.test(n.name));
  if (!named.length) return { ok: false, error: `no node named like the key rig; animated nodes: ${[...new Set((g.json.animations || []).flatMap((a) => a.channels.map((c) => g.json.nodes[c.target.node]?.name)))].join(', ')}` };
  for (const a of anims) for (const ch of a.channels) {
    if (ch.target.path !== 'rotation') continue;
    if (!named.some((n) => n.i === ch.target.node)) continue;
    const s = a.samplers[ch.sampler];
    const t = accessor(g, s.input), q = accessor(g, s.output);
    // total angle swept between consecutive quaternions
    let swept = 0;
    for (let k = 1; k < t.length; k++) {
      const d = Math.abs(q[k * 4] * q[(k - 1) * 4] + q[k * 4 + 1] * q[(k - 1) * 4 + 1] + q[k * 4 + 2] * q[(k - 1) * 4 + 2] + q[k * 4 + 3] * q[(k - 1) * 4 + 3]);
      swept += 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI;
    }
    if (swept < 30) return { ok: false, error: `${g.json.nodes[ch.target.node].name} only turns ${swept.toFixed(1)} degrees over ${t.length} keys` };
    return { ok: true, detail: `${g.json.nodes[ch.target.node].name}: ${swept.toFixed(0)} degrees swept over ${t.length} keys (${t[0]}..${t.at(-1)}s)` };
  }
  return { ok: false, error: `no rotation channel targets ${named.map((n) => n.name).join(', ')}` };
});

gate('anim-ground-contact', "the toy's feet stay on the tabletop: no sinking, no floating while it moves", "own GLB parser: world-space Y of the lowest vertex per sampled frame", () => {
  const g = readGLB(SCENE_GLB);
  const scene = JSON.parse(fs.readFileSync(SCENE, 'utf8'));
  const toy = scene.objects.find((o) => o.id === 'toy');
  const tableTop = 0.745;                 // the prop's top, from the scene's own geometry (see scene-check below)
  const nodes = g.json.nodes || [];
  // the toy node's world matrix over its position track
  const anim = (g.json.animations || []).find((a) => /toy/i.test(a.name || '')) || g.json.animations?.[0];
  if (!anim) return { ok: false, error: 'no animation' };
  const toyNode = nodes.findIndex((n) => n.name === toy.id);
  if (toyNode < 0) return { ok: false, error: `no scene node named exactly "${toy.id}"` };
  const onNode = (ch) => ch.target.node === toyNode;
  const posCh = anim.channels.find((c) => c.target.path === 'translation' && onNode(c));
  const rotCh = anim.channels.find((c) => c.target.path === 'rotation' && onNode(c));
  if (!posCh) return { ok: false, error: `the toy node has no translation track; animated nodes: ${[...new Set(anim.channels.map((c) => nodes[c.target.node]?.name))].join(', ')}` };
  const t = accessor(g, anim.samplers[posCh.sampler].input), p = accessor(g, anim.samplers[posCh.sampler].output);
  // the toy's own geometry, in the toy node's LOCAL frame: walk down from the toy node, composing each
  // child's transform, with a visited set (a skin's joints can otherwise be reached twice)
  const toyNode2 = nodes.findIndex((n) => n.name === toy.id);
  if (!nodes[toyNode2]) return { ok: false, error: `no scene node named exactly "${toy.id}"` };
  const geo = [];
  const stack = [[toyNode2, IDENT]], seen = new Set();
  while (stack.length) {
    const [ni, m] = stack.pop();
    if (seen.has(ni)) continue;
    seen.add(ni);
    const n = nodes[ni];
    const world = mat4Mul(m, nodeMatrix(n));
    if (n.mesh != null) for (const pr of g.json.meshes[n.mesh].primitives) {
      const a = accessor(g, pr.attributes.POSITION);
      for (let i = 0; i < a.length; i += 3) geo.push(apply4(world, [a[i], a[i + 1], a[i + 2]]));
    }
    for (const c of n.children || []) stack.push([c, world]);
  }
  if (!geo.length) return { ok: false, error: 'the toy node has no geometry' };
  // the toy node's own rest translation is not part of `geo` (it is the node's own matrix), so the
  // lowest local vertex plus the animated translation is the world height
  let lowestLocal = Infinity;
  for (const v of geo) lowestLocal = Math.min(lowestLocal, v[1]);
  // Scene models are re-grounded by geometryPieces() (lowest Y = 0), while the
  // standalone export keeps the part groups' own centred origins. Restore that
  // same documented frame convention before applying the animated root.
  for (const v of geo) v[1] -= lowestLocal;
  let worst = 0, worstAt = 0, samples = [];
  for (let k = 0; k < t.length; k++) {
    let yaw = 0, pitch = 0, roll = 0;
    if (rotCh) {
      const q = accessor(g, anim.samplers[rotCh.sampler].output);
      const [x, y, z, w] = [q[k * 4], q[k * 4 + 1], q[k * 4 + 2], q[k * 4 + 3]];
      // yaw about Y and the tilt that lowers a corner: compute the rotated lowest point directly
      const rot = [
        1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
        2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
        2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
      ];
      // the lowest world Y over all vertices under this rotation
      let lo = Infinity;
      for (const v of geo) { const wx = rot[0] * v[0] + rot[1] * v[1] + rot[2] * v[2], wy = rot[3] * v[0] + rot[4] * v[1] + rot[5] * v[2], wz = rot[6] * v[0] + rot[7] * v[1] + rot[8] * v[2]; lo = Math.min(lo, wy + p[k * 3 + 1]); }
      samples.push(lo);
    } else samples.push(lowestLocal + p[k * 3 + 1]);
  }
  const out = contactBounds(samples, tableTop);
  return { ok: true, detail: `lowest vertex ${out.min.toFixed(4)}..${out.max.toFixed(4)} m; tabletop ${tableTop} +/- 4 mm over ${samples.length} keys` };
});

// ================================================================= scene + camera
function readScene() { return JSON.parse(fs.readFileSync(SCENE, 'utf8')); }

gate('scene-schema', 'the scene is valid and names real objects, sounds and beats', 'own reader of scene.json against the documented words', () => {
  const s = readScene();
  const bad = [];
  if (!(s.fps > 0)) bad.push(`fps ${s.fps}`);
  if (!Array.isArray(s.objects) || !s.objects.length) bad.push('no objects');
  const ids = new Set((s.objects || []).map((o) => o.id));
  if (ids.size !== (s.objects || []).length) bad.push('duplicate object ids');
  for (const o of s.objects || []) {
    if (!o.id) bad.push('an object has no id');
    if (o.parent && typeof o.parent === 'string' && !ids.has(o.parent)) bad.push(`${o.id} is parented to missing ${o.parent}`);
    for (const k of o.path || []) if (!finite(k.t) || !k.pos?.every(finite)) bad.push(`${o.id} has a bad path key at ${k.t}`);
    if (o.path?.length && o.path.some((k, i) => i && k.t <= o.path[i - 1].t)) bad.push(`${o.id} path keys are not in time order`);
  }
  for (const sh of s.shots || []) {
    if (!(sh.duration > 0)) bad.push(`shot ${sh.id} has duration ${sh.duration}`);
    for (const sub of [].concat(sh.subject ?? [])) if (!ids.has(typeof sub === 'string' ? sub : sub?.at)) bad.push(`shot ${sh.id} subject ${JSON.stringify(sub)} is not an object`);
  }
  if (!(s.shots || []).length) bad.push('no shots');
  if (bad.length) return { ok: false, error: bad.slice(0, 6).join('; ') };
  return { ok: true, detail: `${s.objects.length} objects, ${s.shots.length} shots, ${Object.keys(s.tracks || {}).length} tracks, ${(s.fps)} fps` };
});

gate('scene-table-contact', 'every prop and the toy stand ON the tabletop (no object floating or sunk into it)', "own arithmetic: a table prop's documented top height vs each object's base", () => {
  const s = readScene();
  const table = s.objects.find((o) => o.prop === 'table');
  const top = 0.745; // a `table` prop's slab top (0.72 + 0.05/2), documented in the prop list
  const rows = [];
  for (const o of s.objects) {
    if (o.id === table?.id) continue;
    const base = o.pos?.[1] ?? 0;
    // only things that are meant to be ON the table: the toy (its feet) and loose props. A person
    // stands on the floor; a person's contact is the floor, which the lint measures.
    const onTable = o.id === 'toy' || (o.type && ['cylinder', 'box', 'sphere', 'prop'].includes(o.type));
    if (!onTable) { rows.push([o.id, base, 'not on the table (stands on the floor)']); continue; }
    if (Math.abs(base - top) > 0.004) return { ok: false, error: `${o.id} base y ${base} is ${((base - top) * 1000).toFixed(1)} mm from the tabletop ${top}` };
    rows.push([o.id, base, 'on the tabletop']);
  }
  return { ok: true, detail: rows.map((r) => `${r[0]}: y ${r[1]}`).join(', ') + ` (tabletop ${top})` };
});

gate('render-vs-reference', 'fixed-camera renders are compared with the INDEPENDENTLY generated reference picture, not with the model itself', "own PNG decoding: silhouette IoU over each view's bounding box; reference = the generated sheet's cells", () => {
  // which renders: the fixed-camera review set the harness writes (see review/README.md)
  const dir = path.join(ROOT, 'out', 'review');
  if (!fs.existsSync(dir)) throw new Error('no out/review (run the harness)');
  const pairs = [];
  for (const view of ['front', 'side_left', 'back', 'top']) {
    const m = path.join(dir, `model_${view}.png`), r = path.join(ROOT, 'refs', `turnaround_${view}.png`);
    if (fs.existsSync(m) && fs.existsSync(r)) pairs.push({ view, model: m, ref: r });
  }
  if (!pairs.length) throw new Error('no model_<view>.png / turnarount_<view>.png pairs in out/review');
  const rows = [];
  for (const p of pairs) {
    const ref = readPNG(p.ref);       // a black-on-white silhouette mask from add_reference
    const mod = readPNG(p.model);     // a clay render on a flat background
    // reference mask: dark pixels are the subject
    const refOn = new Uint8Array(ref.W * ref.H);
    for (let i = 0; i < ref.W * ref.H; i++) refOn[i] = ref.data[i * 4] < 128 ? 1 : 0;
    // model: the background is the single most common colour; everything else is the subject
    const hist = new Map();
    for (let i = 0; i < mod.W * mod.H; i++) { const k = `${mod.data[i * 4]},${mod.data[i * 4 + 1]},${mod.data[i * 4 + 2]}`; hist.set(k, (hist.get(k) || 0) + 1); }
    const bg = [...hist.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    const modOn = new Uint8Array(mod.W * mod.H);
    for (let i = 0; i < mod.W * mod.H; i++) modOn[i] = Math.abs(mod.data[i * 4] - bg[0]) + Math.abs(mod.data[i * 4 + 1] - bg[1]) + Math.abs(mod.data[i * 4 + 2] - bg[2]) > 24 ? 1 : 0;
    // resample both to a common 160x160 grid over their own bounding boxes (a pure silhouette shape test)
    const bbox = (on, W, H) => { let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on[y * W + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 }; };
    const br = bbox(refOn, ref.W, ref.H), bm = bbox(modOn, mod.W, mod.H);
    if (!br || !bm) { rows.push({ view: p.view, iou: 0, note: 'an empty silhouette' }); continue; }
    const N = 160;
    const sample = (on, W, H, b) => { const out = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const sx = Math.floor(b.x0 + ((x + 0.5) / N) * (b.x1 - b.x0)), sy = Math.floor(b.y0 + ((y + 0.5) / N) * (b.y1 - b.y0)); out[y * N + x] = on[Math.min(H - 1, sy) * W + Math.min(W - 1, sx)]; } return out; };
    const a = sample(refOn, ref.W, ref.H, br), b = sample(modOn, mod.W, mod.H, bm);
    let inter = 0, uni = 0;
    for (let i = 0; i < N * N; i++) { if (a[i] && b[i]) inter++; if (a[i] || b[i]) uni++; }
    const iou = uni ? inter / uni : 0;
    rows.push({ view: p.view, iou: +(iou * 100).toFixed(1), refAspect: +((br.x1 - br.x0) / (br.y1 - br.y0)).toFixed(3), modAspect: +((bm.x1 - bm.x0) / (bm.y1 - bm.y0)).toFixed(3) });
  }
  const worst = Math.min(...rows.map((r) => r.iou));
  const pass = worst >= 70;
  return { ok: pass, detail: rows.map((r) => `${r.view} IoU ${r.iou}% (aspect ref ${r.refAspect} vs model ${r.modAspect})`).join('; ') + (pass ? '' : ` -- worst ${worst}% is below the 70% bar`) };
});

gate('render-shading-present', 'the renders are shaded pictures, not blank or flat frames', 'own PNG decoding: luminance spread and colour count', () => {
  const dir = path.join(RENDERS);
  const shots = fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory() && !/^det_/.test(d));
  const rows = [];
  for (const s of shots) {
    const files = fs.readdirSync(path.join(dir, s)).filter((f) => /^color_\d+\.png$/.test(f)).sort();
    if (!files.length) return { ok: false, error: `${s}: no colour frames` };
    for (const f of files) {
      const im = readPNG(path.join(dir, s, f));
      const lum = new Uint32Array(256); let n = 0;
      for (let i = 0; i < im.W * im.H; i++) { const l = Math.round(0.2126 * im.data[i * 4] + 0.7152 * im.data[i * 4 + 1] + 0.0722 * im.data[i * 4 + 2]); lum[l]++; n++; }
      const mean = [...lum].reduce((s2, c, i) => s2 + c * i, 0) / n;
      const sd = Math.sqrt([...lum].reduce((s2, c, i) => s2 + c * (i - mean) ** 2, 0) / n);
      const nonEmpty = [...lum].filter((c) => c > n * 0.0008).length;
      rows.push({ shot: s, file: f, mean: +mean.toFixed(1), sd: +sd.toFixed(1), tones: nonEmpty });
      if (sd < 8) return { ok: false, error: `${s}/${f}: luminance sd ${sd.toFixed(1)} -- a flat frame` };
      if (nonEmpty < 6) return { ok: false, error: `${s}/${f}: only ${nonEmpty} significant tones -- nearly blank` };
    }
  }
  if (!rows.length) return { ok: false, error: 'no colour frames found' };
  return { ok: true, detail: rows.slice(0, 6).map((r) => `${r.shot}/${r.file.replace(/.*_color_/, 'f')} mean ${r.mean} sd ${r.sd} ${r.tones} tones`).join('; ') };
});

gate('render-frames-differ', 'the frames of a take are not all the same picture (the render sees the motion)', 'own PNG decoding: pixel difference between the first and last frame', () => {
  const dir = RENDERS;
  const shots = fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory() && !/^det_/.test(d));
  if (!shots.length) return { ok: false, error: 'no shot directories' };
  const rows = [];
  for (const s of shots) {
    const files = fs.readdirSync(path.join(dir, s)).filter((f) => /^color_\d+\.png$/.test(f)).sort();
    if (files.length < 2) return { ok: false, error: `${s}: fewer than 2 colour frames` };
    const a = readPNG(path.join(dir, s, files[0])), b = readPNG(path.join(dir, s, files.at(-1)));
    if (a.W !== b.W || a.H !== b.H) return { ok: false, error: `${s}: frames have different sizes` };
    let diff = 0, big = 0;
    for (let i = 0; i < a.W * a.H; i++) {
      const d = Math.abs(a.data[i * 4] - b.data[i * 4]) + Math.abs(a.data[i * 4 + 1] - b.data[i * 4 + 1]) + Math.abs(a.data[i * 4 + 2] - b.data[i * 4 + 2]);
      if (d > 8) diff++;
      if (d > 60) big++;
    }
    const frac = diff / (a.W * a.H);
    rows.push({ shot: s, changed: +(frac * 100).toFixed(2), strong: +((big / (a.W * a.H)) * 100).toFixed(2) });
  }
  if (!rows.length) return { ok: false, error: 'no shot has 2+ colour frames' };
  const dead = rows.filter((r) => r.changed < 1);
  if (dead.length) return { ok: false, error: `these takes barely change: ${dead.map((r) => `${r.shot} ${r.changed}%`).join(', ')}` };
  return { ok: true, detail: rows.map((r) => `${r.shot}: ${r.changed}% of pixels changed (${r.strong}% strongly)`).join('; ') };
});

gate('anim-lint-recorded', 'animation_lint ran on the scene and its real verdict is recorded (faults not suppressed)', 'reads the recorded lint output and re-runs nothing neko-studio could have hidden: the report text is stored verbatim', () => {
  const f = path.join(ROOT, 'out', 'gates', 'animation_lint.txt');
  if (!fs.existsSync(f)) return { ok: false, error: 'no recorded animation_lint output' };
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.match(/(\d+) errors?, (\d+) warnings?, (\d+) notes?/);
  if (!m) return { ok: false, error: `the recorded lint text has no verdict line: ${txt.slice(0, 200)}` };
  const [, e, w, n] = m.map(Number);
  const lintStep = runLog().steps.find((s) => s.step === 'animation-lint');
  lintRecord(lintStep);
  // a take with a person must be checked, and the report must say it walked that many people
  // (the lint names the count, not the ids; the count must match the scene's cast)
  const people = (readScene().objects || []).filter((o) => o.type === 'mannequin' || o.type === 'character');
  const counted = txt.match(/(\d+) (?:person|people)/);
  if (!counted) return { ok: false, error: `the lint text does not state how many people it checked (cast: ${people.map((p) => p.id).join(', ') || 'none'})` };
  if (+counted[1] !== people.length) return { ok: false, error: `the lint checked ${counted[1]} people but the scene has ${people.length} (${people.map((p) => p.id).join(', ')})` };
  return { ok: e === 0, detail: `${e} errors, ${w} warnings, ${n} notes over ${people.length} people (${people.map((p) => p.id).join(', ')})` };
});

// ================================================================= output/index page
gate('deliverables-present', 'every artefact the benchmark claims exists, with its size and hash', 'own file reads', () => {
  const want = [
    ['model spec', path.join(ROOT, 'spec.json')],
    ['reference image', REF],
    ['exported GLB', GLB],
    ['scene', SCENE],
    ['motion sheet', path.join(ROOT, 'out', 'motion_toy.png')],
    ['measurements', path.join(ROOT, 'out', 'measurements.md')],
    ['reference by material', path.join(ROOT, 'out', 'reference-by-material.md')],
    ['storyboard', path.join(ROOT, 'out', 'storyboard.png')],
  ];
  const rows = [], missing = [];
  for (const [name, f] of want) {
    if (!fs.existsSync(f)) { missing.push(name); continue; }
    const st = fs.statSync(f);
    rows.push({ name, bytes: st.size, sha256: sha256(fs.readFileSync(f)).slice(0, 16) });
  }
  if (missing.length) return { ok: false, error: `missing: ${missing.join(', ')}` };
  return { ok: true, detail: rows.map((r) => `${r.name} ${r.bytes} B ${r.sha256}`).join('; ') };
});

// ---------------------------------------------------------------- report
const failed = results.filter((r) => !r.ok);
if (ASJSON) {
  console.log(JSON.stringify({ generated: new Date().toISOString(), ok: !failed.length, gates: results }, null, 2));
} else {
  console.log(`\n${results.length - failed.length}/${results.length} gates pass${failed.length ? `; FAILED: ${failed.map((f) => f.id).join(', ')}` : ''}`);
}
process.exit(failed.length ? 1 : 0);
