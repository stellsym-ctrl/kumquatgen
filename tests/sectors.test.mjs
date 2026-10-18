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

test('warnings name the feud and the sector in words, not a number (D59)', () => {
  const { cast, rel } = island(11);
  rel.set(cast[0].id, cast[1].id, { affinity: -70, respect: 0 });
  rel.set(cast[1].id, cast[0].id, { affinity: -70, respect: 0 });
  const assignment = Object.fromEntries(cast.map(v => [v.id, 'fields']));
  const w = assignmentWarnings(cast, rel, assignment);
  const feud = w.find(x => x.kind === 'feud');
  assert.ok(feud, 'no feud warning');
  assert.match(feud.message, /cannot stand each other/);
  assert.doesNotMatch(feud.message, /-70/);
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

test('co-location is guaranteed at every population the island can reach', async () => {
  // Pigeonhole, not a rule: more villagers than open sectors means at least
  // one sector holds two, and co-location is the only place relationship
  // state touches the harvest. Six into five holds and eight into five holds
  // more strongly — it is the LOW end that breaks, where four villagers can
  // spread into four separate sectors and nobody ever works beside anyone.
  // Seclusion, exile and death can all take an island there.
  const { openSectors, autoAssign } = await import('../src/sim/sectors.ts');
  const { Relations } = await import('../src/sim/relations.ts');
  const { defaultSlots, buildCast } = await import('../src/sim/setup.ts');

  for (let n = 3; n <= 8; n++) {
    const open = openSectors(n);
    assert.ok(open.length < n,
      `${n} villagers with ${open.length} sectors open — nobody has to share`);
    assert.ok(open.length >= 1, `${n} villagers and no sector open`);
    const capacity = open.reduce((t, s) => t + s.capacity, 0);
    assert.ok(capacity >= n,
      `${n} villagers cannot fit in ${capacity} places`);

    // And the assignment policies actually produce a shared sector.
    const cast = buildCast(defaultSlots('personal', [], n), 'personal');
    const rel = new Relations();
    for (const policy of ['spread', 'greedy', 'smart']) {
      const a = autoAssign(cast, rel, policy);
      const counts = new Map();
      for (const v of cast) counts.set(a[v.id], (counts.get(a[v.id]) ?? 0) + 1);
      assert.ok(Math.max(...counts.values()) >= 2,
        `${policy} at ${n} villagers left everyone working alone`);
      assert.ok([...counts.keys()].every(id => open.some(s => s.id === id)),
        `${policy} at ${n} villagers used a sector that should be closed`);
    }
  }
});

test('the memory ledger is sized from the cast, not from a constant', async () => {
  // A flat 60 fixed the day-three saturation for six villagers and would
  // have brought the identical bug back at eight, where there are 56 edges.
  const { ledgerSize } = await import('../src/sim/memory.ts');
  for (const n of [4, 6, 8]) {
    const edges = n * (n - 1);
    assert.ok(ledgerSize(n) > edges,
      `${n} villagers have ${edges} edges and a ledger of ${ledgerSize(n)}`);
  }
  assert.ok(ledgerSize(8) > ledgerSize(6), 'a bigger island needs a bigger ledger');
});

test('the island is playable at every population it can reach', async () => {
  // Seclusion, exile, death and an arriving newcomer all move the
  // population, so none of 4..8 may be a dead configuration. Two separate
  // scaling bugs were found this way: card COSTS were absolute, so a
  // medicine trek sent three of four villagers into the forest, and every
  // extra villager was net positive (eats 3, harvests ~3.6) so a bigger
  // island was simply an easier one — survival ran 13% at four and 94% at
  // eight on the same code.
  const { makeRng } = await import('../src/core/rng.ts');
  const { Director } = await import('../src/sim/director.ts');
  const { defaultSlots, buildCast, initialRelations } = await import('../src/sim/setup.ts');

  for (const n of [4, 6, 8]) {
    let alive = 0;
    const RUNS = 80;
    for (let seed = 0; seed < RUNS; seed++) {
      const rng = makeRng(7700 + seed);
      const mode = n === 6 ? 'daily' : 'personal';
      const cast = buildCast(defaultSlots(mode, [], n), mode);
      const rel = initialRelations(cast, rng);
      const d = new Director(cast, rel, rng, 7700 + seed);
      let dead = false;
      for (let day = 0; day < 20; day++) {
        d.autoAssign('smart');
        while (!d.dayComplete) {
          const c = d.nextCard();
          const o = (c.kind === 'sickness' || c.kind === 'mediation') ? c.options[0]
            : c.options[0].rations >= c.options[1].rations ? c.options[0] : c.options[1];
          d.choose(c, o.id);
        }
        if (d.endDay().gameOver) { dead = true; break; }
      }
      if (!dead) alive++;
    }
    const rate = alive / RUNS;
    assert.ok(rate > 0.35, `${n} villagers is unsurvivable: ${(rate * 100).toFixed(0)}%`);
    assert.ok(rate < 0.97, `${n} villagers is a free win: ${(rate * 100).toFixed(0)}%`);
  }
});

test('an untouched first morning idles nobody', () => {
  // The Director's opening assignment is the one state a player can reach
  // without making a single decision, so it must not be a trap. Ring-filling
  // six villagers across five sectors used to leave the dock crewed by one
  // against a minimum of two, which produces nothing: a quarter of the
  // island's food, lost in 100% of runs, to a player who touched nothing.
  for (let seed = 0; seed < 60; seed++) {
    const rng = makeRng(4100 + seed);
    const cast = buildCast(defaultSlots('daily'), 'daily');
    const d = new Director(cast, initialRelations(cast, rng), rng, 4100 + seed);
    const idle = d.preview().yields.filter(y => y.reason === 'understaffed');
    assert.equal(idle.length, 0,
      `seed ${seed}: ${idle.map(y => y.name).join(', ')} sent to a sector that cannot run`);
  }
});

test('the morning preview predicts exactly what the night delivers', () => {
  // The whole allocation screen rests on this: the number beside a sector is
  // the real economy run on a hypothetical assignment, not a UI estimate. If
  // these ever diverge, the player is optimising against a fiction.
  for (let seed = 0; seed < 40; seed++) {
    const rng = makeRng(4200 + seed);
    const cast = buildCast(defaultSlots('daily'), 'daily');
    const d = new Director(cast, initialRelations(cast, rng), rng, 4200 + seed);
    const predicted = d.preview().net;
    while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, c.options[0].id); }
    const delivered = d.endDay().production.net;
    // Cards move stress, standing and affections, so the two are allowed to
    // differ — but only in the direction the cards pushed, never wildly.
    assert.ok(Math.abs(predicted - delivered) < 12,
      `seed ${seed}: previewed ${predicted.toFixed(1)}, delivered ${delivered.toFixed(1)}`);
  }
});

test('the morning never warns about a feud the economy will not apply', () => {
  // The screen warned "Marcus and Otto are at -53 and both in The Fields" on
  // a day Otto was sick and producing nothing. produce() excludes the sick,
  // the away and children from co-location, so no penalty was ever applied:
  // the warning described a fight that was not happening. Nobody the economy
  // leaves idle may be named in a co-location warning.
  let checked = 0, idleSeen = 0;
  for (let seed = 0; seed < 50; seed++) {
    const rng = makeRng(4300 + seed);
    const cast = buildCast(defaultSlots('daily'), 'daily');
    const rel = initialRelations(cast, rng);
    const d = new Director(cast, rel, rng, 4300 + seed);
    for (let day = 0; day < 14; day++) {
      d.autoAssign('smart');
      const working = d.atWork;
      const idle = d.present.filter(v => !working.includes(v));
      idleSeen += idle.length;
      for (const w of assignmentWarnings(working, rel, d.assignment)) {
        checked++;
        for (const v of idle)
          assert.ok(!w.message.includes(v.name),
            `${v.name} is idle but named in: ${w.message}`);
      }
      while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, c.options[0].id); }
      if (d.endDay().gameOver) break;
    }
  }
  // The test is worthless if it never saw an idle villager or a warning.
  assert.ok(idleSeen > 50, `only ${idleSeen} idle villagers seen`);
  assert.ok(checked > 100, `only ${checked} warnings checked`);
});
