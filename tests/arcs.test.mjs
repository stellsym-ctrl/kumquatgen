import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/core/rng.ts';
import { choose } from '../tools/player.ts';
import { Director, ISLAND_DAYS } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { FLIP_GAIN } from '../src/sim/cards.ts';

function island(seed) {
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  return new Director(cast, initialRelations(cast, rng), rng, seed);
}

/** Plays islands and hands every card and its consequence to `see`. */
function sweep(n, policy, see) {
  for (let i = 0; i < n; i++) {
    const seed = 70000 + i, d = island(seed), prng = makeRng(seed ^ 0x9e3779b9);
    for (let day = 0; day < ISLAND_DAYS; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const c = d.nextCard();
        const o = choose(policy, c, prng, d.state.rations, d.state.day);
        d.choose(c, o.id);
        see(d, c, o);
      }
      const s = d.endDay();
      see(d, null, null, s);
      if (s.final) break;
    }
  }
}

test('a refused favour turns the debt into the creditor\'s grievance, same event', () => {
  const d = island(1);
  const [a, b] = d.everyone;
  d.burnBook.push({ day: 2, holder: a.id, about: b.id, kind: 'trek', weight: 40, decay: 0.1 });
  d['flip']({ holder: a.id, about: b.id, kind: 'trek', to: 'grievance' });
  assert.ok(!d.burnBook.some(m => m.holder === a.id && m.about === b.id && m.kind === 'trek'));
  const turned = d.burnBook.find(m => m.holder === b.id && m.about === a.id && m.kind === 'trek');
  assert.ok(turned, 'the creditor should now hold it');
  assert.equal(turned.weight, -40 * FLIP_GAIN);
  d.burnBook.push({ day: 3, holder: a.id, about: b.id, kind: 'covered', weight: 30, decay: 0.1 });
  d['flip']({ holder: a.id, about: b.id, kind: 'covered', to: 'paid' });
  assert.ok(!d.burnBook.some(m => m.kind === 'covered'), 'a paid debt is simply settled');
});

test('no arc takes the camp below four, and exile never goes below the minimum', () => {
  for (const policy of ['careless', 'skilled']) sweep(150, policy, (d, c, o) => {
    assert.ok(d.present.length >= 4, `${policy}: ${d.present.length} in camp after ${c?.kind ?? 'the night'}`);
    if (c?.kind === 'ultimatum' && c.options.some(x => x.exiles)) assert.ok(d.present.length >= 4);
  });
});

test('the cove takes both of them out of camp and off the stores, and brings them back', () => {
  let seen = 0;
  sweep(250, 'skilled', (d, c, o) => {
    if (c?.kind !== 'storm' || o.id !== 'both') return;
    seen++;
    const [goer, third] = [c.roles.goer, c.roles.third];
    assert.ok(d.away.includes(goer) && d.away.includes(third));
    assert.ok(d['notEating'].includes(goer) && d['notEating'].includes(third));
  });
  assert.ok(seen > 5, `only ${seen} storms to check`);
});

test('a secret only exists for a pair who came back closer, and is asked about once', () => {
  sweep(250, 'careless', (d, c, o, s) => {
    for (const t of d.threads.active('secret')) {
      assert.ok(d.everyone.some(v => v.id === t.state.with));
      if (t.state.exposed) assert.ok(t.state.denied, 'only a lie can be found out');
    }
    if (c?.kind === 'confession') assert.ok(!d.threads.active('secret').some(t => t.subject === c.roles.goer && !t.state.asked));
  });
});

test('each arc is offered at most once per subject', () => {
  sweep(200, 'careless', (() => { const seen = new Map(); return (d, c) => {
    if (!c || !['ultimatum', 'storm'].includes(c.kind) || c.title.includes('has not changed')) return;
    const key = `${d.seed}:${c.kind}:${c.kind === 'storm' ? 'island' : c.roles.holder}`;
    assert.ok(!seen.has(key), `${key} offered twice`);
    seen.set(key, true);
  }; })());
});
