import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/core/rng.ts';
import { HOSTILE } from '../src/sim/relations.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { SECTORS, autoAssign, assignmentWarnings, crowding, sectorById } from '../src/sim/sectors.ts';
import { produce } from '../src/sim/economy.ts';

const island = (seed = 1) => {
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  return { rng, cast, rel: initialRelations(cast, rng) };
};

test('every villager is assigned, under every policy', () => {
  const { cast, rel } = island();
  for (const policy of ['spread', 'greedy', 'smart']) {
    const a = autoAssign(cast, rel, policy);
    for (const v of cast)
      assert.ok(SECTORS.some(s => s.id === a[v.id]), `${v.name} unassigned under ${policy}`);
  }
});

test('six villagers into five sectors always doubles one up', () => {
  const { cast, rel } = island();
  const a = autoAssign(cast, rel, 'spread');
  const counts = new Map();
  for (const v of cast) counts.set(a[v.id], (counts.get(a[v.id]) ?? 0) + 1);
  assert.ok(Math.max(...counts.values()) >= 2, 'arithmetic should force a co-location');
});

test('the smart policy never co-locates a hostile pair when it can avoid it', () => {
  const { cast, rel } = island(5);
  for (const a of cast) for (const b of cast)
    if (a !== b) rel.set(a.id, b.id, { affinity: a.id < b.id ? -80 : -80, respect: 0 });
  // Everyone hates everyone: unavoidable. The policy must still place everyone.
  const all = autoAssign(cast, rel, 'smart');
  assert.equal(Object.keys(all).length, cast.length);

  const { cast: c2, rel: r2 } = island(6);
  r2.set(c2[0].id, c2[1].id, { affinity: -90, respect: 0 });
  r2.set(c2[1].id, c2[0].id, { affinity: -90, respect: 0 });
  const a2 = autoAssign(c2, r2, 'smart');
  assert.notEqual(a2[c2[0].id], a2[c2[1].id], 'smart put a hostile pair together with room to spare');
});

test('a feud in a sector actually costs the harvest', () => {
  const { cast, rel } = island(9);
  const assignment = Object.fromEntries(cast.map(v => [v.id, 'fields']));
  const calm = produce(cast, rel, { offWork: new Set(), sick: null, assignment });
  rel.set(cast[0].id, cast[1].id, { affinity: -90, respect: 0 });
  rel.set(cast[1].id, cast[0].id, { affinity: -90, respect: 0 });
  const feuding = produce(cast, rel, { offWork: new Set(), sick: null, assignment });
  assert.ok(feuding.produced < calm.produced, 'a feud must reduce output');
  assert.ok(feuding.halted.length > 0, 'the halt must be reported');
});

test('a sector below its minimum crew produces nothing', () => {
  const { cast, rel } = island(3);
  const dock = sectorById('dock');
  assert.ok(dock.needs >= 2);
  const assignment = Object.fromEntries(cast.map((v, i) => [v.id, i === 0 ? 'dock' : 'fields']));
  const p = produce(cast, rel, { offWork: new Set(), sick: null, assignment });
  const lone = p.yields.find(y => y.villager === cast[0].id);
  assert.equal(lone.amount, 0);
  assert.equal(lone.reason, 'understaffed');
});

test('crowding past capacity costs, but never to zero', () => {
  const fields = sectorById('fields');
  assert.equal(crowding(fields, fields.capacity), 1);
  assert.ok(crowding(fields, fields.capacity + 1) < 1);
  assert.ok(crowding(fields, 6) >= 0.5);
});

test('warnings name the feud, the sector and the number', () => {
  const { cast, rel } = island(11);
  rel.set(cast[0].id, cast[1].id, { affinity: -70, respect: 0 });
  rel.set(cast[1].id, cast[0].id, { affinity: -70, respect: 0 });
  const assignment = Object.fromEntries(cast.map(v => [v.id, 'fields']));
  const w = assignmentWarnings(cast, rel, assignment);
  const feud = w.find(x => x.kind === 'feud');
  assert.ok(feud, 'no feud warning');
  assert.match(feud.message, /-70/);
  assert.match(feud.message, /Fields/);
});

test('assignments persist until changed', () => {
  const { rng, cast, rel } = island(13);
  const d = new Director(cast, rel, rng, 13);
  d.assign(cast[0].id, 'ridge');
  const before = { ...d.assignment };
  while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, c.options[0].id); }
  d.endDay();
  assert.deepEqual(d.assignment, before, 'a day should not silently reshuffle the island');
});

test('smart assignment beats spread — the mechanic is a decision', () => {
  // 400 seeds, not 120. The gap is about six points, and at 120 seeds the
  // noise is wider than that: this read 72% against 73% and failed on a
  // difference it could not resolve either way. Checked at n=1000, the
  // ordering is smart 73%, greedy 72%, spread 67%.
  const RUNS = 400;
  // Twenty days, because that is the island now. At twelve the rebalanced
  // economy is a cakewalk for every policy — 96/96/94 — and the assignment
  // screen measures nothing. At twenty: smart 66%, greedy 57%, spread 48%.
  const DAYS = 20;
  const survive = (policy) => {
    let alive = 0;
    for (let seed = 0; seed < RUNS; seed++) {
      const rng = makeRng(3000 + seed);
      const cast = buildCast(defaultSlots('daily'), 'daily');
      const rel = initialRelations(cast, rng);
      const d = new Director(cast, rel, rng, 3000 + seed);
      let dead = false;
      for (let day = 0; day < DAYS; day++) {
        d.autoAssign(policy);
        while (!d.dayComplete) {
          const c = d.nextCard();
          // Must match the skilled player in tools/economy.ts: answer every
          // crisis, mediate a real feud, otherwise protect the stockpile.
          // A player who ignores the trek dies of neglect whatever the
          // assignment, which measures nothing.
          const o = (c.kind === 'sickness' || c.kind === 'mediation')
            ? c.options[0]
            : (c.options[0].rations >= c.options[1].rations ? c.options[0] : c.options[1]);
          d.choose(c, o.id);
        }
        if (d.endDay().gameOver) { dead = true; break; }
      }
      if (!dead) alive++;
    }
    return alive / RUNS;
  };
  const smart = survive('smart'), spread = survive('spread');
  assert.ok(smart - spread > 0.02,
    `smart ${(smart * 100).toFixed(0)}% did not clearly beat spread ${(spread * 100).toFixed(0)}%`);
});
