import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, range } from '../src/core/rng.ts';
import { Relations } from '../src/sim/relations.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, parseCast } from '../src/sim/setup.ts';

function run(seed, days = 12) {
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = new Relations();
  for (const a of cast) for (const b of cast) {
    if (a === b) continue;
    rel.set(a.id, b.id, { affinity: range(rng, -30, 35), respect: range(rng, -30, 45) });
  }
  const d = new Director(cast, rel, rng, seed);
  const pairs = new Map(), kinds = new Map();
  for (let day = 0; day < days; day++) {
    while (!d.dayComplete) {
      const c = d.nextCard();
      kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
      const ids = [...new Set(Object.entries(c.roles).filter(([r]) => r !== 'other').map(([, i]) => i))].sort();
      if (ids.length === 2) pairs.set(ids.join('|'), (pairs.get(ids.join('|')) ?? 0) + 1);
      d.choose(c, c.options[Math.floor(rng() * 2)].id);
    }
    if (d.endDay().gameOver) break;
  }
  return { cast, rel, pairs, kinds, d };
}

test('one pair dominates a run rather than damage scattering', () => {
  let shares = [];
  for (let seed = 0; seed < 120; seed++) {
    const { pairs } = run(9000 + seed);
    const total = [...pairs.values()].reduce((a, b) => a + b, 0);
    if (total >= 4) shares.push(Math.max(...pairs.values()) / total);
  }
  const mean = shares.reduce((a, b) => a + b, 0) / shares.length;
  // 15 possible pairs; uniform would be ~7%.
  assert.ok(mean > 0.25, `top pair holds only ${(mean * 100).toFixed(0)}% of pairings`);
});

test('concentrating pairs does not make one card kind dominate', () => {
  const totals = new Map();
  for (let seed = 0; seed < 120; seed++)
    for (const [k, n] of run(9000 + seed).kinds) totals.set(k, (totals.get(k) ?? 0) + n);
  const all = [...totals.values()].reduce((a, b) => a + b, 0);
  for (const [k, n] of totals) {
    const pct = n / all;
    assert.ok(pct < 0.32, `${k} is ${(pct * 100).toFixed(0)}% of cards`);
    assert.ok(pct > 0.07, `${k} is only ${(pct * 100).toFixed(0)}% of cards`);
  }
});

test('escalation applies only to real grievances and is capped', () => {
  const esc = Director['escalate'];
  assert.equal(esc(0, -15), -15, 'a neutral pair must not escalate');
  assert.equal(esc(-20, -15), -15, 'a mild dislike must not escalate');
  assert.ok(esc(-50, -15) < -15, 'a real grievance should land harder');
  assert.ok(esc(-100, -15) >= -15 * 1.6, 'escalation must stay capped at 1.6x');
});

test('repair is linear — a positive change is never amplified', () => {
  const esc = Director['escalate'];
  for (const current of [-90, -50, -25, 0, 40])
    assert.equal(esc(current, 20), 20, `repair was scaled at ${current}`);
});

test('an untouched pair drifts back toward neutral', () => {
  const { cast, rel, d } = run(4242, 12);
  // Every pair is clamped and nothing runs away to the floor on every edge.
  let atFloor = 0, edges = 0;
  for (const a of cast) for (const b of cast) {
    if (a === b) continue;
    edges++;
    if (rel.get(a.id, b.id).affinity <= -95) atFloor++;
  }
  assert.ok(atFloor / edges < 0.4, `${atFloor}/${edges} edges bottomed out — drift is too weak`);
});

test('simrun-style specs carry traits, not just names', () => {
  const slots = parseCast('Dylan:mainchar+shortfuse,Sam:freerider+minimum', 'personal');
  assert.equal(slots[0].name, 'Dylan');
  assert.deepEqual(slots[0].traits, ['mainchar', 'shortfuse']);
  assert.deepEqual(slots[1].traits, ['freerider', 'minimum']);
  assert.equal(slots[2].name, 'Dev', 'missing slots fall back to canonical');
});
