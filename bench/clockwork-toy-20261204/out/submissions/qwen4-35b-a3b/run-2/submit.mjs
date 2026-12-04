// A model SUBMISSION run: the serving model authors the model spec through the real CLI, from the
// reference sheet and the part language, and its submission is then scored by the same gates as any
// other. Nothing here reuses the hand-authored spec: the candidate folder is a copy with no spec.json.
//
//   node submit.mjs <model> <base-url> [--runs 1]
//
// The transcript of every request and reply is kept, so a score can be traced to the words that
// produced it. A reply that is not a valid spec is kept too -- a failed submission is a result.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, '../..');
const CLI = path.join(REPO, 'bin', 'neko3d.js');
const [model, base, ...rest] = process.argv.slice(2);
const effort = rest.includes('--effort') ? rest[rest.indexOf('--effort') + 1] : null;
if (!model || !base) throw new Error('usage: node submit.mjs <model> <base-url> [--runs n]');
const runs = +(rest[rest.indexOf('--runs') + 1] || 1);
const slug = model.replace(/[^a-z0-9.-]+/gi, '-');
const OUT = path.join(HERE, 'out', 'submissions', slug);

const cli = (dir, args) => {
  const r = spawnSync('node', [CLI, dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
};

// The brief is the reference sheet plus the rules of the language. Measured landmarks are given so the
// job is modelling, not pixel-counting; the model still has to place every part itself.
const SYSTEM = `You build a 3D model spec for neko-studio from an orthographic turnaround sheet.
Reply with ONE JSON object and nothing else. Shape:
{"materials":{"name":{"color":"#rrggbb","metal":0..1,"rough":0..1}}, "parts":[ ... ], "rigs":{ ... }}
Each part: {"id","type","material", ...geometry}. Allowed types: ${'loft, box, cone, cylinder, plate, fin, shell, mesh'}.
A loft has "sections":[{"z","w","ht","hb","y","n"}] along its own axis, "pos":[x,y,z] in metres. Axes:
+X is the subject's left, +Y up, +Z its front, floor at y=-0.14605. Use 12-40 parts.`
  .replace('${PART_TYPES}', '');

const SCHEMA = `Part fields by type (common: id, type, material, group, pos, rot, scale).
loft: sections[{z,w,ht,hb,y,n}], segments, smooth
box: size[x,y,z], bevel
cylinder|cone: r (or r1,r2), length, segments
plate|fin: outline[[x,y],...], plane, thickness, bevel
shell: host, z0, z1, a0, a1, offset, thickness
Note the names: a cylinder uses "r" and "length", NOT "h", "height" or "radius".
The TOP LEVEL is exactly: {"name","units":"m","materials":{...},"parts":[...],"rigs":{...}}.
Materials are nested under "materials"; parts under "parts". Example skeleton:
{"name":"toy","units":"m","materials":{"brass":{"color":"#bb8645","metal":0.9,"rough":0.3}},
 "parts":[{"id":"body","type":"loft","material":"brass","pos":[0,0,0],"sections":[{"z":-0.07,"w":0.1,"ht":0.03,"hb":0.03,"y":0}]}],
 "rigs":{"winder":{"parts":["key_shaft"],"type":"hinge","axis":[0,0,-1],"pivot":[0,-0.016,-0.045],"limits":[0,1080]}}}`;

const BRIEF = (metrics) => `Reference: an orthographic 2x2 sheet (top, front, side, back) of ${metrics.name}.
Calibrated size: span ${metrics.span} m, height ${metrics.height} m, length ${metrics.length} m.
Landmarks measured from the sheet: feet on the floor at y -0.146; foot bells reach y -0.104; skirt rim y -0.088;
tin body y -0.072..0.030, 0.144 across; head is a ball 0.108 across centred at (0, 0.050, 0.024); head top y 0.104;
a winding key on the BACK at z -0.045..-0.100 with a bow 0.080 tall. Materials measured: teal enamel #396f66,
bright brass #bb8645, tarnished brass #7b532b, copper #9f673d.
Build the toy described above. The winding key belongs to a rig called "winder" (hinge about z, pivot
[0,-0.016,-0.045], limits [0,1080]) and its parts go in that rig.
Reply with the JSON spec only.
${SCHEMA}`;

async function ask(prompt) {
  const body = { model, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }], temperature: 0, max_tokens: 32000, ...(effort ? { reasoning_effort: effort } : {}) };
  const res = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  const msg = json.choices?.[0]?.message || {};
  return { status: res.status, content: msg.content || '', reasoning: msg.reasoning_content || '', finish: json.choices?.[0]?.finish_reason, usage: json.usage };
}

// tolerate a fenced or chatty reply: take the outermost {...} that parses
function extract(text) {
  // models often write JS arithmetic instead of a number; record that the normalisation ran
  const clean = text.replace(/^```(?:json)?/gm, '').replace(/```$/gm, '')
    .replace(/Math\.PI\s*\/\s*2/g, '1.5707963').replace(/Math\.PI/g, '3.1415927');
  for (let i = clean.indexOf('{'); i >= 0; i = clean.indexOf('{', i + 1)) {
    for (let j = clean.lastIndexOf('}'); j > i; j = clean.lastIndexOf('}', j - 1)) {
      try { return JSON.parse(clean.slice(i, j + 1)); } catch { /* keep shrinking */ }
    }
  }
  return null;
}

fs.mkdirSync(OUT, { recursive: true });
const transcript = [];
for (let run = 1; run <= runs; run++) {
  const dir = path.join(OUT, `run-${run}`);
  fs.rmSync(dir, { recursive: true, force: true });
  // candidate folders live inside HERE, so copy through a temp dir (a subtree cannot be copied into itself)
  const tmp = path.join(os.tmpdir(), `neko-submit-${process.pid}-${run}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.cpSync(HERE, tmp, { recursive: true, filter: (src) => !/[\\/](out|history)$/.test(src) });
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(tmp, dir, { recursive: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const f of ['spec.json', 'spec.candidate.json']) fs.rmSync(path.join(dir, f), { force: true });
  fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
  // the masks and dims the CLI needs, produced by the tool itself, not by the model
  cli(dir, ['profile', '{"view":"front","step":0.02}']);
  const dims = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).dims;
  const step = { model, run, at: new Date().toISOString(), dims };
  const reply = await ask(BRIEF({ ...dims, name: 'a small clockwork wind-up toy robot' }));
  Object.assign(step, { http: reply.status, finish: reply.finish, usage: reply.usage, effort, raw: reply.content, reasoning: reply.reasoning });
  // a model that spends the whole cap thinking is a real result, not a crash: keep it with its reason
  const spec = extract(reply.content);
  step.parsed = !!spec;
  step.normalised = /Math\.PI/.test(reply.content);
  if (!spec) {
    step.score = null;
    transcript.push(step);
    continue;
  }
  fs.writeFileSync(path.join(dir, 'spec.candidate.json'), JSON.stringify(spec, null, 2));
  const set = cli(dir, ['set-spec', '@' + path.join(dir, 'spec.candidate.json')]);
  step.setSpec = set.status;
  step.setSpecOut = set.out.slice(0, 4000);
  if (set.status !== 0) step.score = null;
  else {
    // bake, export and compare exactly as the main runner does
    for (const s of [['score', '{"res":256}'], ['bake', '{"style":"reference"}'], ['export', JSON.stringify({ format: 'glb', style: 'reference', allow_mismatch: true })]]) {
      const r = cli(dir, s);
      step[s[0]] = { status: r.status, out: r.out.slice(0, 3000) };
      if (r.status !== 0) break;
    }
    const ev = cli(dir, ['score', '{"res":256}']);
    const m = ev.out.match(/score[^0-9]*([0-9.]+)/i);
    step.score = m ? +m[1] : null;
    // the same evidence the baseline has: the scene GLB, lint, fixed-camera renders, the review views
    cli(dir, ['export-scene', JSON.stringify({ path: path.join(dir, 'out', 'export', 'scene.glb'), viewer: false })]);
    const lint = spawnSync('node', [CLI, dir, 'animation-lint', '{}'], { encoding: 'utf8' });
    fs.mkdirSync(path.join(dir, 'out', 'gates'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'out', 'gates', 'animation_lint.txt'), (lint.stdout || '') + (lint.stderr || ''));
    fs.writeFileSync(path.join(dir, 'out', 'gates', 'run-log.json'), JSON.stringify({ steps: [{ step: 'animation-lint', status: lint.status, argv: ['node', 'bin/neko3d.js', dir, 'animation-lint', '{}'], report: lint.stdout }] }, null, 2));
    fs.mkdirSync(path.join(dir, 'out', 'review'), { recursive: true });
    for (const view of ['top', 'front', 'back', 'side_left']) {
      const r = spawnSync('node', [CLI, dir, 'render', JSON.stringify({ views: [view], res: 400 })], { encoding: 'utf8' });
      const line = (r.stdout || '').trim().split('\n').at(-1);
      if (line && fs.existsSync(line)) fs.copyFileSync(line, path.join(dir, 'out', 'review', `model_${view}.png`));
    }
    const g = spawnSync('node', [path.join(HERE, 'gates.mjs'), '--json'], { encoding: 'utf8', cwd: dir, maxBuffer: 1 << 28 });
    try { step.gates = JSON.parse(g.stdout).gates.filter((x) => ['render-vs-reference', 'anim-ground-contact', 'glb-connectivity', 'glb-scale-sane', 'anim-lint-recorded', 'scene-table-contact'].includes(x.id)).map((x) => ({ id: x.id, ok: x.ok, detail: x.detail || x.error })); } catch { step.gates = null; }
  }
  transcript.push(step);
  fs.writeFileSync(path.join(OUT, 'transcript.json'), JSON.stringify(transcript, null, 2));
}
fs.writeFileSync(path.join(OUT, 'transcript.json'), JSON.stringify(transcript, null, 2));
const scores = transcript.map((t) => t.score).filter((v) => typeof v === 'number');
console.log(JSON.stringify({ model, runs, scored: scores.length, scores, transcript: path.join(OUT, 'transcript.json') }));
