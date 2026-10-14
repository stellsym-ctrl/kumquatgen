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

test('building the evening report does not advance the simulation', async () => {
  const { makeRng, range } = await import('../src/core/rng.ts');
  const { Relations } = await import('../src/sim/relations.ts');
  const { Director } = await import('../src/sim/director.ts');
  const { buildReport } = await import('../src/sim/report.ts');
  const { defaultSlots, buildCast } = await import('../src/sim/setup.ts');

  const play = (withReports) => {
    const rng = makeRng(4242);
    const cast = buildCast(defaultSlots('daily'), 'daily');
    const rel = new Relations();
    for (const a of cast) for (const b of cast) {
      if (a === b) continue;
      rel.set(a.id, b.id, { affinity: range(rng, -30, 35), respect: range(rng, -30, 45) });
    }
    const d = new Director(cast, rel, rng, 4242);
    for (let day = 0; day < 10; day++) {
      while (!d.dayComplete) {
        const c = d.nextCard();
        d.choose(c, c.options[Math.floor(rng() * 2)].id);
      }
      const s = d.endDay();
      if (withReports) buildReport({ summary: s, cast, memories: d.burnBook, seed: 4242 });
      if (s.gameOver) break;
    }
    return JSON.stringify(rel.toJSON());
  };

  // If rendering touches the simulation's stream, these diverge — and every
  // content edit becomes a balance change.
  assert.equal(play(true), play(false));
});
