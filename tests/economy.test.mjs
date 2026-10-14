import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const econ = readFileSync('src/sim/economy.ts', 'utf8');
const num = (name) => Number(econ.match(new RegExp(`${name}\\s*=\\s*([\\d.]+)`))[1]);

test('a calm island feeds itself', () => {
  // Six villagers at mean effort +0.14, zero stress, no feuds. If this ever
  // goes negative the game is unwinnable and every playtest is wasted.
  const base = num('BASE_YIELD'), eat = num('CONSUMPTION');
  const produced = 6 * base * (1 + 0.6 * 0.14);
  assert.ok(produced > 6 * eat,
    `baseline produces ${produced.toFixed(1)} vs ${6 * eat} consumed — unwinnable`);
});

test('a feuding sector is a real penalty, not a rounding error', () => {
  const hostile = Number(econ.match(/HOSTILE_MULTIPLIER\s*=\s*([\d.]+)/)[1]);
  assert.ok(hostile <= 0.5, 'a hostile sector must cost at least half its yield');
  assert.ok(hostile > 0, 'zero yield makes one bad pairing unrecoverable');
});

test('card costs are shocks, not the engine', () => {
  const cards = readFileSync('src/sim/cards.ts', 'utf8');
  const costs = [...cards.matchAll(/^\s+\w+:\s*(-?\d+),?\s*\/\//gm)].map(m => Number(m[1]));
  for (const c of costs)
    assert.ok(Math.abs(c) <= 20, `a single card moving ${c} rations outweighs a day of farming`);
});

test('relationships can get better, not only worse', async () => {
  // The ledger was unsigned and drift pulled both directions to zero, so the
  // best pair on an island peaked at 21 and no run in 300 produced a
  // soulmate. Anything built on bonding was dead on arrival.
  //
  // Two bars, because the game turned out to behave very differently in the
  // two hands. A careless player should still see romance happen sometimes;
  // a player who answers crises should see it most runs. The gap between
  // these two numbers is the design, not an accident: warmth is earned by
  // keeping a sector productive, which is what skill buys.
  const { makeRng } = await import('../src/core/rng.ts');
  const { BONDED } = await import('../src/sim/relations.ts');
  const { Director } = await import('../src/sim/director.ts');
  const { defaultSlots, buildCast, initialRelations } = await import('../src/sim/setup.ts');

  const run = (seed, skilled) => {
    const rng = makeRng(6000 + seed);
    const cast = buildCast(defaultSlots('daily'), 'daily');
    const rel = initialRelations(cast, rng);
    const d = new Director(cast, rel, rng, 6000 + seed);
    let best = -100;
    for (let day = 0; day < 12; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const c = d.nextCard();
        const o = !skilled ? c.options[Math.floor(rng() * 2)]
          : (c.kind === 'sickness' || c.kind === 'mediation') ? c.options[0]
          : c.options[0].rations >= c.options[1].rations ? c.options[0] : c.options[1];
        d.choose(c, o.id);
      }
      const s = d.endDay();
      for (const a of cast) for (const b of cast)
        if (a.id < b.id) best = Math.max(best, rel.worst(a.id, b.id));
      if (s.gameOver) break;
    }
    return best >= BONDED;
  };

  let careless = 0, skilled = 0;
  for (let seed = 0; seed < 60; seed++) {
    if (run(seed, false)) careless++;
    if (run(seed, true)) skilled++;
  }
  assert.ok(careless / 60 > 0.10,
    `bonding is near-dead for a careless player: ${careless}/60`);
  assert.ok(skilled / 60 > 0.50,
    `bonding is too rare even played well: ${skilled}/60`);
  assert.ok(skilled > careless,
    'playing well should produce more bonds, not fewer');
});

test('feuds still reach hostile — warming must not erase the drama', async () => {
  const { makeRng } = await import('../src/core/rng.ts');
  const { Director } = await import('../src/sim/director.ts');
  const { defaultSlots, buildCast, initialRelations } = await import('../src/sim/setup.ts');
  let hostile = 0;
  for (let seed = 0; seed < 60; seed++) {
    const rng = makeRng(8000 + seed);
    const cast = buildCast(defaultSlots('daily'), 'daily');
    const rel = initialRelations(cast, rng);
    const d = new Director(cast, rel, rng, 8000 + seed);
    let saw = false;
    for (let day = 0; day < 12; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, c.options[Math.floor(rng() * 2)].id); }
      const s = d.endDay();
      if (s.hostilePairs.length) saw = true;
      if (s.gameOver) break;
    }
    if (saw) hostile++;
  }
  assert.ok(hostile / 60 > 0.6, `only ${hostile}/60 islands produced a feud`);
});

test('the ledger carries both signs', async () => {
  const { grievances, credits, refresh } = await import('../src/sim/memory.ts');
  const list = [];
  refresh(list, { day: 1, holder: 'a', about: 'b', kind: 'teamwork', weight: 9, decay: 0.5 }, 26);
  refresh(list, { day: 2, holder: 'a', about: 'b', kind: 'teamwork', weight: 9, decay: 0.5 }, 26);
  assert.equal(list.length, 1, 'refresh must bump, not stack');
  assert.equal(list[0].weight, 18);
  refresh(list, { day: 2, holder: 'b', about: 'a', kind: 'kumquats', weight: -19, decay: 0.5 }, 26);
  assert.equal(credits(list).length, 1);
  assert.equal(grievances(list).length, 1);
});
