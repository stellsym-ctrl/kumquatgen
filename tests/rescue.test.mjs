// Day 20 (D70): the rescue depends on the people, and a lost island still sees it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyIsland } from '../src/sim/replay.ts';
import { rescueFrom } from '../src/sim/rescue.ts';
import { skilled, careless } from '../tools/player.ts';
import { streamFor } from '../src/core/rng.ts';

test('every island gets a day 20, real or hypothetical, about its own people', () => {
  const kinds = new Set();
  for (let s = 0; s < 80; s++) {
    const pol = s % 2 ? 'careless' : 'skilled', pick = streamFor(s, 'p');
    const { d } = dailyIsland(34000 + s); let last;
    do { d.autoAssign(pol === 'skilled' ? 'smart' : 'random'); while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, (pol === 'skilled' ? skilled(c, d.state.rations, d.state.day) : careless(c, pick)).id); } last = d.endDay(); } while (!last.final);
    const r = rescueFrom(d, last);
    kinds.add(r.kind);
    assert.equal(r.hypothetical, last.gameOver !== null);
    if (r.hypothetical) assert.match(r.lines[0], /did not last to day 20/);
    for (const l of [r.title, ...r.lines]) assert.ok(!/undefined|NaN|\{/.test(l), l);
    // Nobody dead or sent away is on the boat or the beach.
    for (const id of [...r.leaving, ...r.staying]) assert.ok(!d.exiled.includes(id) && id !== d.killed && id !== d.diedOfIllness);
  }
  assert.ok(kinds.size >= 4, `only ${[...kinds].join(', ')}`);
});
