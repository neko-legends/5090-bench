// Compare the model with the reference row by row, in metres: for each height, how wide the
// reference is and how wide the model is. Rows are the shape a vertical loft is written in, so this is
// the table to read when a part is the wrong width at the wrong height.
//
//   node compare-rows.mjs <project dir> [step]
import fs from 'node:fs';
import path from 'node:path';
import '../../src/scene/assets-node.js';
import { Project } from '../../src/project.js';
import { cameraForRef, targetFor } from '../../src/score/score.js';
import { buildSpec } from '../../src/geom/build.js';
import { rasterize } from '../../src/render/raster.js';
import { viewBasis } from '../../src/render/raster.js';

const dir = process.argv[2];
const step = Number(process.argv[3] ?? 0.008);
const p = new Project(dir);
const { mesh, pieces } = buildSpec(p.spec);

const fmt = (rs, step) => (rs.length ? rs.map(([a, b]) => `${Math.min(a, b).toFixed(3)}..${Math.max(a, b).toFixed(3)}`).join(' ') : '-');
const extent = (rs) => (rs.length ? [Math.min(...rs.map((q) => q[0])), Math.max(...rs.map((q) => q[1]))] : null);

for (const view of ['front', 'side_left']) {
  const ref = p.refs.find((q) => q.view === view);
  if (!ref) continue;
  const cam = cameraForRef(ref, p.dims, 400);
  const tgt = targetFor(ref, cam);
  const r = rasterize(mesh, cam, 2);
  const { right, up } = viewBasis(view);
  const hAxis = right.findIndex((q) => Math.abs(q) > 0.5), hSign = Math.sign(right[hAxis]);
  const vAxis = up.findIndex((q) => Math.abs(q) > 0.5), vSign = Math.sign(up[vAxis]);
  const [u0, v1] = cam.toUV(0, 0), [u1, v0] = cam.toUV(cam.W, cam.H);
  const U = (x) => u0 + ((x / cam.W) * (u1 - u0));
  const V = (y) => v1 - ((y / cam.H) * (v1 - v0));
  const Vof = (m) => Math.round(((v1 - m) / (v1 - v0)) * cam.H);
  console.log(`\n## ${view}: rows at world ${vAxis === 1 ? 'y' : 'z'}, runs along world ${hAxis === 0 ? 'x' : 'z'} (metres)`);
  console.log('| height | reference | model | error | sold by |');
  console.log('|---|---|---|---|---|');
  const lo = Math.min(v0, v1), hi = Math.max(v0, v1);
  for (let m = Math.ceil(lo / step) * step; m <= hi + 1e-9; m += step) {
    const y = Vof(m);
    if (y < 0 || y >= cam.H) continue;
    const runsOf = (on) => {
      const out = [];
      let s = -1;
      for (let x = 0; x <= cam.W; x++) {
        const v = x < cam.W && on(x);
        if (v && s < 0) s = x;
        if (!v && s >= 0) { out.push([U(x - 1) * hSign, U(s) * hSign]); s = -1; }
      }
      return out;
    };
    const rr = runsOf((x) => tgt[y * cam.W + x] >= 0.5);
    const mm = runsOf((x) => r.cov[y * cam.W + x] >= 0.5);
    if (!rr.length && !mm.length) continue;
    const a = extent(rr), b = extent(mm);
    const e = a && b ? `${(b[0] - a[0]).toFixed(3)} / ${(b[1] - a[1]).toFixed(3)}` : 'one empty';
    const parts = new Set();
    for (let x = 0; x < cam.W; x++) { const i = r.id[y * cam.W + x]; if (i >= 0) parts.add(pieces[i].partId); }
    console.log(`| ${(m * vSign).toFixed(3)} | ${fmt(rr)} | ${fmt(mm)} | ${e} | ${[...parts].join(' ')} |`);
  }
}
