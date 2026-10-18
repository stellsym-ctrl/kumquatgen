// The island epilogue (D67): generated from what happened, never a fixed ending.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyIsland } from '../src/sim/replay.ts';
import { epilogueFrom } from '../src/sim/epilogue.ts';
import { skilled, careless } from '../tools/player.ts';
import { streamFor } from '../src/core/rng.ts';

const GENDERED = /\b(he|she|him|her|his|hers|himself|herself)\b/i;

test('every island gets an epilogue that names its own people and story', () => {
  const titles = new Set();
  for (let s = 0; s < 60; s++) {
    const pol = s % 2 ? 'careless' : 'skilled', pick = streamFor(s, 'p');
    const { d } = dailyIsland(33000 + s); let last;
    do { d.autoAssign(pol === 'skilled' ? 'smart' : 'random'); while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, (pol === 'skilled' ? skilled(c, d.state.rations, d.state.day) : careless(c, pick)).id); } last = d.endDay(); } while (!last.final);
    const e = epilogueFrom(d, last);
    titles.add(e.title);
    assert.ok(e.lines.length >= 2, `only ${e.lines.length} lines`);
    for (const l of [e.title, ...e.lines, ...e.chat.map(c => c.text)]) {
      assert.ok(!/undefined|NaN|\{/.test(l), `broken line: ${l}`);
      assert.ok(!GENDERED.test(l), `gendered: ${l}`);
    }
    // Everyone who speaks at the end is still on the island.
    for (const c of e.chat) assert.ok(d.everyone.some(v => v.name === c.from) && !d.exiled.some(id => d.everyone.find(v => v.id === id)?.name === c.from), `${c.from} is not here`);
  }
  assert.ok(titles.size >= 3, 'every island got the same title');
});
