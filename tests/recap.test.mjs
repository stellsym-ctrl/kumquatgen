import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/core/rng.ts';
import { skilled } from '../tools/player.ts';
import { Director, ISLAND_DAYS } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { recapFrom } from '../src/sim/recap.ts';
import { Chronicle, observe, FRIEND } from '../src/sim/chronicle.ts';
import { camaraderie, labelFor, PER_FRIENDSHIP, PER_FEUD, PER_CHILD } from '../src/sim/score.ts';
import { Relations, HOSTILE } from '../src/sim/relations.ts';

function run(seed, pick = skilled) {
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const d = new Director(cast, initialRelations(cast, rng), rng, seed);
  let last;
  for (let day = 0; day < ISLAND_DAYS; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, pick(c, d.state.rations, d.state.day).id); }
    last = d.endDay();
    if (last.final) break;
  }
  return { d, last };
}

test('the same island and the same choices give the same recap', () => {
  const a = run(4242), b = run(4242);
  assert.deepEqual(recapFrom(a.d, a.last), recapFrom(b.d, b.last));
});

test('the run ends on day twenty if nothing ends it sooner', () => {
  const { d, last } = run(40001);
  assert.equal(last.final, true);
  if (!last.gameOver) assert.equal(last.day, ISLAND_DAYS);
  assert.equal(d.chronicle.evenings.length, last.day);
});

test('camaraderie is friendships, minus half a point per feud, plus half per child, summed', () => {
  const ev = { day: 1, friendships: [['a', 'b', 40], ['a', 'c', 35]], feuds: 2, friendless: [], children: 1, adults: 4 };
  assert.equal(camaraderie([ev, ev]), Math.round(2 * (2 * PER_FRIENDSHIP + 2 * PER_FEUD + PER_CHILD)));
  assert.equal(labelFor(-3), 'An island at war');
  assert.equal(labelFor(40), 'A close island');
});

test('a friendship is mutual, and its start date survives until it breaks', () => {
  const rel = new Relations();
  const v = id => ({ id });
  rel.set('a', 'b', { affinity: FRIEND, respect: 0 }); rel.set('b', 'a', { affinity: 80, respect: 0 });
  rel.set('a', 'c', { affinity: 90, respect: 0 }); rel.set('c', 'a', { affinity: 10, respect: 0 });
  rel.set('b', 'c', { affinity: HOSTILE, respect: 0 });
  const c = new Chronicle();
  const e = observe(3, [v('a'), v('b'), v('c')], 0, rel);
  assert.deepEqual(e.friendships.map(([x, y]) => x + y), ['ab']);
  assert.equal(e.feuds, 1);
  assert.deepEqual(e.friendless, ['c']);
  c.record(e); c.record({ ...e, day: 4 });
  assert.equal(c.friendsSince('b', 'a'), 3);
  c.record({ ...e, day: 5, friendships: [] });
  assert.equal(c.friendsSince('a', 'b'), null);
});

test('even an island that falls apart early gets a full card', () => {
  // The kind stand-in starves; its recap still has to be worth sending.
  const { d, last } = run(40003, c => c.options[0]);
  const r = recapFrom(d, last);
  assert.ok(r.awards.length >= 4, `only ${r.awards.length} awards`);
  for (const a of r.awards) assert.ok(a.line.length > 0, a.id);
  assert.ok(!r.awards.some(a => /undefined|NaN/.test(a.line + (a.detail ?? ''))));
});
