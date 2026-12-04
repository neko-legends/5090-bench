// The runner: does the whole benchmark job through the real neko3d CLI, records every command and its
// output, then runs the independent gates.
//
//   node run.mjs            full run (re-uses generated pictures and the reference; nothing is paid twice)
//   node run.mjs --fast     skip the slow beauty renderer, CPU frames only
//
// It never suppresses lint, never writes a pass by hand, and fails loudly if a step fails.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { contactBounds, shotPngs, compareShootManifests, lintRecord } from './gate-lib.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, '../..');            // the neko-studio worktree
const CLI = path.join(REPO, 'bin', 'neko3d.js');
const FAST = process.argv.includes('--fast');
const log = [];
const t0 = Date.now();
const peak = { rssKb: 0 };

const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function step(name, args, { expect = 0, json, allowFail = false } = {}) {
  const argv = [CLI, HERE, ...args];
  const started = Date.now();
  const r = spawnSync('node', argv, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const out = (r.stdout || '') + (r.stderr || '');
  // peak memory of this step, when the platform reports it
  const rec = { step: name, argv: ['node', 'bin/neko3d.js', relative(HERE), ...args], ms: Date.now() - started, status: r.status, out: out.slice(0, 20000) };
  log.push(rec);
  if (r.status !== expect && !allowFail) {
    console.error(`\nFAILED at ${name} (exit ${r.status})\n${argv.join(' ')}\n${out.slice(0, 4000)}`);
    finish(false);
    process.exit(1);
  }
  if (json) { try { return JSON.parse(out); } catch { return null; } }
  return out;
}
const relative = (p) => path.relative(REPO, p) || '.';
const outFile = (f) => path.join(HERE, 'out', f);
function write(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }

function finish(ok) {
  const wall = (Date.now() - t0) / 1000;
  flush(ok, wall);
  console.log(`\nrun ${ok ? 'finished' : 'FAILED'} in ${wall.toFixed(1)} s; every command and output is in out/gates/run-log.json`);
}
// The gates read this file for the evidence they check (returned frame paths, the lint
// invocation), so it must be on disk BEFORE they run -- not only once the run is over.
function flush(ok = null, wall = (Date.now() - t0) / 1000) {
  write(path.join(HERE, 'out', 'gates', 'run-log.json'), JSON.stringify({
    started: new Date(t0).toISOString(), wallSeconds: +wall.toFixed(1), ok, fast: FAST,
    node: process.version, platform: `${os.platform()} ${os.release()} ${os.arch()}`, cpus: os.cpus().length, memGb: Math.round(os.totalmem() / 1e9),
    steps: log,
  }, null, 2));
}

// ---------------------------------------------------------------- 0. the project
console.log('0  project, reference and size');
// the reference sheet is generated once by `picture` (see refs/PROVENANCE.md). Nothing to regenerate.
if (!fs.existsSync(outFile('measurements.md'))) step('measure', ['score'], { allowFail: true });

const provenance = {
  source: 'Venice image generation through neko-studio `picture` (role "image")',
  model: 'gpt-image-2-6-sunburst',
  prompt: JSON.parse(fs.readFileSync(path.join(HERE, 'refs', 'prompt.json'), 'utf8')).prompt,
  command: 'node bin/neko3d.js <dir> picture @refs/prompt.json',
  file: 'refs/turnaround.png',
  bytes: fs.statSync(path.join(HERE, 'refs', 'turnaround.png')).size,
  sha256: sha256(path.join(HERE, 'refs', 'turnaround.png')),
  cost: JSON.parse(fs.readFileSync(path.join(HERE, 'out', 'costs.json'), 'utf8')),
};
write(path.join(HERE, 'refs', 'PROVENANCE.json'), JSON.stringify(provenance, null, 2));

// ---------------------------------------------------------------- 1. the model, through the CLI
console.log('1  model: build parts from the measurements, fit, bake, export twice');
step('measure-reference', ['profile', '{"view":"front","step":0.02}']);
step('connected', ['connected']);
step('score', ['score', '{"res":256}']);
// the atlas is derived from this geometry; an older bake is rejected at export
step('bake', ['bake', JSON.stringify({ style: 'reference' })]);

// two independent exports (the determinism gate compares their bytes)
fs.mkdirSync(outFile('export'), { recursive: true });
step('export-a', ['export', JSON.stringify({ format: 'glb', style: 'reference', allow_mismatch: true, path: path.join(HERE, 'out', 'export', 'run-a.glb') })]);
step('export-b', ['export', JSON.stringify({ format: 'glb', style: 'reference', allow_mismatch: true, path: path.join(HERE, 'out', 'export', 'run-b.glb') })]);
fs.copyFileSync(path.join(HERE, 'out', 'export', 'run-a.glb'), path.join(HERE, 'out', 'export', 'clockwork-toy.glb'));

// ---------------------------------------------------------------- 2. the scene and its motion
console.log('2  scene, motion, lint');
step('scene-info', ['scene-info']);
// the scene GLB is what the motion gates read: it must be rebuilt whenever the scene changes
step('export-scene', ['export-scene', JSON.stringify({ path: path.join(HERE, 'out', 'export', 'scene.glb'), viewer: false })]);
const lint = spawnSync('node', [CLI, HERE, 'animation-lint', '{}'], { encoding: 'utf8' });
write(path.join(HERE, 'out', 'gates', 'animation_lint.txt'), (lint.stdout || '') + (lint.stderr || ''));
log.push({ step: 'animation-lint', argv: ['node', 'bin/neko3d.js', relative(HERE), 'animation-lint', '{}'], status: lint.status, out: ((lint.stdout || '') + (lint.stderr || '')).slice(0, 20000) });
console.log(`   animation_lint exit ${lint.status}: ${((lint.stdout || '').split('\n')[0] || '').trim()}`);
step('track-info', ['track-info', '{"at":[0,1,2,3,4,6,8]}']);
step('motion-sheet', ['motion-sheet', JSON.stringify({ subject: 'toy', from: 1.5, to: 8, count: 8, view: 'side', with: ['bench'] })]);
step('motion-sheet-maker', ['motion-sheet', JSON.stringify({ subject: 'maker', from: 0, to: 8, count: 8, view: "front", with: ["bench"] })]);

// ---------------------------------------------------------------- 3. fixed-camera renders, twice
console.log('3  fixed-camera renders (twice, for the determinism gate)');
for (const run of ['det_a', 'det_b']) {
  const dir = path.join(HERE, 'out', 'shots', run);
  fs.rmSync(dir, { recursive: true, force: true });
  const output = step(`shoot-${run}`, ['shoot', JSON.stringify({ frames: 'all', modes: ['color', 'depth', 'mask'], width: 480 })], { allowFail: false });
  fs.mkdirSync(dir, { recursive: true });
  // Copy exactly the PNGs returned by THIS shoot. Do not copy older takes: they can
  // manufacture a determinism pass and mix shots from different scenes.
  const shotsRoot = path.resolve(HERE, 'out', 'shots') + path.sep;
  const returned = [...new Set((output.match(/\/[^\s:]+\.png/g) || [])
    .map((f) => path.resolve(f)).filter((f) => f.startsWith(shotsRoot) && !f.includes(`${path.sep}det_`)))]
    .filter((f) => fs.existsSync(f)).sort();
  if (!returned.length) {
    console.error(`FAILED at shoot-${run}: no current PNG paths returned`);
    finish(false); process.exit(1);
  }
  for (const f of returned) {
    const dest = path.join(dir, path.relative(shotsRoot, f));
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(f, dest);
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ shoot: `shoot-${run}`, files: returned.map((f) => path.relative(shotsRoot, f)) }, null, 2));
}

// ---------------------------------------------------------------- 4. review pictures against the reference
console.log('4  review pictures from the same cameras as the reference views');
fs.mkdirSync(outFile('review'), { recursive: true });
step('render-all', ['render', '{"views":["top","front","back","side_left"],"res":400}']);
// `render` writes one image; render each view separately so each becomes a comparable picture
for (const view of ['top', 'front', 'back', 'side_left']) {
  const r = spawnSync('node', [CLI, HERE, 'render', JSON.stringify({ views: [view], res: 400 })], { encoding: 'utf8' });
  const line = (r.stdout || '').trim().split('\n').at(-1);
  if (!fs.existsSync(line)) { console.error(`render ${view}: no file at ${line}\n${r.stderr}`); process.exit(1); }
  fs.copyFileSync(line, path.join(HERE, 'out', 'review', `model_${view}.png`));
  log.push({ step: `render-${view}`, argv: ['node', 'bin/neko3d.js', relative(HERE), 'render', JSON.stringify({ views: [view], res: 400 })], status: r.status });
}
step('storyboard', ['storyboard', '{"width":460,"mode":"clay"}']);

// ---------------------------------------------------------------- 5. the independent gates
console.log('5  independent gates');
flush();                                   // the gates check this run's own recorded evidence
const g = spawnSync('node', [path.join(HERE, 'gates.mjs')], { encoding: 'utf8', stdio: 'inherit' });
finish(g.status === 0);
process.exit(g.status === 0 ? 0 : 1);
