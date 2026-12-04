// Unit proof for the gate evidence rules, with no render cost.
// Each rule is shown failing on the bad thing it exists to catch, then
// passing on the good shape. Fakes are filesystem predicates and PNG bytes,
// not the gate bodies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shotPngs, imageDigest, compareShootManifests, contactBounds, lintRecord } from './gate-lib.mjs';

const ROOT = '/out/shots';
const line = (paths) => paths.join('\n  ');
const existsIn = (set) => (f) => set.has(f);

test('shotPngs keeps only existing PNGs inside this shots folder', () => {
  const good = ['/out/shots/s1/color_0000.png', '/out/shots/s1/color_0001.png'];
  const stdout = line([...good, '/out/shots/old/s1/color_0000.png', '/out/shots/s1/.hidden.txt', '/elsewhere/x.png']);
  const got = shotPngs(stdout, ROOT, existsIn(new Set([...good, '/out/shots/old/s1/color_0000.png', '/elsewhere/x.png'])));
  // an older take under the same root is still a path the CLI returned; the folder is what
  // the runner wipes, so keeping it is correct and /elsewhere is not
  assert.deepEqual(got, [...good, '/out/shots/old/s1/color_0000.png'].sort());
  assert.ok(!got.includes('/elsewhere/x.png'));
});

test('shotPngs returns nothing for prose with no paths, and dedupes repeats', () => {
  assert.deepEqual(shotPngs('s1: a shot\n  nothing here', ROOT, () => true), []);
  const dup = line(['/out/shots/s1/a.png', '/out/shots/s1/a.png']);
  assert.deepEqual(shotPngs(dup, ROOT, () => true), ['/out/shots/s1/a.png']);
});

test('shotPngs drops paths the CLI printed but did not write', () => {
  const got = shotPngs(line(['/out/shots/s1/a.png', '/out/shots/s1/ghost.png']), ROOT, existsIn(new Set(['/out/shots/s1/a.png'])));
  assert.deepEqual(got, ['/out/shots/s1/a.png']);
});

test('imageDigest fails a malformed or empty image instead of hashing it', () => {
  const ok = (file) => ({ W: 1, H: 1, data: new Uint8Array([1, 2, 3, 4]) });
  assert.match(imageDigest(ok, 'a.png'), /^[0-9a-f]{64}$/);
  assert.throws(() => imageDigest(() => ({ W: 0, H: 0, data: new Uint8Array() }), 'b.png'), /empty or malformed/);
});

test('compareShootManifests is order-sensitive and content-sensitive', () => {
  const a = [{ file: 's1/a.png', hash: 'x' }, { file: 's1/b.png', hash: 'y' }];
  assert.equal(compareShootManifests(a, a.map((e) => ({ ...e }))), true);
  assert.equal(compareShootManifests(a, [a[1], a[0]]), false);
  assert.equal(compareShootManifests(a, [a[0], { file: 's1/b.png', hash: 'z' }]), false);
});

test('contactBounds fails a toy that floats steadily above the table', () => {
  // the bug the old check had: min == max, so "no excursion" looked like contact
  assert.throws(() => contactBounds([1.4698, 1.48, 1.49], 0.745), /misses tabletop/);
  const ok = contactBounds([0.7435, 0.745, 0.7451], 0.745);
  assert.equal(ok.min, 0.7435);
});

test('contactBounds fails sinking past the tolerance and non-finite heights', () => {
  assert.throws(() => contactBounds([0.7282, 0.745], 0.745), /misses tabletop/);
  assert.throws(() => contactBounds([0.745, NaN], 0.745), /non-finite/);
  assert.throws(() => contactBounds([], 0.745), /no sampled/);
});

function lintStep(over = {}) {
  return { step: 'animation-lint', status: 0, argv: ['node', 'bin/neko3d.js', 'bench/x', 'animation-lint', '{}'], ...over };
}

test('lintRecord accepts only a successful real CLI invocation', () => {
  assert.doesNotThrow(() => lintRecord(lintStep()));
  assert.throws(() => lintRecord(), /no successful/);
  assert.throws(() => lintRecord(lintStep({ status: 2 })), /no successful/);
  assert.throws(() => lintRecord(lintStep({ argv: ['node', 'other.js', 'animation-lint'] })), /no successful/);
});

test('lintRecord fails an invocation that switched its own checks off', () => {
  assert.throws(() => lintRecord(lintStep({ argv: ['node', 'bin/neko3d.js', 'bench/x', 'animation-lint', '{"lint":false}'] })), /disables lint/);
});
