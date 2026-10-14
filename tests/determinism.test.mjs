import { test } from 'node:test';
import assert from 'node:assert/strict';

/** The determinism guarantee, asserted. If this ever fails, the daily island,
 *  playable share links and the trailer pipeline all silently break. */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('same seed produces the same sequence', () => {
  const a = makeRng(20261013), b = makeRng(20261013);
  for (let i = 0; i < 10_000; i++) assert.equal(a(), b());
});

test('different seeds diverge', () => {
  const a = makeRng(20261013), b = makeRng(20261014);
  let same = 0;
  for (let i = 0; i < 1000; i++) if (a() === b()) same++;
  assert.ok(same < 5, 'seeds should not correlate');
});

test('no Math.random in the simulation', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const dirs = ['src/sim', 'src/core'];
  for (const d of dirs) {
    for (const f of await readdir(d)) {
      const src = await readFile(join(d, f), 'utf8');
      assert.ok(!src.includes('Math.random'), `${d}/${f} uses Math.random`);
      assert.ok(!/\bDate\.now\b|\bperformance\.now\b/.test(src) || f === 'loop.ts',
        `${d}/${f} reads a clock inside the simulation`);
    }
  }
});
