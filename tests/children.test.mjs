import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeRng } from '../src/core/rng.ts';
import { Director } from '../src/sim/director.ts';
import { Relations, SOULMATE } from '../src/sim/relations.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { CHILDHOOD, MAX_POPULATION } from '../src/sim/cards.ts';
import { CHILD_CONSUMPTION, CONSUMPTION } from '../src/sim/economy.ts';

const cast = () => buildCast(defaultSlots('daily'), 'daily');

/** An island where two villagers are a settled couple. */
function withCouple(seed, a = 0, b = 1) {
  const c = cast();
  const rel = new Relations();
  for (const x of c) for (const y of c) if (x !== y) rel.set(x.id, y.id, { affinity: 20, respect: 20 });
  rel.set(c[a].id, c[b].id, { affinity: SOULMATE + 8, respect: 40 });
  rel.set(c[b].id, c[a].id, { affinity: SOULMATE + 8, respect: 40 });
  const d = new Director(c, rel, makeRng(seed), seed);
  d.state.day = 6;
  // Two ticks so the bond qualifies.
  d.bonds.tick(6, c, rel);
  d.bonds.tick(8, c, rel);
  d.state.day = 8;
  return { c, rel, d };
}

test('a child is in camp, eats less, works not at all, and is never cast', () => {
  const { c, d } = withCouple(401);
  d['beget'](c[0].id, c[1].id);
  const kid = d.cast[d.cast.length - 1];

  assert.ok(kid.maturesOn !== null, 'a newborn should be a child');
  assert.deepEqual(kid.parents, [c[0].id, c[1].id]);
  assert.ok(d.children.includes(kid.id));
  assert.ok(d.inCamp.some(v => v.id === kid.id), 'a child is in camp');
  assert.ok(!d.present.some(v => v.id === kid.id), 'a child is not part of the workforce');

  d.autoAssign('smart');
  assert.equal(d.assignment[kid.id], undefined, 'a child was given a sector');

  // Dinner first, before any arc has a chance to open: somebody who walks
  // out stops eating the stockpile, so a long card loop here would change
  // the number for a reason that has nothing to do with the child.
  const s = d.endDay();
  const row = s.production.yields.find(y => y.villager === kid.id);
  assert.equal(row.reason, 'child');
  assert.equal(row.amount, 0);
  assert.equal(s.production.consumed, 6 * CONSUMPTION + CHILD_CONSUMPTION,
    'six adults and a child is not seven adults worth of dinner');

  // Only while they are still a child: they grow up partway through this
  // loop and are castable after that, correctly.
  let cast_in = 0, drawn = 0;
  for (let i = 0; i < 40 && kid.maturesOn !== null; i++) {
    const card = d.nextCard();
    drawn++;
    if (card.cast.includes(kid.id)) cast_in++;
    d.choose(card, card.options[0].id);
    if (d.dayComplete) d.endDay();
  }
  assert.ok(drawn > 5, 'the child grew up before anything was drawn');
  assert.equal(cast_in, 0, 'a child was cast in a situation');
});

test('a child grows up, once, on the day they are due', () => {
  const { c, d } = withCouple(402);
  const born = d.state.day;
  d['beget'](c[0].id, c[1].id);
  const kid = d.cast[d.cast.length - 1];
  assert.equal(kid.maturesOn, born + CHILDHOOD);

  let grewOn = 0, times = 0;
  for (let i = 0; i < CHILDHOOD + 3; i++) {
    d.autoAssign('smart');
    while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
    const s = d.endDay();
    if (s.matured.includes(kid.name)) { grewOn = s.day; times++; }
    if (s.gameOver) break;
  }
  assert.equal(times, 1, 'a child grew up more than once');
  assert.equal(grewOn, born + CHILDHOOD);
  assert.equal(kid.maturesOn, null);
  assert.ok(d.present.some(v => v.id === kid.id), 'a grown child should be a worker');
});

test('the island never exceeds its population cap', () => {
  const { c, d } = withCouple(403);
  for (let i = 0; i < 6; i++) d['beget'](c[0].id, c[1].id);
  assert.ok(d.cast.length <= MAX_POPULATION,
    `the island reached ${d.cast.length} villagers`);
});

test('a child whose parents have gone is an orphan, and somebody has to answer', () => {
  const { c, d } = withCouple(404);
  d['beget'](c[0].id, c[1].id);
  const kid = d.cast[d.cast.length - 1];
  assert.equal(d.orphans().length, 0, 'both parents are here');

  // One parent exiled, one secluded: four ways to orphan a child existed
  // before there was any way to respond to one.
  d.exile(c[0].id, 'Kumquat');
  d.threads.apply([{ op: 'open', kind: 'seclusion', subject: c[1].id, days: 4 }], d.state.day);
  assert.deepEqual(d.orphans().map(v => v.id), [kid.id]);

  let card = null;
  for (let i = 0; i < 40 && !card; i++) {
    const k = d.nextCard();
    if (k.kind === 'orphan') card = k; else d.choose(k, k.options[0].id);
    if (d.dayComplete) { d.endDay(); }
  }
  assert.ok(card, 'no orphan card in forty draws with an orphan in camp');
  d.choose(card, 'take');
  assert.equal(d.orphans().length, 0, 'the orphan was answered for and is still listed');
});

test('being raised by nobody in particular shows up in who they become', async () => {
  // Nobody volunteering is not a dead end — it changes the child. Their own
  // tension rises and their traits are re-snapped, so circumstance lands in
  // the personality rather than in a status flag.
  const { ORPHAN_TENSION } = await import('../src/sim/director.ts');
  let raised = 0, worse = 0;
  for (let seed = 0; seed < 25; seed++) {
    const { c, d } = withCouple(500 + seed);
    d['beget'](c[0].id, c[1].id);
    const kid = d.cast[d.cast.length - 1];
    const before = kid.core.tension;
    d['adoptChild'](kid.id, null);
    raised++;
    if (kid.core.tension > before + ORPHAN_TENSION * 0.4) worse++;
    assert.notEqual(kid.traits[0], kid.traits[1]);
  }
  assert.ok(worse / raised > 0.5,
    `only ${worse}/${raised} committee-raised children came out more conflicted`);
});
