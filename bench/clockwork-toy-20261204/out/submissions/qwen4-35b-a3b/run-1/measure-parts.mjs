// Measure the reference sheet by material: for every row of every view, the horizontal runs of each
// colour class, in world metres. This is what places a part: which material is where, how wide, at
// what height. Guessing from a grey glyph map is what makes a model look nothing like its reference.
//
//   node measure-parts.mjs <project dir> [step]
//
// Classes are read from the reference's own pixels (refs/<view>_rgb.png), not from the model:
//   teal   enamel body        brass  bright metal
//   copper head / warm metal  dark   cavities, lens, shadowed seams
// Uses the scorer's mapping (cameraForRef + targetFor through a real Project), so metres match score.
import fs from 'node:fs';
import path from 'node:path';
import '../../src/scene/assets-node.js';
import { Project } from '../../src/project.js';
import { cameraForRef, targetFor } from '../../src/score/score.js';
import { viewBasis } from '../../src/render/raster.js';

const dir = process.argv[2];
const step = Number(process.argv[3] ?? 0.008);
const p = new Project(dir);
const dims = p.dims;

/** Classify one reference pixel into a material class, or null for the backdrop. */
function classify(r, g, b) {
  // the sheet's backdrop is a flat warm grey (measured: rgb 189,188,188)
  if (Math.abs(r - 189) + Math.abs(g - 188) + Math.abs(b - 188) < 30) return null;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
  if (mx < 62) return 'dark';
  if (g >= r + 12 && g > b + 2 && sat > 18) return 'teal';                    // green-dominant enamel
  if (r > g + 18 && g > b - 4 && sat > 40) return r - b > 95 ? 'copper' : 'brass'; // warm metal
  if (r > g && g > b - 2 && sat > 25) return 'brass';
  if (sat < 18) return 'grey';
  return 'other';
}
const CLASSES = ['teal', 'brass', 'copper', 'dark', 'grey'];
const N = 'xyz';

const report = [];
const say = (s) => { report.push(s); console.log(s); };
say(`# Reference measured by material (metres)`);
say('');
say(`From \`refs/turnaround.png\`, via refs/<view>_rgb.png + the scorer's own camera mapping.`);
say(`Size: span ${dims.span} m, height ${dims.height} m, length ${dims.length} m.`);
say(`Axes: +X = the subject's left, +Y = up, +Z = its front. Runs are [from .. to] on the row's axis.`);
say('');

for (const view of ['front', 'back', 'side_left', 'top']) {
  const ref = p.refs.find((q) => q.view === view);
  if (!ref || !ref.rgb) { say(`\n## ${view}: no colour reference`); continue; }
  const cam = cameraForRef(ref, dims, 400);
  const tgt = targetFor(ref, cam);
  const { right, up } = viewBasis(view);
  const hAxis = right.findIndex((q) => Math.abs(q) > 0.5), hSign = Math.sign(right[hAxis]);
  const vAxis = up.findIndex((q) => Math.abs(q) > 0.5), vSign = Math.sign(up[vAxis]);
  const [u0, v1] = cam.toUV(0, 0), [u1, v0] = cam.toUV(cam.W, cam.H);
  const U = (x) => u0 + ((x / cam.W) * (u1 - u0));
  const V = (y) => v1 - ((y / cam.H) * (v1 - v0));
  const Vof = (m) => Math.round(((v1 - m) / (v1 - v0)) * cam.H);
  // the reference crop is resampled into this camera, so sample its rgb through the same boxes
  const sw = ref.rgb.W / cam.W, sh = ref.rgb.H / cam.H;
  const cls = (x, y) => {
    const rx = Math.min(ref.rgb.W - 1, Math.floor((x + 0.5) * sw)), ry = Math.min(ref.rgb.H - 1, Math.floor((y + 0.5) * sh));
    const i = (ry * ref.rgb.W + rx) * 4;
    return classify(ref.rgb.data[i], ref.rgb.data[i + 1], ref.rgb.data[i + 2]);
  };
  say(`## ${view}   rows along world ${N[vAxis]} (${vSign > 0 ? '+' : '-'}); runs along world ${N[hAxis]} (${hSign > 0 ? '+' : '-'})`);
  say('');
  say(`| ${N[vAxis]} | silhouette | ${CLASSES.join(' | ')} |`);
  say(`|---|---|${CLASSES.map(() => '---').join('|')}|`);
  const lo = Math.min(v0, v1), hi = Math.max(v0, v1);
  for (let m = Math.ceil(lo / step) * step; m <= hi + 1e-9; m += step) {
    const y = Vof(m);
    if (y < 0 || y >= cam.H) continue;
    const runsOf = (pred) => {
      const out = [];
      let s = -1;
      for (let x = 0; x <= cam.W; x++) {
        const on = x < cam.W && pred(x);
        if (on && s < 0) s = x;
        if (!on && s >= 0) { out.push([U(x - 1) * hSign, U(s) * hSign]); s = -1; }
      }
      return out;
    };
    const fmt = (rs, minPx = 2) => rs.filter(([a, b]) => Math.abs(b - a) >= minPx * (Math.abs(U(1) - U(0)))).map(([a, b]) => `${Math.min(a, b).toFixed(3)}..${Math.max(a, b).toFixed(3)}`).join(' ') || '-';
    const sil = runsOf((x) => tgt[y * cam.W + x] >= 0.5);
    if (!sil.length) continue;
    const cells = CLASSES.map((c) => fmt(runsOf((x) => tgt[y * cam.W + x] >= 0.5 && cls(x, y) === c)));
    say(`| ${(m * vSign).toFixed(3)} | ${fmt(sil)} | ${cells.join(' | ')} |`);
  }
  say('');
}

const file = path.join(dir, 'out', 'reference-by-material.md');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, report.join('\n') + '\n');
console.log('\nwrote', file);
