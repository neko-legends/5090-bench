// Measure the model against the reference sheet, in metres, and write out/measurements.md.
//
// This is the bench's measuring instrument for the modelling step. It does not look at the model's
// own renders as the truth: it reads the reference masks (extracted by `add_reference`) and the
// model's rasterised solid extent at the same places, and reports the difference in metres.
//
//   node measure.mjs <project dir> [step]
//
// Output: one table per view (front, back, side_left, top): for each slice along the view's
// horizontal axis, the reference's vertical solid extent and the model's, and the error.
// Also: palette (measured reference colours), and the overall scored summary from `score`.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { loadImage } from '../../src/image/io.js';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node measure.mjs <project dir> [step]');
const step = Number(process.argv[3] ?? 0.02);
const cli = path.resolve(import.meta.dirname, '../../bin/neko3d.js');
const run = (cmd, args) => execFileSync('node', [cli, dir, cmd, JSON.stringify(args ?? {})], { encoding: 'utf8' });

const proj = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
const H = proj.dims.height;
const lines = [];
const P = (s) => lines.push(s);

P(`# Measurements: clockwork toy vs its reference sheet`);
P('');
P(`Reference: \`refs/turnaround.png\` (2x2 sheet: top, front / side_left, back), split by \`add_reference\`.`);
P(`Calibrated size (from the reference aspects): span ${proj.dims.span} m, height ${H} m, length ${proj.dims.length} m.`);
P(`Every number below is metres, in the object's own frame: +X its left, +Y up, +Z its front.`);
P('');

// ---------- palette: the reference's own colours ----------
const rgbOf = (n) => {
  const f = path.join(dir, 'refs', n + '_rgb.png');
  return fs.existsSync(f) ? loadImage(f) : null;
};
const PAL = [
  ['teal enamel', [[20, 60, 55], [80, 140, 135]]],
  ['bright brass', [[150, 105, 40], [225, 175, 110]]],
  ['tarnished brass', [[85, 60, 30], [150, 105, 55]]],
  ['copper', [[130, 70, 45], [200, 125, 90]]],
  ['dark cavity', [[20, 20, 22], [75, 80, 85]]],
];
P('## Palette (means of the pixels in each band of the reference)');
P('');
P('| what | mean rgb | hex |');
P('|---|---|---|');
for (const [name, [lo, hi]] of PAL) {
  let s = [0, 0, 0], n = 0;
  for (const v of ['front', 'side_left', 'top', 'back']) {
    const im = rgbOf(`turnaround_${v}`);
    if (!im) continue;
    const bg = im.data[0] === 189 && im.data[1] === 188; // not used: the background is excluded by band
    for (let i = 0; i < im.data.length; i += 4) {
      const c = [im.data[i], im.data[i + 1], im.data[i + 2]];
      if (Math.abs(c[0] - 189) + Math.abs(c[1] - 188) + Math.abs(c[2] - 188) < 30) continue; // backdrop
      if (c.every((x, k) => x >= lo[k] && x <= hi[k])) { s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++; }
    }
  }
  if (!n) { P(`| ${name} | none found | - |`); continue; }
  const m = s.map((x) => Math.round(x / n));
  P(`| ${name} | rgb(${m.join(',')}) | #${m.map((x) => x.toString(16).padStart(2, '0')).join('')} |`);
}
P('');

// ---------- the profile: reference solid extent vs model solid extent, per slice ----------
const parse = (txt) => {
  const rows = [];
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*(-?\d+(?:\.\d+)?)\s+solid\s+(\S+)\s+\|\s+(\S+)/);
    if (!m) continue;
    const runs = (s) => (s === '-' ? [] : s.split(/\s+/).map((p) => p.split('..').map(Number)));
    rows.push({ at: +m[1], ref: runs(m[2]), model: runs(m[3]) });
  }
  return rows;
};
// total solid extent of a run list (min..max over all runs), which is what a silhouette outline says
const extent = (runs) => (runs.length ? [Math.min(...runs.map((q) => q[0])), Math.max(...runs.map((q) => q[1]))] : null);

let worst = 0, worstAt = '';
const summary = [];
for (const view of ['front', 'side_left', 'top', 'back']) {
  let out;
  try { out = run('profile', { view, step }); } catch (e) { P(`## ${view}\n\nno reference: ${e.message.split('\n')[0]}\n`); continue; }
  const rows = parse(out);
  P(`## ${view}`);
  P('');
  P('| slice at | reference | model | error (low / high) |');
  P('|---|---|---|---|');
  let errs = [];
  for (const r of rows) {
    const a = extent(r.ref), b = extent(r.model);
    if (!a && !b) continue;
    const e = a && b ? [b[0] - a[0], b[1] - a[1]] : null;
    if (e) { const w = Math.max(Math.abs(e[0]), Math.abs(e[1])); errs.push(w); if (w > worst) { worst = w; worstAt = `${view} @ ${r.at}`; } }
    P(`| ${r.at.toFixed(2)} | ${a ? a.map((v) => v.toFixed(3)).join(' .. ') : '-'} | ${b ? b.map((v) => v.toFixed(3)).join(' .. ') : '-'} | ${e ? e.map((v) => (v >= 0 ? '+' : '') + v.toFixed(3)).join(' / ') : 'one side empty'} |`);
  }
  const mean = errs.length ? errs.reduce((s, x) => s + x, 0) / errs.length : NaN;
  const rms = errs.length ? Math.sqrt(errs.reduce((s, x) => s + x * x, 0) / errs.length) : NaN;
  summary.push([view, errs.length, mean, rms]);
  P('');
  P(`${rows.length} slices: mean absolute outline error ${mean.toFixed(4)} m, rms ${rms.toFixed(4)} m, worst ${Math.max(0, ...errs).toFixed(4)} m.`);
  P('');
}

P('## Score');
P('');
P('```');
P(run('score', { res: 256 }).trim());
P('```');
P('');
P(`Worst single slice: ${worstAt} at ${worst.toFixed(3)} m.`);
P('');
P('## Summary (outline error per view)');
P('');
P('| view | slices | mean err (m) | rms (m) |');
P('|---|---|---|---|');
for (const [v, n, m, r] of summary) P(`| ${v} | ${n} | ${m.toFixed(4)} | ${r.toFixed(4)} |`);

const file = path.join(dir, 'out', 'measurements.md');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, lines.join('\n') + '\n');
console.log(lines.join('\n'));
console.log('\nwrote', file);
