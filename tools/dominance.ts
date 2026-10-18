/* Does any option of a card win outright? (D65)
 *
 *   node --experimental-strip-types tools/dominance.ts <kind> [runs]
 *
 * Plays each seed once per option of <kind>, the skilled stand-in
 * otherwise, and counts the seeds where one option beats every other on
 * camaraderie without losing on survival. Gate: none over 65%. */
import { dailyIsland } from '../src/sim/replay.ts';
import { recapFrom } from '../src/sim/recap.ts';
import { skilled } from './player.ts';

const KIND = process.argv[2] ?? 'yes', RUNS = Number(process.argv[3] ?? 300);
const play = (seed: number, force: string | null) => {
  const { d } = dailyIsland(seed); let last, seen = false;
  do {
    d.autoAssign('smart');
    while (!d.dayComplete) {
      const c = d.nextCard();
      const pick = c.kind === KIND && force && c.options.some(o => o.id === force) ? force : skilled(c, d.state.rations, d.state.day).id;
      if (c.kind === KIND) seen = true;
      d.choose(c, pick);
    }
    last = d.endDay();
  } while (!last.final);
  return { seen, score: recapFrom(d, last).score, alive: last.gameOver === null ? 1 : 0 };
};
let ids: string[] = [];
const wins = new Map<string, number>(), sum = new Map<string, number>(), alive = new Map<string, number>();
let n = 0, fired = 0;
for (let s = 0; s < RUNS; s++) {
  const seed = 90000 + s, base = play(seed, null);
  if (!base.seen) continue;
  fired++;
  if (!ids.length) {
    // discover option ids from a dealt card
    const { d } = dailyIsland(seed); let found = null;
    do { d.autoAssign('smart'); while (!d.dayComplete && !found) { const c = d.nextCard(); if (c.kind === KIND) found = c; else d.choose(c, skilled(c, d.state.rations, d.state.day).id); } if (!found) d.endDay(); } while (!found);
    ids = found.options.map(o => o.id);
  }
  const res = ids.map(id => ({ id, ...play(seed, id) }));
  n++;
  for (const r of res) { sum.set(r.id, (sum.get(r.id) ?? 0) + r.score); alive.set(r.id, (alive.get(r.id) ?? 0) + r.alive); }
  for (const r of res) if (res.every(o => o === r || (r.score > o.score && r.alive >= o.alive))) wins.set(r.id, (wins.get(r.id) ?? 0) + 1);
}
console.log(`\n  ${KIND}: fires in ${Math.round(100 * fired / RUNS)}% of ${RUNS} skilled islands`);
console.log('  ' + ids.map(id => `${id} wins ${Math.round(100 * (wins.get(id) ?? 0) / Math.max(1, n))}% (mean ${Math.round((sum.get(id) ?? 0) / Math.max(1, n))}, survives ${Math.round(100 * (alive.get(id) ?? 0) / Math.max(1, n))}%)`).join(' · '));
