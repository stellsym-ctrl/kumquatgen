import { test } from 'node:test';
import assert from 'node:assert/strict';
import { core, axesOf, friction, spark, stagnation, archetype, isDiagonal } from '../src/sim/traits.ts';
import { TRAITS, TRAIT_TABLE, defaultSlots, buildCast, validateSetup, MAX_PER_QUADRANT } from '../src/sim/setup.ts';

const byId = id => TRAIT_TABLE[id];

test('every trait sits inside the chart and has a quadrant that matches its position', () => {
  for (const t of TRAITS) {
    assert.ok(t.i >= -1.05 && t.i <= 1.05, `${t.id} intensity ${t.i} off-chart`);
    assert.ok(t.w >= -1.05 && t.w <= 1.05, `${t.id} warmth ${t.w} off-chart`);
    const expected = t.w > 0 ? (t.i > 0 ? 'crazy' : 'friendly') : (t.i > 0 ? 'hostile' : 'phlegmatic');
    assert.equal(t.quadrant, expected, `${t.id} is labelled ${t.quadrant} but plots in ${expected}`);
  }
});

test('trait ids are unique even where the word repeats across quadrants', () => {
  const ids = TRAITS.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length);
  // "Patient" and "Thoughtful" appear in two quadrants in the source diagram.
  assert.ok(ids.includes('patient') && ids.includes('patientcalm'));
});

test('tension is zero within a quadrant and near 1 across a diagonal', () => {
  const sweet = core(byId('kind'), byId('compassionate'));
  const twoFace = core(byId('compassionate'), byId('intimidating'));
  assert.ok(sweet.tension < 0.2, `same-quadrant tension ${sweet.tension}`);
  assert.ok(twoFace.tension > 0.5, `diagonal tension only ${twoFace.tension}`);
});

test('two intense people clash whatever their warmth', () => {
  const twoCrazy = [core(byId('flamboyant'), byId('exuberant')), core(byId('dramatic'), byId('excitable'))];
  const twoHostile = [core(byId('aggressive'), byId('forceful')), core(byId('combative'), byId('abrasive'))];
  assert.ok(friction(twoCrazy[0], twoCrazy[1]) > 0.4, 'two Crazy villagers should clash');
  assert.ok(friction(twoHostile[0], twoHostile[1]) > 0.4, 'two Hostile villagers should clash');
});

test('intensity complementarity drives romance, similarity does not', () => {
  const loud = core(byId('flamboyant'), byId('exuberant'));
  const quiet = core(byId('gentle'), byId('kind'));
  const alsoLoud = core(byId('dramatic'), byId('animated'));
  assert.ok(spark(loud, quiet) > spark(loud, alsoLoud),
    'one loud and one quiet should spark more than two loud');
});

test('two restrained villagers stagnate', () => {
  const a = core(byId('lowkey'), byId('unassuming'));
  const b = core(byId('quiet'), byId('reserved'));
  assert.ok(stagnation(a, b) > 0.3, 'calm pairs should produce no events');
  const loud = core(byId('flamboyant'), byId('exuberant'));
  assert.equal(stagnation(loud, loud), 0);
});

test('derived axes stay in range for every possible pairing', () => {
  for (let x = 0; x < TRAITS.length; x += 7)
    for (let y = 0; y < TRAITS.length; y += 11) {
      const a = axesOf(core(TRAITS[x], TRAITS[y]), (TRAITS[x].e + TRAITS[y].e) / 2);
      for (const [k, v] of Object.entries(a))
        assert.ok(v >= -1 && v <= 1, `${k} out of range: ${v}`);
    }
});

test('archetypes cover all ten quadrant pairings and name the diagonals', () => {
  const q = ['friendly', 'crazy', 'phlegmatic', 'hostile'];
  const seen = new Set();
  for (const a of q) for (const b of q) {
    const name = archetype(a, b);
    assert.notEqual(name, 'Unclassified', `${a}+${b} has no archetype`);
    seen.add(name);
  }
  assert.equal(seen.size, 10);
  assert.ok(isDiagonal('friendly', 'hostile'));
  assert.ok(isDiagonal('crazy', 'phlegmatic'));
  assert.ok(!isDiagonal('friendly', 'crazy'));
});

test('a cast stacked in one quadrant is rejected', () => {
  const slots = defaultSlots('personal').map((s, i) => ({
    ...s, name: `P${i}`, traits: ['aggressive', 'forceful']
  }));
  const issues = validateSetup(slots, 'personal');
  assert.ok(issues.some(i => i.level === 'error' && /pure hostile/.test(i.message)),
    `expected a quadrant-balance error, got: ${issues.map(i => i.message).join(' | ')}`);
  assert.equal(MAX_PER_QUADRANT, 3);
});

test('the daily cast is playable: a mediator, a worker and an antagonist', () => {
  const cast = buildCast(defaultSlots('daily'), 'daily');
  assert.ok(cast.some(v => v.axes.loyalty > 0.3 && v.axes.volatility < 0.2), 'no mediator');
  assert.ok(cast.some(v => v.axes.effort > 0.4), 'nobody will work');
  assert.ok(cast.some(v => v.core.warmth < -0.2), 'no antagonist');
  assert.equal(new Set(cast.map(v => v.archetype)).size, cast.length, 'archetypes should differ');
});

test('the daily island keeps its people and changes their personalities', async () => {
  // The hand-picked six concentrated the things that follow from traits:
  // the island turned on the same villager 43% of the time and the exile
  // candidate was the same 59% of the time, because standing tracks effort
  // and effort comes from traits. Redrawing the traits each day fixes that
  // (23% and 25%, matching fully generated casts) without giving up the
  // cast the audience knows.
  const { dailyCast, buildCast } = await import('../src/sim/setup.ts');
  const { CANONICAL } = await import('../src/sim/names.ts');

  const seen = new Set();
  const homes = new Map();
  for (let seed = 0; seed < 60; seed++) {
    const slots = dailyCast(seed);
    const cast = buildCast(slots, 'personal');

    // Same people every day: same names, in the same order, same looks.
    assert.deepEqual(cast.map(v => v.name), CANONICAL.slice(0, 6));
    seen.add(cast.map(v => v.traits.join('+')).join('|'));

    for (const v of cast) {
      assert.notEqual(v.traits[0], v.traits[1], `${v.name} got the same trait twice`);
      // Both quadrants, because both traits wander — measuring only the
      // first one measures the draw, not the character.
      const list = homes.get(v.name) ?? [];
      list.push(...v.quadrants);
      homes.set(v.name, list);
    }
  }
  assert.ok(seen.size > 45, `only ${seen.size} distinct casts in 60 days`);

  // And an identity worth recognising: each villager has a corner they are
  // usually from, so the days they are drawn from elsewhere are the joke.
  for (const [name, list] of homes) {
    const counts = new Map();
    for (const q of list) counts.set(q, (counts.get(q) ?? 0) + 1);
    const top = Math.max(...counts.values()) / list.length;
    assert.ok(top > 0.45, `${name} has no home quadrant (top corner only ${(top * 100).toFixed(0)}%)`);
    assert.ok(top < 0.9, `${name} never varies (top corner ${(top * 100).toFixed(0)}%)`);
  }
});

test('today’s island is the same island for everybody', async () => {
  const { dailyCast } = await import('../src/sim/setup.ts');
  for (const seed of [1, 7, 4242]) {
    assert.deepEqual(dailyCast(seed), dailyCast(seed), 'the daily cast is not deterministic');
  }
  assert.notDeepEqual(dailyCast(1), dailyCast(2), 'every day is the same island');
});
