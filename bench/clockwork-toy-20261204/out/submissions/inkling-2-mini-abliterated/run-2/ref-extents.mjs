// Read the reference masks and print, in metres, the silhouette as rows: for every height y, the
// horizontal runs. That is exactly the shape a vertical loft's sections need.
//
//   node ref-extents.mjs <project dir> [step]
//
// It uses the scorer's own mapping (cameraForRef + targetFor through a real Project), so these are
// the same world metres `score` and `profile` compare against.
//
// Axes: +X = subject's left, +Y = up, +Z = front.
//   front: rows give x runs; side_left: rows give z runs; top: rows give x runs (rows are z).
import fs from 'node:fs';
import path from 'node:path';
import '../../src/scene/assets-node.js';
import { Project } from '../../src/project.js';
import { cameraForRef, targetFor } from '../../src/score/score.js';
import { viewBasis } from '../../src/render/raster.js';

const dir = process.argv[2];
const step = Number(process.argv[3] ?? 0.01);
const p = new Project(dir);
const dims = p.dims;
const N = 'xyz';

for (const view of ['front', 'back', 'side_left', 'top']) {
  const ref = p.refs.find((q) => q.view === view);
  if (!ref) continue;
  const cam = cameraForRef(ref, dims, 400);
  const tgt = targetFor(ref, cam);
  const { right, up } = viewBasis(view);
  const hAxis = right.findIndex((q) => Math.abs(q) > 0.5), hSign = Math.sign(right[hAxis]);
  const vAxis = up.findIndex((q) => Math.abs(q) > 0.5), vSign = Math.sign(up[vAxis]);
  const [u0, v1] = cam.toUV(0, 0), [u1, v0] = cam.toUV(cam.W, cam.H);
  const U = (x) => u0 + ((x / cam.W) * (u1 - u0));
  const V = (y) => v1 - ((y / cam.H) * (v1 - v0));
  const Vof = (m) => Math.round(((v1 - m) / (v1 - v0)) * cam.H);
  const lo = Math.min(v0, v1), hi = Math.max(v0, v1);
  console.log(`\n## ${view}  ${cam.W}x${cam.H}px  rows: horizontal world ${N[hAxis]} (${hSign > 0 ? '+' : '-'}), height along world ${N[vAxis]} (${vSign > 0 ? '+' : '-'})`);
  console.log(`# ${N[vAxis]}      runs along ${N[hAxis]}`);
  for (let m = Math.ceil(lo / step) * step; m <= hi + 1e-9; m += step) {
    const y = Vof(m);
    if (y < 0 || y >= cam.H) continue;
    const runs = [];
    let s = -1;
    for (let x = 0; x <= cam.W; x++) {
      const on = x < cam.W && tgt[y * cam.W + x] >= 0.5;
      if (on && s < 0) s = x;
      if (!on && s >= 0) { runs.push([U(x - 1) * hSign, U(s) * hSign]); s = -1; }
    }
    const label = (m * vSign).toFixed(3).padStart(7);
    console.log(`${label}  ` + (runs.length ? runs.map(([a, b]) => `${Math.min(a, b).toFixed(3)}..${Math.max(a, b).toFixed(3)}`).join('  ') : '-'));
  }
}
