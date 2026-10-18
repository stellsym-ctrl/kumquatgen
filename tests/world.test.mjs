import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, range } from '../src/core/rng.ts';
import { Relations } from '../src/sim/relations.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast } from '../src/sim/setup.ts';

function play(seed, days) {
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = new Relations();
  for (const a of cast) for (const b of cast) {
    if (a === b) continue;
    rel.set(a.id, b.id, { affinity: range(rng, -30, 35), respect: range(rng, -30, 45) });
  }
  const d = new Director(cast, rel, rng, seed);
  const builds = [];
  const cleanses = [];
  for (let i = 0; i < days; i++) {
    while (!d.dayComplete) {
      const c = d.nextCard();
      // Always take the option that changes the world, to stress it.
      const opt = c.options.find(o => o.world?.length) ?? c.options[0];
      // Only cabanas and cleanses: the arcs also record that they have
      // been played (`favour`, `ultimatum`, `storm`), and those are not builds.
      if (opt.world) for (const w of opt.world.filter(w => w.op !== 'build' || w.kind === 'cabana'))
        (w.op === 'build' ? builds : cleanses).push(`${w.op === 'build' ? w.owner : w.who}@d${d.state.day}`);
      d.choose(c, opt.id);
    }
    const s = d.endDay();
    if (s.gameOver) break;
  }
  return { d, builds, cleanses };
}

test('nobody is asked for a second cabana', () => {
  for (const seed of [1, 7, 42, 99, 2026]) {
    const { builds } = play(seed, 14);
    const owners = builds.map(b => b.split('@')[0]);
    assert.equal(new Set(owners).size, owners.length,
      `a cabana was built twice for the same villager: ${builds.join(', ')}`);
  }
});

test('a cleanse runs three days and is not re-announced while active', () => {
  for (const seed of [3, 11, 55]) {
    const { cleanses } = play(seed, 14);
    const byWho = new Map();
    for (const c of cleanses) {
      const [who, day] = c.split('@d');
      const prev = byWho.get(who);
      if (prev !== undefined)
        assert.ok(Number(day) - prev > 3,
          `${who} re-announced a cleanse on day ${day}, ${Number(day) - prev} days after day ${prev}`);
      byWho.set(who, Number(day));
    }
  }
});

test('conditions expire', () => {
  const { d } = play(42, 14);
  for (const c of d.world.conditions)
    assert.ok(c.until > d.state.day - 1, 'an expired condition is still in the world');
});

test('card weights never draw from the random stream', async () => {
  // weight() runs for every generator during selection. A draw there makes
  // the stream depend on how many generators happen to apply.
  const { GENERATORS } = await import('../src/sim/cards.ts');
  const { World } = await import('../src/sim/world.ts');
  const { Threads } = await import('../src/sim/threads.ts');
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = new Relations();
  for (const a of cast) for (const b of cast) if (a !== b) rel.set(a.id, b.id, { affinity: -60, respect: 0 });
  let draws = 0;
  const ctx = {
    day: 3, rng: () => { draws++; return 0.5; }, cast, roster: cast, rel, memories: [],
    threads: new Threads(), away: [],
    pending: () => ({ kind: 'compatible', about: cast[0].name,
      slot: { name: 'Sol', traits: ['kind', 'patient'], look: cast[0].look, home: 'fields' } }),
    settled: () => [],
    orphans: () => [],
    rations: 100, sickId: cast[0].id, world: new World(), recentCast: [], avoid: [], due: () => undefined,
    by: id => cast.find(v => v.id === id)
  };
  for (const g of GENERATORS) g.weight(ctx);
  assert.equal(draws, 0, `weight() drew from the stream ${draws} times`);
});
