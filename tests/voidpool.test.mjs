import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  encodeTraveller, decodeTraveller, packForTheVoid, CODE_VERSION, MAX_GRUDGES
} from '../src/sim/voidpool.ts';
import { TRAIT_TABLE, defaultSlots, buildCast } from '../src/sim/setup.ts';
import { makeRng } from '../src/core/rng.ts';

const cast = () => buildCast(defaultSlots('daily'), 'daily');
const traveller = (over = {}) => ({
  name: 'Dylan',
  traits: ['competitive', 'critical'],
  look: { hair: 'crop', hairCol: '#2E2117', skin: '#C98A5E', shirt: '#C2543A', dark: '#3C4A5A' },
  lineage: { islands: 3, exiles: 2, deathsCaused: 1 },
  carried: [
    { kind: 'kumquats', about: 'Marcus', weight: -22 },
    { kind: 'refusal', about: 'Bea', weight: -45 }
  ],
  origin: 'Kumquat',
  ...over
});

test('a villager survives the trip unchanged', () => {
  const t = traveller();
  const got = decodeTraveller(encodeTraveller(t), TRAIT_TABLE);
  assert.ok(got.ok, got.ok ? '' : got.reason);
  assert.equal(got.traveller.name, t.name);
  assert.deepEqual(got.traveller.traits, t.traits);
  assert.deepEqual(got.traveller.look, t.look);
  assert.deepEqual(got.traveller.lineage, t.lineage);
  assert.deepEqual(got.traveller.carried, t.carried);
  assert.equal(got.traveller.origin, t.origin);
});

test('a code is short enough to paste into a message', () => {
  const code = encodeTraveller(traveller({
    name: 'Aaaaaaaaaaaaaa',
    carried: Array.from({ length: MAX_GRUDGES }, (_, i) => ({
      kind: 'humiliation', about: 'Bartholomewww'.slice(0, 13), weight: -40 - i
    }))
  }));
  assert.ok(code.length <= 180, `a full code is ${code.length} characters`);
});

test('exile packs the record and increments it', () => {
  const v = cast()[0];
  const t = packForTheVoid(v, [{ kind: 'shift', about: 'Otto', weight: -15 }], 'Kumquat');
  assert.equal(t.lineage.exiles, v.lineage.exiles + 1);
  assert.equal(t.lineage.islands, v.lineage.islands + 1);
  assert.equal(t.name, v.name);
  assert.deepEqual(t.traits, [v.traits[0], v.traits[1]]);
});

/* ----------------------- the trust boundary ----------------------- */

test('a stranger’s code can never throw', () => {
  // This is the only input in the game that comes from somebody else's
  // machine. Every malformed form has to come back as a readable reason.
  const good = encodeTraveller(traveller());
  const rng = makeRng(99);
  const nasty = [
    '', '   ', 'x', '|||||||||', good.slice(0, 20), good.slice(10),
    good.replace('K1', 'K9'), good.replace('competitive', 'nonsense'),
    good.replace('Dylan', ''), good.replace('Dylan', 'A'.repeat(200)),
    good.replace('3,2,1', '-9,-9,-9'), good.replace('3,2,1', 'x,y,z'),
    good.replace('3,2,1', '99999999999,1,1'),
    good + '|extra', good.toUpperCase(), good.replace('crop', ''),
    good.replace(/#?2e2117/i, 'zzzzzz'),
    'K1|Dylan|competitive|competitive|crop2e2117c98a5ec2543a3c4a5a|1,0,0|x||00',
    null, undefined, 12345, {}, []
  ];
  for (const n of nasty) {
    const got = decodeTraveller(n, TRAIT_TABLE);
    assert.ok(typeof got === 'object' && 'ok' in got, `no verdict for ${String(n).slice(0, 24)}`);
    if (got.ok) assert.ok(got.traveller.name.length > 0);
    else assert.ok(got.reason.length > 0, 'a refusal with no reason');
  }
  // And a few hundred random mutations of a valid code.
  for (let i = 0; i < 400; i++) {
    const at = Math.floor(rng() * good.length);
    const ch = String.fromCharCode(32 + Math.floor(rng() * 90));
    const got = decodeTraveller(good.slice(0, at) + ch + good.slice(at + 1), TRAIT_TABLE);
    assert.ok('ok' in got);
  }
});

test('unknown traits are refused, not guessed', () => {
  // Encoded WITH the bogus trait, so the checksum is valid and the decoder
  // actually reaches the trait check. Patching a valid code instead just
  // trips the checksum, which is correct but tests the wrong thing.
  const got = decodeTraveller(
    encodeTraveller(traveller({ traits: ['competitive', 'telekinetic'] })), TRAIT_TABLE);
  assert.equal(got.ok, false);
  assert.match(got.reason, /never heard of/);
});

test('a code from another version fails cleanly', () => {
  const got = decodeTraveller(encodeTraveller(traveller()).replace(CODE_VERSION, 'K7'), TRAIT_TABLE);
  assert.equal(got.ok, false);
  assert.match(got.reason, /another version/);
});

test('a typo is caught by the checksum', () => {
  const good = encodeTraveller(traveller());
  const typo = good.replace('Dylan', 'Dylam');
  const got = decodeTraveller(typo, TRAIT_TABLE);
  assert.equal(got.ok, false, 'a changed name slipped through');
  assert.match(got.reason, /typo/);
});

test('what a stranger is carrying is capped, and the rest is reported', () => {
  const t = traveller({
    carried: Array.from({ length: 9 }, (_, i) => ({ kind: 'k' + i, about: 'Marcus', weight: -90 }))
  });
  const got = decodeTraveller(encodeTraveller(t), TRAIT_TABLE);
  assert.ok(got.ok);
  assert.ok(got.traveller.carried.length <= MAX_GRUDGES);
  // Weights are clamped and always negative — a carried grievance is a
  // grievance, whatever the sender claims.
  assert.ok(got.traveller.carried.every(g => g.weight < 0 && g.weight >= -60));
});

/* --------------------- leaving and arriving ----------------------- */

test('exile needs an island big enough to carry on without them', async () => {
  const { Director } = await import('../src/sim/director.ts');
  const { initialRelations } = await import('../src/sim/setup.ts');
  const c = cast();
  const rng = makeRng(5);
  const d = new Director(c, initialRelations(c, rng), rng, 5);
  assert.equal(d.canExile(c[0].id).ok, true);
  assert.equal(d.canExile('nobody').ok, false);

  // Down to the floor, then it refuses.
  d.exile(c[0].id, 'Kumquat');
  assert.equal(d.present.length, 5);
  const gate = d.canExile(c[1].id);
  assert.equal(gate.ok, false);
  assert.match(gate.reason, /work the ground/);
});

test('the island does not agree about sending somebody away', async () => {
  const { Director } = await import('../src/sim/director.ts');
  const { Relations } = await import('../src/sim/relations.ts');
  const c = cast();
  const rel = new Relations();
  for (const a of c) for (const b of c) if (a !== b) rel.set(a.id, b.id, { affinity: 0, respect: 0 });
  const victim = c[0].id;
  rel.set(c[1].id, victim, { affinity: 70, respect: 0 });   // a friend
  rel.set(c[2].id, victim, { affinity: -70, respect: 0 });  // an enemy
  const d = new Director(c, rel, makeRng(6), 6);
  c[1].stress = 40; c[2].stress = 40;

  d.exile(victim, 'Kumquat');
  assert.ok(c[1].stress > 40, 'the friend should take it badly');
  assert.ok(c[2].stress < 40, 'the enemy should be relieved');
  assert.ok(d.burnBook.some(m => m.holder === c[1].id && m.kind === 'sentaway'),
    'the friend should remember who decided');
  assert.ok(!d.burnBook.some(m => m.holder === c[2].id && m.kind === 'sentaway'),
    'the enemy has nothing to forgive');
});

test('an exile produces a readable code and is gone from the island', async () => {
  const { Director } = await import('../src/sim/director.ts');
  const { initialRelations, TRAIT_TABLE } = await import('../src/sim/setup.ts');
  const c = cast();
  const rng = makeRng(7);
  const d = new Director(c, initialRelations(c, rng), rng, 7);
  const gone = c[2];
  const { code, left } = d.exile(gone.id, 'Kumquat');
  assert.equal(left, gone.name);

  const got = decodeTraveller(code, TRAIT_TABLE);
  assert.ok(got.ok, got.ok ? '' : got.reason);
  assert.equal(got.traveller.name, gone.name);
  assert.equal(got.traveller.lineage.exiles, 1, 'the record should say they were sent away');

  assert.ok(d.away.includes(gone.id));
  d.autoAssign('smart');
  assert.equal(d.assignment[gone.id], undefined);
  const s = d.endDay();
  assert.equal(s.production.yields.find(y => y.villager === gone.id).amount, 0);
});

test('a villager arrives with edges in both directions and no history', async () => {
  const { Director } = await import('../src/sim/director.ts');
  const { initialRelations, TRAIT_TABLE, TRAIT_TABLE: TT } = await import('../src/sim/setup.ts');
  const { makeVillager } = await import('../src/sim/villager.ts');
  const c = cast();
  const rng = makeRng(8);
  const rel = initialRelations(c, rng);
  const d = new Director(c, rel, rng, 8);

  const got = decodeTraveller(encodeTraveller(traveller()), TRAIT_TABLE);
  assert.ok(got.ok);
  const t = got.traveller;
  const arrival = makeVillager('v6', t.name, t.traits, TT, t.look, 'fields');
  // joinIsland pushes onto the director's own cast array, which this test
  // also holds a reference to — so snapshot the originals first.
  const before = [...c];
  d.adopt(arrival, t.carried, makeRng(81));

  assert.equal(d.present.length, 7);
  for (const o of before) {
    assert.notEqual(rel.get('v6', o.id).affinity, 0, `no edge toward ${o.name}`);
    assert.notEqual(rel.get(o.id, 'v6').affinity, 0, `no edge from ${o.name}`);
  }
  assert.ok(!d.burnBook.some(m => m.holder === 'v6' || m.about === 'v6'),
    'a newcomer should arrive with no local history');
  assert.equal(d.carried.get('v6').length, t.carried.length);

  // And the island can still be played with them on it.
  d.autoAssign('smart');
  assert.ok(d.assignment['v6'], 'the newcomer was given no work');
  while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
  assert.ok(d.endDay().production.produced > 0);
});

test('what an adopted villager is carrying gets said out loud', async () => {
  // The whole justification for carrying grievances at all. If the baggage
  // never surfaces it is a field in a save file, not a feature.
  const { Director } = await import('../src/sim/director.ts');
  const { initialRelations, TRAIT_TABLE } = await import('../src/sim/setup.ts');
  const { makeVillager } = await import('../src/sim/villager.ts');
  const { Reporter } = await import('../src/sim/report.ts');
  const c = cast();
  const rng = makeRng(12);
  const d = new Director(c, initialRelations(c, rng), rng, 12);
  const got = decodeTraveller(encodeTraveller(traveller()), TRAIT_TABLE);
  const t = got.traveller;
  d.adopt(makeVillager('v6', t.name, t.traits, TRAIT_TABLE, t.look, 'fields'), t.carried, makeRng(121));

  const reporter = new Reporter();
  let mentions = 0;
  const names = t.carried.map(g => g.about);
  for (let day = 0; day < 9; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) { const k = d.nextCard(); d.choose(k, k.options[0].id); }
    const s = d.endDay();
    for (const m of reporter.build({
      summary: s, cast: d.present, memories: d.burnBook, seed: 12,
      away: d.away, carried: d.carried
    })) {
      if (names.some(n => m.text.includes(n))) mentions++;
    }
    if (s.gameOver) break;
  }
  assert.ok(mentions >= 1,
    'nine evenings and the newcomer never mentioned anyone from their old island');
});
