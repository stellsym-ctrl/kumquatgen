// The server (D56): a run is replayed, never believed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, MemoryStore, seedOf, openDays } from '../server/app.ts';
import { dailyIsland, Recorder, replayDaily } from '../src/sim/replay.ts';
import { recapFrom } from '../src/sim/recap.ts';
import { skilled, careless } from '../tools/player.ts';
import { streamFor } from '../src/core/rng.ts';

const DAY = '2026-10-18', NOW = Date.UTC(2026, 9, 18, 15);

function play(day, who = skilled, policy = 'smart') {
  const { d } = dailyIsland(seedOf(day)), log = new Recorder();
  let last;
  do {
    d.autoAssign(policy); log.morning(d.assignment);
    while (!d.dayComplete) { const c = d.nextCard(), o = who(c, d.state.rations, d.state.day); d.choose(c, o.id); log.chose(o.id); }
    last = d.endDay();
  } while (!last.final);
  return { log: log.log, score: recapFrom(d, last).score, sent: d.sent };
}

const post = (store, body, ip = '1.2.3.4') =>
  handle(new Request('https://x/api/run', { method: 'POST', body: JSON.stringify(body) }), store, NOW, ip, 'salt');

test('a replayed run scores exactly what the player saw', () => {
  for (const day of ['2026-10-18', '2026-10-19', '2026-11-02']) {
    const p = play(day), r = replayDaily(JSON.parse(JSON.stringify(p.log)), seedOf(day));
    assert.ok(r.ok, r.reason); assert.equal(r.score, p.score); assert.deepEqual(r.sent, p.sent);
  }
});

test('a forged or broken run is refused, and nothing throws', () => {
  const p = play(DAY), seed = seedOf(DAY);
  const swap = structuredClone(p.log); swap.days[0].c[0] = 'win';
  assert.equal(replayDaily(swap, seed).ok, false);
  const short = structuredClone(p.log); short.days.pop();
  assert.equal(replayDaily(short, seed).ok, false);
  const extra = structuredClone(p.log); extra.days.push(structuredClone(extra.days[0]));
  assert.equal(replayDaily(extra, seed).ok, false);
  const where = structuredClone(p.log); where.days[0].a[Object.keys(where.days[0].a)[0]] = 'moon';
  assert.equal(replayDaily(where, seed).ok, false);
  for (const junk of [null, 1, 'x', [], {}, { v: 1 }, { v: 1, days: 'no' }, { v: 1, days: [null] }, { v: 1, days: [{ a: 1, c: [] }] }, { v: 2, days: p.log.days }])
    assert.equal(replayDaily(junk, seed).ok, false);
});

test('the board ranks against everyone else, one run per player per day', async () => {
  const store = new MemoryStore();
  const pick = streamFor(1, 'careless'), good = play(DAY), bad = play(DAY, c => careless(c, pick), 'random');
  assert.ok(good.score > bad.score, `${good.score} vs ${bad.score}`);
  let r = await (await post(store, { day: DAY, log: bad.log }, 'a')).json();
  assert.equal(r.players, 1);
  r = await (await post(store, { day: DAY, log: good.log }, 'b')).json();
  assert.equal(r.players, 2); assert.equal(r.percentile, 100);
  r = await (await post(store, { day: DAY, log: bad.log }, 'c')).json();
  assert.equal(r.players, 3); assert.equal(r.percentile, 25);   // ties with one, beats nobody else
  // The same player again is ranked but not counted twice.
  r = await (await post(store, { day: DAY, log: good.log }, 'b')).json();
  assert.equal(r.players, 3);
  // A run the player claims scored more is just replayed.
  const res = await post(store, { day: DAY, log: good.log, score: 9999 }, 'd');
  assert.equal((await res.json()).score, good.score);
});

test('only today and yesterday are open', async () => {
  assert.deepEqual(openDays(NOW), ['2026-10-18', '2026-10-17']);
  const res = await post(new MemoryStore(), { day: '2026-10-16', log: play('2026-10-16').log });
  assert.equal(res.status, 400);
});

test('the Void takes valid codes only, and each stranger is adopted once', async () => {
  const store = new MemoryStore();
  const call = (path, init) => handle(new Request(`https://x${path}`, init), store, NOW, 'ip');
  assert.equal((await call('/api/void', { method: 'POST', body: JSON.stringify({ code: 'K1|nope' }) })).status, 422);
  const { d } = dailyIsland(seedOf(DAY));
  const { code } = d.exile(d.everyone[0].id, 'Test');
  assert.equal((await (await call('/api/void', { method: 'POST', body: JSON.stringify({ code }) })).json()).ok, true);
  const [s] = await (await call('/api/void?n=3')).json();
  assert.equal(s.code, code);
  assert.equal((await call(`/api/void/${s.id}/adopt`, { method: 'POST' })).status, 200);
  assert.equal((await call(`/api/void/${s.id}/adopt`, { method: 'POST' })).status, 409);
  assert.deepEqual(await (await call('/api/void?n=3')).json(), []);
});

test('a body too big, or not JSON, is refused cleanly', async () => {
  const store = new MemoryStore();
  assert.equal((await handle(new Request('https://x/api/run', { method: 'POST', body: 'x'.repeat(40000) }), store, NOW, 'i')).status, 400);
  assert.equal((await handle(new Request('https://x/api/run', { method: 'POST', body: '{' }), store, NOW, 'i')).status, 400);
  assert.equal((await handle(new Request('https://x/nothing'), store, NOW, 'i')).status, 404);
});

test('a redone day starts from exactly the morning it left (D58)', async () => {
  const { replayDays } = await import('../src/sim/replay.ts');
  const { d } = dailyIsland(seedOf(DAY)), log = new Recorder();
  let snap = null;
  for (let day = 1; day <= 6; day++) {
    if (day === 6) snap = JSON.stringify({ s: d.state, b: d.burnBook, a: d.assignment });
    d.autoAssign('smart'); log.morning(d.assignment);
    while (!d.dayComplete) { const c = d.nextCard(), o = skilled(c, d.state.rations, d.state.day); d.choose(c, o.id); log.chose(o.id); }
    if (d.endDay().final) return;
  }
  const back = replayDays(seedOf(DAY), log.log.days.slice(0, 5)).d;
  assert.equal(JSON.stringify({ s: back.state, b: back.burnBook, a: back.assignment }), snap);
});
