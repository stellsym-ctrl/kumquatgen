import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Threads } from '../src/sim/threads.ts';
import { makeRng } from '../src/core/rng.ts';
import { GENERATORS } from '../src/sim/cards.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';

const cast = () => buildCast(defaultSlots('daily'), 'daily');

test('a thread has a subject, a date and a clock', () => {
  const t = new Threads();
  t.apply([{ op: 'open', kind: 'missing', subject: 'v2', days: 3, state: { searched: false } }], 5);
  const live = t.active('missing');
  assert.equal(live.length, 1);
  assert.equal(live[0].subject, 'v2');
  assert.equal(live[0].since, 5);
  assert.equal(live[0].deadline, 8);
  assert.equal(t.age(live[0], 7), 2);

  // Opening the same arc twice for the same villager is a no-op, not a dupe.
  t.apply([{ op: 'open', kind: 'missing', subject: 'v2', days: 3 }], 6);
  assert.equal(t.active('missing').length, 1);
  assert.equal(t.active('missing')[0].since, 5, 'the original date survives');
});

test('running out of time is a beat, not a resolution', () => {
  const t = new Threads();
  t.apply([{ op: 'open', kind: 'missing', subject: 'v1', days: 2 }], 1);
  assert.equal(t.tick(2).length, 0, 'not due yet');
  assert.equal(t.tick(3).length, 1, 'due');
  assert.equal(t.active('missing').length, 1,
    'the arc stays open — the director decides what the deadline costs');
  t.apply([{ op: 'close', kind: 'missing', subject: 'v1' }], 4);
  assert.equal(t.active().length, 0);
});

test('state is mutable, plain, and survives a save', () => {
  const t = new Threads();
  t.apply([{ op: 'open', kind: 'knife', subject: 'v0', state: { concealed: true } }], 2);
  t.apply([{ op: 'set', kind: 'knife', subject: 'v0', key: 'beats', value: 3 }], 4);
  assert.equal(t.find('knife', 'v0').state.beats, 3);

  // ?capture and the daily island both need a story to replay identically,
  // so the arcs have to round-trip through JSON with nothing lost.
  const saved = JSON.parse(JSON.stringify(t.toJSON()));
  const loaded = new Threads();
  loaded.load(saved);
  assert.deepEqual(loaded.active(), t.active());
  assert.equal(loaded.find('knife', 'v0').state.concealed, true);

  // And loading must deep-copy, or two Threads share one state object.
  loaded.apply([{ op: 'set', kind: 'knife', subject: 'v0', key: 'beats', value: 9 }], 5);
  assert.equal(t.find('knife', 'v0').state.beats, 3, 'load() must not alias');
});

test('only some arcs take a villager out of camp', () => {
  const t = new Threads();
  t.apply([
    { op: 'open', kind: 'knife', subject: 'v0' },
    { op: 'open', kind: 'missing', subject: 'v1' },
    { op: 'open', kind: 'seclusion', subject: 'v2' }
  ], 1);
  const away = t.awayNow().sort();
  assert.deepEqual(away, ['v1', 'v2'],
    'a hidden knife does not remove you from the island');
});

test('weight() may read the threads but must not touch them', () => {
  // The existing rule is that weight() draws nothing from the rng stream,
  // because presentation must never consume the simulation's randomness.
  // Threads are the same hazard one level up: a generator that mutated an
  // arc while being WEIGHED would advance a story that never got picked.
  const c = cast();
  const rng = makeRng(31);
  const rel = initialRelations(c, rng);
  const d = new Director(c, rel, rng, 31);
  d.threads.apply([{ op: 'open', kind: 'missing', subject: c[1].id, days: 3, state: { n: 1 } }], 1);

  const ctx = d['ctx']();
  const before = JSON.stringify(d.threads.toJSON());
  let draws = 0;
  const counted = { ...ctx, rng: () => { draws++; return 0.5; } };
  for (const gen of GENERATORS) gen.weight(counted);

  assert.equal(draws, 0, 'a weight() drew from the random stream');
  assert.equal(JSON.stringify(d.threads.toJSON()), before,
    'a weight() changed a story arc');
});

test('an absent villager is not assigned, does not produce, and is not cast', () => {
  const c = cast();
  const rng = makeRng(77);
  const rel = initialRelations(c, rng);
  const d = new Director(c, rel, rng, 77);
  const gone = c[3].id;
  d.threads.apply([{ op: 'open', kind: 'missing', subject: gone, days: 4 }], 1);

  assert.deepEqual(d.away, [gone]);
  assert.ok(!d.present.some(v => v.id === gone));

  d.autoAssign('smart');
  assert.equal(d.assignment[gone], undefined, 'an absent villager was given a sector');

  let seen = 0;
  for (let i = 0; i < 40; i++) {
    const card = d.nextCard();
    if (card.cast.includes(gone)) seen++;
    d.choose(card, card.options[0].id);
  }
  assert.equal(seen, 0, 'an absent villager was cast in a camp situation');

  const s = d.endDay();
  const row = s.production.yields.find(y => y.villager === gone);
  assert.equal(row.reason, 'away');
  assert.equal(row.amount, 0);
});

test('somebody who walked out stops eating the stockpile', () => {
  const c = cast();
  const rng = makeRng(78);
  const rel = initialRelations(c, rng);
  const d = new Director(c, rel, rng, 78);
  d.autoAssign('smart');
  while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
  const before = d.endDay().production.consumed;

  const d2 = new Director(cast(), initialRelations(cast(), makeRng(78)), makeRng(78), 78);
  d2.threads.apply([{ op: 'open', kind: 'seclusion', subject: 'v4' }], 1);
  d2.autoAssign('smart');
  while (!d2.dayComplete) { const k = d2.nextCard(); d2.choose(k, k.options[0].id); }
  const after = d2.endDay().production.consumed;
  assert.ok(after < before, `seclusion did not reduce consumption: ${before} -> ${after}`);

  // But a missing villager still eats — nobody has noticed they are gone.
  const d3 = new Director(cast(), initialRelations(cast(), makeRng(78)), makeRng(78), 78);
  d3.threads.apply([{ op: 'open', kind: 'missing', subject: 'v4', days: 4 }], 1);
  d3.autoAssign('smart');
  while (!d3.dayComplete) { const k = d3.nextCard(); d3.choose(k, k.options[0].id); }
  assert.equal(d3.endDay().production.consumed, before,
    'a missing villager should still be counted at mealtimes');
});

test('somebody who is not in camp does not speak in the evening group chat', async () => {
  // The bystander is drawn from the roster, so a missing villager chatting
  // about the harvest would have happened on every day of every such arc.
  // It is the fastest way to break the fiction the whole game runs on.
  const { buildReport } = await import('../src/sim/report.ts');
  const c = cast();
  const rng = makeRng(404);
  const rel = initialRelations(c, rng);
  const d = new Director(c, rel, rng, 404);
  const gone = c[2].id;
  d.threads.apply([{ op: 'open', kind: 'missing', subject: gone, days: 4 }], 1);

  for (let day = 0; day < 6; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
    const s = d.endDay();
    const lines = buildReport({ summary: s, cast: c, memories: d.burnBook, seed: 404, away: d.away });
    const absent = d.away;
    for (const m of lines) {
      if (!m.from) continue;
      assert.ok(!absent.includes(m.from),
        `${m.from} spoke on day ${s.day} while not in camp`);
    }
    if (s.gameOver) break;
  }
});

test('a stranger never arrives wearing somebody else’s name', async () => {
  // Indexing the name by who is PRESENT handed the island a second Bea
  // while the first one was up the ridge. The roster is what is taken.
  const { pendingNewcomer } = await import('../src/sim/setup.ts');
  const c = cast();
  for (let seed = 0; seed < 40; seed++) {
    // Pretend two villagers are away, so `present` is short.
    const present = c.slice(0, 4);
    const p = pendingNewcomer(seed, 9, present, c[0], c.map(v => v.name));
    assert.ok(!c.some(v => v.name === p.slot.name),
      `the stranger arrived calling themselves ${p.slot.name}`);
    assert.notEqual(p.slot.traits[0], p.slot.traits[1]);
  }
});

test('the same island meets the same stranger', async () => {
  const { pendingNewcomer } = await import('../src/sim/setup.ts');
  const c = cast();
  const a = pendingNewcomer(4242, 8, c, c[0]);
  const b = pendingNewcomer(4242, 8, c, c[0]);
  assert.deepEqual(a, b, 'the stranger is not seed-derived');
  assert.notDeepEqual(a, pendingNewcomer(4243, 8, c, c[0]));
  // And both kinds are reachable.
  const kinds = new Set();
  for (let s = 0; s < 40; s++) kinds.add(pendingNewcomer(s, 8, c, c[0]).kind);
  assert.equal(kinds.size, 2, 'only one kind of stranger ever arrives');
});

test('walking out and being refused leaves somebody out there', async () => {
  const { standing, DISGRACED } = await import('../src/sim/standing.ts');
  const { Relations } = await import('../src/sim/relations.ts');
  const c = cast();
  const rel = new Relations();
  // Everyone has written off v2 and nobody likes them.
  for (const a of c) for (const b of c) if (a !== b)
    rel.set(a.id, b.id, { affinity: 10, respect: 20 });
  for (const o of c) if (o !== c[2]) rel.set(o.id, c[2].id, { affinity: -70, respect: -80 });
  const d = new Director(c, rel, makeRng(31), 31);
  d.state.day = 8;
  assert.ok(standing(c, rel, c[2].id) <= DISGRACED, 'the fixture should have a pariah');

  // Find the seclusion card and let them go.
  let card = null;
  for (let i = 0; i < 60 && !card; i++) {
    const k = d.nextCard();
    if (k.kind === 'seclusion') card = k; else d.choose(k, k.options[0].id);
    if (d.dayComplete) { d.endDay(); d.state.day = 8; }
  }
  assert.ok(card, 'no seclusion card in sixty draws with a pariah on the island');
  assert.equal(card.roles.leaver, c[2].id, 'the wrong villager walked out');
  d.choose(card, 'go');
  assert.ok(d.away.includes(c[2].id));
  assert.equal(d.threads.active('seclusion').length, 1);
});

test('the knife is near-miss by default and lethal only at the extreme', async () => {
  // D37: near-miss in most cases, lethal when the hostility behind it is
  // extreme, so the game is neither too easy nor predictable. The bar is
  // GRIEVANCE WEIGHT, because affinity is clamped at -100 and 81% of
  // twenty-day runs bottom out there — it cannot tell a real feud from a
  // bad week, which is D39's finding arriving in a second place.
  const { KNIFE_LETHAL, KNIFE_TRIGGER, GENERATORS } = await import('../src/sim/cards.ts');
  assert.ok(KNIFE_LETHAL > KNIFE_TRIGGER * 0.5,
    'the lethal bar must be meaningfully above where the knife comes out');
  assert.ok(GENERATORS.some(g => g.kind === 'knife'));
  assert.ok(GENERATORS.some(g => g.kind === 'reckoning'));

  // A concealed knife over a mild grudge must not be able to kill anybody.
  const { Relations } = await import('../src/sim/relations.ts');
  const c = cast();
  const rel = new Relations();
  for (const a of c) for (const b of c) if (a !== b) rel.set(a.id, b.id, { affinity: 5, respect: 10 });
  const d = new Director(c, rel, makeRng(55), 55);
  d.state.day = 9;
  d.threads.apply([{ op: 'open', kind: 'knife', subject: c[0].id, days: 7,
                     state: { target: c[1].id } }], 9);
  // Past the window, so the timeout path fires rather than the grudge path:
  // with a mild grudge the knife still has to come out eventually, and when
  // it does it must not be able to kill anybody.
  d.state.day = 17;
  let reck = null;
  for (let i = 0; i < 80 && !reck; i++) {
    const k = d.nextCard();
    if (k.kind === 'reckoning') reck = k; else d.choose(k, k.options[0].id);
    if (d.dayComplete) { d.endDay(); d.state.day = 17; }
  }
  assert.ok(reck, 'the knife never came out in eighty draws');
  assert.ok(reck.options.every(o => !o.kills),
    'a mild grudge produced a lethal reckoning');
});

test('a killing ends the run, and nothing else does it by choice', async () => {
  const { Relations } = await import('../src/sim/relations.ts');
  const c = cast();
  const rel = new Relations();
  for (const a of c) for (const b of c) if (a !== b) rel.set(a.id, b.id, { affinity: 0, respect: 0 });
  const d = new Director(c, rel, makeRng(56), 56);
  assert.equal(d.killed, null);
  // Apply a lethal option directly: the director owns the consequence.
  d['apply']({ id: 'x', label: '', effects: [], rations: 0, stress: [], memory: null,
               kills: c[1].id, outcome: '' });
  assert.equal(d.killed, c[1].id);
  d.autoAssign('smart');
  while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
  assert.equal(d.endDay().gameOver, 'killed');
});

test('the dread of a concealed knife reaches the evening report', async () => {
  // The arc has no card in the middle of it on purpose: the player knows
  // and the island does not, and the way out is the mediation card that
  // already exists. If that never surfaces, the middle of the arc is empty.
  const { buildReport } = await import('../src/sim/report.ts');
  const c = cast();
  const rng = makeRng(57);
  const rel = initialRelations(c, rng);
  const d = new Director(c, rel, rng, 57);
  d.threads.apply([{ op: 'open', kind: 'knife', subject: c[0].id, days: 7,
                     state: { target: c[3].id } }], 1);
  let said = 0;
  for (let day = 0; day < 4; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
    const s = d.endDay();
    if (s.knifeWatch) {
      assert.equal(s.knifeWatch.holder, c[0].name);
      assert.equal(s.knifeWatch.target, c[3].name);
      for (const m of buildReport({ summary: s, cast: c, memories: d.burnBook, seed: 57 }))
        if (m.text.includes(c[0].name) && m.kind === 'receipt') said++;
    }
    if (s.gameOver) break;
  }
  assert.ok(said >= 1, 'four nights with a knife in the camp and nobody felt it');
});
