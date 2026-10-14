import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Relations } from '../src/sim/relations.ts';
import {
  standing, ranked, bandOf, humiliate, shameFrom, earned,
  WELL_LIKED, CHERISHED, DIMINISHED, DISGRACED, HEARSAY, HUMILIATION_RATE
} from '../src/sim/standing.ts';
import { makeRng } from '../src/core/rng.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';

const cast = () => buildCast(defaultSlots('daily'), 'daily');
const flat = (c, rel, respect, affinity = 0) => {
  for (const a of c) for (const b of c) if (a !== b)
    rel.set(a.id, b.id, { affinity, respect });
};

test('standing is the island’s mean opinion, and the bands line up', () => {
  const c = cast(), rel = new Relations();
  flat(c, rel, 10);
  assert.equal(standing(c, rel, c[0].id), 10);
  // One person thinking well of you does not carry five.
  rel.set(c[1].id, c[0].id, { affinity: 0, respect: 100 });
  assert.equal(standing(c, rel, c[0].id), Math.round((100 + 10 * 4) / 5));

  assert.equal(bandOf(CHERISHED), 'cherished');
  assert.equal(bandOf(WELL_LIKED), 'well liked');
  assert.equal(bandOf(DIMINISHED), 'held');
  assert.equal(bandOf(DIMINISHED - 1), 'diminished');
  assert.equal(bandOf(DISGRACED), 'disgraced');
  assert.equal(ranked(c, rel)[0].id, c[0].id, 'ranked puts the best regarded first');
});

test('a humiliation reaches everyone, and the ones who saw it take more', () => {
  // The thing affinity cannot say. Scoped to the sector alone it reached an
  // average of 1.5 people and moved nobody into disgrace.
  const c = cast(), rel = new Relations();
  flat(c, rel, 20);
  const saw = [c[1].id, c[2].id];
  const out = humiliate(c, rel, c[0].id, saw, 1);
  assert.equal(out.length, c.length - 1, 'the whole island hears about it');
  const present = out.find(h => h.witness === c[1].id).loss;
  const heard = out.find(h => h.witness === c[3].id).loss;
  assert.ok(present > heard, 'being there is worse than being told');
  assert.ok(Math.abs(heard / present - HEARSAY) < 0.01);
  assert.ok(present > 10, `a humiliation must read as an event, not a nudge: ${present}`);
  assert.ok(out.every(h => h.witness !== c[0].id), 'you are not a witness to yourself');
});

test('people who like you are kinder about it', () => {
  const c = cast(), rel = new Relations();
  flat(c, rel, 20, 0);
  rel.set(c[1].id, c[0].id, { affinity: 100, respect: 20 });
  const out = humiliate(c, rel, c[0].id, c.map(v => v.id), 1);
  const friend = out.find(h => h.witness === c[1].id).loss;
  const stranger = out.find(h => h.witness === c[2].id).loss;
  assert.ok(friend < stranger, 'a friend should absorb some of it');
  // And nobody gets off entirely — being liked is mercy, not immunity.
  assert.ok(friend > HUMILIATION_RATE * 0.3);
});

test('humiliate() is pure', () => {
  const c = cast(), rel = new Relations();
  flat(c, rel, 20, 15);
  const before = JSON.stringify(rel.toJSON());
  const a = humiliate(c, rel, c[0].id, [c[1].id], 0.7);
  const b = humiliate(c, rel, c[0].id, [c[1].id], 0.7);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(rel.toJSON()), before);
});

test('shame depends on who needed the audience and how big it was', () => {
  const c = cast();
  const diva = c.find(v => v.axes.attention > 0.3);
  const quiet = c.find(v => v.axes.attention < -0.3);
  assert.ok(diva && quiet, 'the canonical cast should span the attention axis');
  const all = c.map(v => v.id);
  assert.ok(shameFrom(diva, all, c.length, 1) > shameFrom(quiet, all, c.length, 1),
    'it lands harder on whoever wanted people watching');
  assert.ok(shameFrom(diva, all, c.length, 1) > shameFrom(diva, [], c.length, 1),
    'a bigger audience is worse');
  assert.ok(shameFrom(diva, [], c.length, 1) > 0,
    'being talked about still stings when nobody saw');
});

test('only the written-off earn standing back from work', () => {
  // Letting everyone earn standing from an ordinary day re-inflated the
  // island, which is the ratchet the whole system exists to remove.
  const c = cast(), rel = new Relations();
  flat(c, rel, 30);
  assert.equal(earned(c, rel, c[0], [c[1].id], 1).length, 0,
    'a well-regarded villager having a normal day is not news');

  flat(c, rel, DISGRACED - 5);
  const out = earned(c, rel, c[0], [c[1].id], 1);
  assert.ok(out.length > 0, 'the pariah pulling their weight is news');
  assert.ok(out.find(e => e.witness === c[1].id).gain
    > out.find(e => e.witness === c[3].id).gain, 'seeing it counts for more');
});

test('redemption is steeper than the original climb', () => {
  const c = cast(), rel = new Relations();
  flat(c, rel, DISGRACED - 5);
  const calm = earned(c, rel, c[0], [c[1].id], 1)
    .reduce((n, e) => n + e.gain, 0);
  c[0].shame = 100;
  const ashamed = earned(c, rel, c[0], [c[1].id], 1)
    .reduce((n, e) => n + e.gain, 0);
  c[0].shame = 0;
  assert.ok(ashamed > calm,
    'a villager carrying shame must climb faster, or disgrace is a one-way trip');
});

test('a reputation fades, and a bad one fades more slowly', async () => {
  // Respect used to only accumulate: the island's mean opinion of its
  // members rose every day of every run and nobody had ever collapsed.
  const RUNS = 40;
  let climbing = 0;
  const means = [];
  for (let seed = 0; seed < RUNS; seed++) {
    const rng = makeRng(8100 + seed);
    const c = cast();
    const rel = initialRelations(c, rng);
    const d = new Director(c, rel, rng, 8100 + seed);
    const series = [];
    for (let day = 0; day < 12; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const card = d.nextCard();
        const o = (card.kind === 'sickness' || card.kind === 'mediation') ? card.options[0]
          : card.options[0].rations >= card.options[1].rations ? card.options[0] : card.options[1];
        d.choose(card, o.id);
      }
      const s = d.endDay();
      series.push(s.standings.reduce((n, r) => n + r.value, 0) / s.standings.length);
      if (s.gameOver) break;
    }
    means.push(series);
    if (series.every((v, i) => i === 0 || v >= series[i - 1])) climbing++;
  }
  assert.ok(climbing / RUNS < 0.5,
    `${climbing}/${RUNS} islands had standing that only ever went up`);
  const first = means.map(s => s[0]).reduce((a, b) => a + b, 0) / RUNS;
  const last = means.map(s => s[s.length - 1]).reduce((a, b) => a + b, 0) / RUNS;
  assert.ok(last - first < 18, `the island still inflates: ${first.toFixed(0)} -> ${last.toFixed(0)}`);
});

test('the pecking order is decided by what happened, not by the effort axis', async () => {
  // The gate this system exists to pass. Respect was seeded at
  // 10 + 45 * effort against card movements of about two points, so final
  // standing ranked the cast by effort at r = 1.00 — a trait readout in a
  // social fact's clothing.
  const RUNS = 50;
  const rs = [];
  for (let seed = 0; seed < RUNS; seed++) {
    const rng = makeRng(8200 + seed);
    const c = cast();
    const rel = initialRelations(c, rng);
    const d = new Director(c, rel, rng, 8200 + seed);
    for (let day = 0; day < 12; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const card = d.nextCard();
        let o;
        if (card.kind === 'sickness' || card.kind === 'mediation') o = card.options[0];
        else if (card.kind === 'spectacle')
          o = Number((card.slots?.ODDS ?? '0%').replace('%', '')) >= 55 ? card.options[0] : card.options[1];
        else o = card.options[0].rations >= card.options[1].rations ? card.options[0] : card.options[1];
        d.choose(card, o.id);
      }
      if (d.endDay().gameOver) break;
    }
    const rank = (xs) => xs.map(x => xs.filter(y => y < x).length);
    const rf = rank(c.map(v => standing(c, rel, v.id)));
    const re = rank(c.map(v => v.axes.effort));
    const n = c.length;
    const dd = rf.reduce((acc, r, i) => acc + (r - re[i]) ** 2, 0);
    rs.push(1 - 6 * dd / (n * (n * n - 1)));
  }
  const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
  assert.ok(mean < 0.75, `standing is still mostly the effort ordering: r = ${mean.toFixed(2)}`);
});

test('the island’s centre of gravity holds, however long the game runs', () => {
  // The mean was the residual of two very large opposing flows: respect ran
  // +294k up against -288k down over 150 runs, a ratio of 1.02 : 1, and the
  // island mean rode that 2% upward from 17 to 25 across 24 days. A residual
  // cannot be balanced by hand — it comes back whenever a card's numbers
  // change — so RECENTRE corrects the mean directly instead.
  //
  // The long length is the point of this test. Anything that only holds for
  // twelve days is a coincidence.
  const series = [];
  for (let seed = 0; seed < 30; seed++) {
    const rng = makeRng(8300 + seed);
    const c = cast();
    const rel = initialRelations(c, rng);
    const d = new Director(c, rel, rng, 8300 + seed);
    const run = [];
    for (let day = 0; day < 60; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const card = d.nextCard();
        let o;
        if (card.kind === 'sickness' || card.kind === 'mediation') o = card.options[0];
        else if (card.kind === 'spectacle')
          o = Number((card.slots?.ODDS ?? '0%').replace('%', '')) >= 55 ? card.options[0] : card.options[1];
        else o = card.options[0].rations >= card.options[1].rations ? card.options[0] : card.options[1];
        d.choose(card, o.id);
      }
      const s = d.endDay();
      run.push(s.standings.reduce((n, r) => n + r.value, 0) / s.standings.length);
      if (s.gameOver) break;
    }
    if (run.length >= 20) series.push(run);
  }
  assert.ok(series.length >= 10, 'need surviving islands to measure a long run');
  const at = (i) => {
    const vals = series.map(s => s[i]).filter(v => v !== undefined);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };
  const early = at(5), late = at(19);
  assert.ok(Math.abs(late - early) < 8,
    `the island inflates over a long run: day 6 ${early.toFixed(0)} -> day 20 ${late.toFixed(0)}`);
  assert.ok(Math.abs(late) < 15,
    `the centre has wandered off zero: ${late.toFixed(0)}`);
});

test('recentring moves the centre without touching anyone’s rank', () => {
  // Uniform subtraction is what makes this safe: the same number comes off
  // every edge, so no villager's position relative to another changes. If it
  // ever stops being uniform it becomes a balance change in disguise.
  const c = cast(), rel = new Relations();
  const vals = [60, 40, 20, 0, -20, -40];
  c.forEach((v, i) => {
    for (const o of c) if (o !== v) rel.set(o.id, v.id, { affinity: 0, respect: vals[i] });
  });
  const before = c.map(v => standing(c, rel, v.id));
  const gapsBefore = before.slice(1).map((v, i) => before[i] - v);

  // Same operation the director performs each night.
  const mean = before.reduce((a, b) => a + b, 0) / before.length;
  for (const a of c) for (const b of c) if (a !== b) rel.nudge(a.id, b.id, 0, -mean * 0.25);

  const after = c.map(v => standing(c, rel, v.id));
  const gapsAfter = after.slice(1).map((v, i) => after[i] - v);
  gapsBefore.forEach((g, i) => assert.ok(Math.abs(g - gapsAfter[i]) <= 1,
    `gap ${i} changed: ${g} -> ${gapsAfter[i]}`));
  assert.ok(Math.abs(after.reduce((a, b) => a + b, 0) / after.length) < Math.abs(mean),
    'the centre should have moved toward zero');
});
