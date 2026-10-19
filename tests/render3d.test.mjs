// The 3D renderer (CLAUDE.md, the 3D renderer): bodies are sculpted from the
// payload, deterministically, into valid skinned meshes; the simulation never
// sees three.js; and nothing that draws uses Math.random.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { sculpt } from '../src/render3d/sculpt.ts';
import { PARENT } from '../src/render3d/bind.ts';
import { dailyIsland } from '../src/sim/replay.ts';

const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const hash = s => { const h = createHash('sha256'); for (const k of ['pos', 'idx', 'col', 'skinI', 'skinW', 'uv', 'face']) h.update(Buffer.from(s.body[k].buffer)); for (const k of ['pos', 'idx', 'col']) h.update(Buffer.from(s.hair[k].buffer)); return h.digest('hex'); };

// figureOf lives beside buildOf in the 2D renderer, which is DOM-free at import.
const { figureOf } = await import('../src/render3d/figure.ts');

test('the simulation and core never import three or the 3D renderer', () => {
  for (const f of [...walk('src/sim'), ...walk('src/core')].filter(f => f.endsWith('.ts'))) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/from ['"]three['"]/.test(src), `${f} imports three`);
    assert.ok(!/render3d\//.test(src), `${f} imports the 3D renderer`);
  }
});

test('nothing that draws uses Math.random', () => {
  for (const f of [...walk('src/render'), ...walk('src/render3d')].filter(f => f.endsWith('.ts'))) {
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!code.includes('Math.random'), `${f} uses Math.random`);
  }
});

test('the sculptor and its worker stay free of three.js', () => {
  for (const f of ['src/render3d/sculpt.ts', 'src/render3d/bind.ts', 'src/render3d/sculpt.worker.ts'])
    assert.ok(!/from ['"]three['"]/.test(readFileSync(f, 'utf8')), `${f} imports three`);
});

const { cast, d } = dailyIsland(20261018);
const figs = d.everyone.map(v => figureOf(v, false)).concat([figureOf(d.everyone[0], true)]);

test('every body of the daily cast sculpts into a valid skinned mesh', () => {
  for (const f of figs) {
    const s = sculpt(f), b = s.body, nV = b.pos.length / 3;
    assert.ok(nV > 3000 && nV < 25000, `${f.hair} body has ${nV} vertices at stage detail`);
    assert.ok(s.hair.pos.length / 3 > 500, `${f.hair} hair has ${s.hair.pos.length / 3} vertices`);
    assert.equal(b.idx.length % 3, 0);
    for (const i of b.idx) assert.ok(i < nV);
    for (const i of b.face) assert.ok(i < nV);
    assert.ok(b.face.length > 300, 'there is a face to paint');
    for (let v = 0; v < nV; v++) {
      let w = 0;
      for (let q = 0; q < 4; q++) { w += b.skinW[v * 4 + q]; assert.ok(b.skinI[v * 4 + q] < PARENT.length); }
      if (Math.abs(w - 1) > 1e-4) assert.fail(`vertex ${v} weights sum to ${w}`);
    }
    for (const x of b.pos) assert.ok(Number.isFinite(x));
    for (const x of b.nor) assert.ok(Number.isFinite(x));
  }
  void cast;
});

test('close detail is finer than stage detail', () => {
  const a = sculpt(figs[0], 'stage').body.pos.length, b = sculpt(figs[0], 'close').body.pos.length;
  assert.ok(b > a * 1.8, `close ${b / 3} vs stage ${a / 3}`);
});

test('same figure, same bytes', () => {
  assert.equal(hash(sculpt(figs[0])), hash(sculpt(figs[0])));
  assert.notEqual(hash(sculpt(figs[0])), hash(sculpt(figs[1])));
});

test('accessories and iris come from the payload, and every style sculpts', () => {
  const base = figs[0];
  const styles = ['crop', 'long', 'bob', 'curls', 'cap', 'bun', 'unknown-style'];
  ['none', 'headband', 'goggles', 'earrings', 'bandana', 'wristband'].forEach((accessory, i) => {
    const hair = styles[i], bottom = i % 2 ? 'skirt' : 'trousers', top = ['tee', 'tank', 'long'][i % 3];
    const s = sculpt({ ...base, accessory, hair, bottom, top });
    assert.ok(s.body.pos.length > 0 && s.hair.pos.length > 0, `${accessory}/${hair}/${bottom}`);
  });
  assert.ok(sculpt({ ...base, hair: 'unknown-style' }).hair.pos.length > 0, 'an unknown style still gets hair');
  // The look decides it: same look, same picks, on every device.
  const again = figureOf(d.everyone[0], false);
  assert.equal(again.iris, figs[0].iris); assert.equal(again.accessory, figs[0].accessory);
});

test('the 3D overlay is see-through', () => {
  // The global canvas rule gives every canvas a background; the overlay that
  // carries emotes and name tags must override it or it hides the island.
  const css = readFileSync('src/ui/style.css', 'utf8');
  const rule = css.match(/\.stage-overlay\s*\{([^}]*)\}/);
  assert.ok(rule && /background:\s*transparent/.test(rule[1]), '.stage-overlay needs background:transparent');
});
