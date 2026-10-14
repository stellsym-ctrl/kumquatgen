import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Relations, BONDED, SOULMATE } from '../src/sim/relations.ts';
import { Bonds, BOND_DAYS } from '../src/sim/bonds.ts';
import { stings } from '../src/sim/jealousy.ts';
import { makeRng } from '../src/core/rng.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';

const pair = (rel, a, b, x, y = x) => {
  rel.set(a, b, { affinity: x, respect: 0 });
  rel.set(b, a, { affinity: y, respect: 0 });
};
const cast = () => buildCast(defaultSlots('daily'), 'daily');

/* ------------------------------ the ledger ----------------------------- */

test('a bond is a fact with a date, and it survives a bad day', () => {
  const c = cast(), rel = new Relations(), bonds = new Bonds();
  pair(rel, c[0].id, c[1].id, 95, 88);
  bonds.tick(5, c, rel);
  assert.equal(bonds.all().length, 1, 'should have paired off');
  assert.equal(bonds.all()[0].since, 5);

  // A rough day drops them well below SOULMATE. They are still a couple.
  pair(rel, c[0].id, c[1].id, 70, 65);
  bonds.tick(6, c, rel);
  assert.equal(bonds.all().length, 1, 'hysteresis: one bad day is not a break-up');
  assert.equal(bonds.all()[0].since, 5, 'and it keeps its original date');

  pair(rel, c[0].id, c[1].id, 40, 30);
  bonds.tick(7, c, rel);
  assert.equal(bonds.all().length, 0);
  assert.equal(bonds.broke.length, 1);
  assert.equal(bonds.broke[0].until, 7);
  assert.equal(bonds.history.length, 1, 'break-ups are remembered');
});

test('one-sided infatuation is not a couple', () => {
  // The whole reason the rule is a floor plus an average rather than a
  // minimum: 95/30 must fail, 95/85 must pass.
  const c = cast(), rel = new Relations(), bonds = new Bonds();
  pair(rel, c[0].id, c[1].id, 100, 30);
  bonds.tick(4, c, rel);
  assert.equal(bonds.all().length, 0, 'adoring someone who tolerates you is not a bond');

  pair(rel, c[2].id, c[3].id, 95, 85);
  bonds.tick(4, c, rel);
  assert.equal(bonds.all().length, 1);
});

test('a bond has to be held before it counts', () => {
  const c = cast(), rel = new Relations(), bonds = new Bonds();
  pair(rel, c[0].id, c[1].id, 95, 92);
  bonds.tick(3, c, rel);
  assert.equal(bonds.qualifying(3).length, 0, 'same day does not count');
  assert.equal(bonds.qualifying(3 + BOND_DAYS - 1).length, 0);
  assert.equal(bonds.qualifying(3 + BOND_DAYS).length, 1);
});

/* ------------------------------ jealousy ------------------------------- */

test('a couple costs the person who had a claim on one of them', () => {
  const c = cast(), rel = new Relations();
  const [m, p, d, f] = c;
  // Everyone neutral, except: p and f pair off, and d was fond of f.
  for (const a of c) for (const b of c) if (a !== b) pair(rel, a.id, b.id, 0);
  pair(rel, p.id, f.id, 95);
  pair(rel, d.id, f.id, 60);

  const out = stings(c, rel);
  assert.ok(out.length > 0, 'a visible couple must sting someone');
  assert.ok(out.every(s => s.from !== p.id && s.from !== f.id),
    'the couple do not resent their own relationship');

  const byD = out.filter(s => s.from === d.id);
  const atRival = byD.find(s => s.to === p.id);
  const atBeloved = byD.find(s => s.to === f.id);
  assert.ok(atRival && atBeloved, 'the jilted one feels it toward both');
  assert.ok(atRival.amount > atBeloved.amount,
    'and resents the rival more than the person they wanted');

  // Marcus never cared about either of them, so he does not care now.
  assert.equal(out.filter(s => s.from === m.id).length, 0);
});

test('jealousy is pure — no randomness, no writes', () => {
  const c = cast(), rel = new Relations();
  for (const a of c) for (const b of c) if (a !== b) pair(rel, a.id, b.id, 10);
  pair(rel, c[0].id, c[1].id, 95);
  pair(rel, c[2].id, c[1].id, 70);
  const before = JSON.stringify(rel.toJSON());
  const a = stings(c, rel), b = stings(c, rel);
  assert.deepEqual(a, b, 'same input, same stings');
  assert.equal(JSON.stringify(rel.toJSON()), before, 'stings() must not mutate');
});

test('someone with a bond of their own is not counting other people’s', () => {
  const c = cast(), rel = new Relations();
  for (const a of c) for (const b of c) if (a !== b) pair(rel, a.id, b.id, 0);
  pair(rel, c[0].id, c[1].id, 95);
  pair(rel, c[2].id, c[1].id, 65);
  const lonely = stings(c, rel).filter(s => s.from === c[2].id);
  assert.ok(lonely.length > 0);

  // Now give c[2] someone of their own.
  pair(rel, c[2].id, c[3].id, 95);
  const paired = stings(c, rel).filter(s => s.from === c[2].id);
  const sum = (xs) => xs.reduce((n, s) => n + s.amount, 0);
  assert.ok(sum(paired) < sum(lonely), 'coupling up should settle them');
});

/* ------------------------- the whole machine --------------------------- */

test('an island can hold a feud and a couple at the same time', async () => {
  // The shape the game is for. Before jealousy and the teamwork floor, a
  // well-played island trended uniformly fond: median peak affinity 98 and
  // 1.2 hostile pairs at the end. Skill bought peace, which is backwards.
  const { HOSTILE } = await import('../src/sim/relations.ts');
  let both = 0, hostileTotal = 0;
  const RUNS = 60;
  for (let seed = 0; seed < RUNS; seed++) {
    const rng = makeRng(7000 + seed);
    const c = cast();
    const rel = initialRelations(c, rng);
    const d = new Director(c, rel, rng, 7000 + seed);
    let peak = -100, trough = 0;
    for (let day = 0; day < 12; day++) {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const card = d.nextCard();
        const o = (card.kind === 'sickness' || card.kind === 'mediation') ? card.options[0]
          : card.options[0].rations >= card.options[1].rations ? card.options[0] : card.options[1];
        d.choose(card, o.id);
      }
      const s = d.endDay();
      for (const a of c) for (const b of c) if (a.id < b.id) {
        peak = Math.max(peak, rel.worst(a.id, b.id));
        trough = Math.min(trough, rel.worst(a.id, b.id));
      }
      if (s.gameOver) { hostileTotal += s.hostilePairs.length; break; }
      if (day === 11) hostileTotal += s.hostilePairs.length;
    }
    if (peak >= BONDED && trough <= HOSTILE) both++;
  }
  assert.ok(both / RUNS > 0.55,
    `only ${both}/${RUNS} islands produced both a feud and a bond`);
  assert.ok(hostileTotal / RUNS > 1.5,
    `feuds have gone soft again: ${(hostileTotal / RUNS).toFixed(1)} hostile pairs at end`);
  assert.ok(hostileTotal / RUNS < 4.5,
    `back to shallow feuds everywhere: ${(hostileTotal / RUNS).toFixed(1)} hostile pairs at end`);
});

test('working beside someone you resent makes it worse, not better', async () => {
  // The wall feuds used to hit. Teamwork warmed anyone above HOSTILE, so a
  // pair sitting at -44 kept bonding over a good harvest and got pushed back
  // up; the island's worst pair plateaued around -60 whatever else changed.
  const { produce, TEAMWORK_FLOOR } = await import('../src/sim/economy.ts');
  const c = cast(), rel = new Relations();
  for (const a of c) for (const b of c) if (a !== b) pair(rel, a.id, b.id, 20);
  pair(rel, c[0].id, c[1].id, TEAMWORK_FLOOR - 20);

  const assignment = {};
  for (const v of c) assignment[v.id] = 'fields';
  assignment[c[0].id] = 'dock';
  assignment[c[1].id] = 'dock';

  const { teamwork } = produce(c, rel, { offWork: new Set(), sick: null, assignment });
  const between = teamwork.filter(t =>
    (t.from === c[0].id && t.to === c[1].id) || (t.from === c[1].id && t.to === c[0].id));
  assert.ok(between.length > 0, 'a bad pairing should still produce an effect');
  assert.ok(between.every(t => t.gain < 0), 'and that effect should be negative');
});
