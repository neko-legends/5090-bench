// Independent result readers, separately testable without doing a costly render.
// The benchmark reads the actual CLI output; it never infers a successful render
// from the presence of a directory or a string in its own source.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export function shotPngs(stdout, shotsRoot, exists = fs.existsSync) {
  const root = path.resolve(shotsRoot) + path.sep;
  const paths = [...new Set((String(stdout).match(/\/[^\s:]+\.png/g) || [])
    .map((f) => path.resolve(f)))]
    .filter((f) => f.startsWith(root) && !f.includes(`${path.sep}det_`) && exists(f));
  return paths.sort();
}

export function imageDigest(readPNG, file) {
  const image = readPNG(file);
  if (!(image.W > 0) || !(image.H > 0) || image.data.length !== image.W * image.H * 4) throw new Error(`empty or malformed PNG ${file}`);
  return sha256(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength));
}

export function compareShootManifests(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function contactBounds(values, tableTop, tolerance = 0.004) {
  let min = Infinity, max = -Infinity;
  for (const y of values) {
    if (!Number.isFinite(y)) throw new Error('non-finite contact height');
    min = Math.min(min, y); max = Math.max(max, y);
  }
  if (!values.length) throw new Error('no sampled contact height');
  if (Math.abs(min - tableTop) > tolerance || Math.abs(max - tableTop) > tolerance) throw new Error(`lowest vertex ${min}..${max} misses tabletop ${tableTop}`);
  return { min, max };
}

export function lintRecord(step) {
  if (!step || step.status !== 0 || step.argv?.[1] !== 'bin/neko3d.js') throw new Error('no successful animation-lint invocation through neko3d');
  const i = step.argv.indexOf('animation-lint');
  const args = i >= 0 ? JSON.parse(step.argv[i + 1] || '{}') : {};
  if (args.lint === false) throw new Error('the actual invocation disables lint');
  return { report: step.report, errors: step.errors, warnings: step.warnings };
}
