/** Flow instrument: is a drifting mean a leak, or a residual?
 *
 *  Built for standing, where the mean rode a 2% imbalance from 17 to 25 and
 *  the fix turned out to be a controller rather than better balance (D32).
 *  Kept because the same question applies to any two-sided channel, and the
 *  answer is not guessable: affinity has a LARGER residual than standing did
 *  (1.08 : 1, +0.18 per edge per day) and does not run away, because the
 *  warm side is bounded by the diminishing approach curve and the ceiling
 *  while the cold side escalates. Bounded with a hump, not a ratchet.
 *
 *  npm run flow -- [days] [channel]
 */
import { makeRng } from '../src/core/rng.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
const DAYS = Number(process.argv[2] ?? 24);
const FIELD = (process.argv[3] ?? 'affinity') as 'affinity' | 'respect';
let up = 0, down = 0, days = 0;
const byDay: number[][] = [];
for (let run = 0; run < 150; run++) {
  const rng = makeRng(9000 + run);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = initialRelations(cast, rng);
  const d = new Director(cast, rel, rng, 9000 + run);
  const snap = () => { const m = new Map<string, number>();
    for (const a of cast) for (const b of cast) if (a !== b) m.set(`${a.id}>${b.id}`, rel.get(a.id, b.id)[FIELD]);
    return m; };
  for (let day = 0; day < DAYS; day++) {
    d.autoAssign('smart');
    const b0 = snap();
    while (!d.dayComplete) {
      const c = d.nextCard();
      const o = (c.kind === 'sickness' || c.kind === 'mediation') ? c.options[0]!
        : c.kind === 'spectacle' ? (Number((c.slots?.ODDS??'0%').replace('%','')) >= 55 ? c.options[0]! : c.options[1]!)
        : c.options[0]!.rations >= c.options[1]!.rations ? c.options[0]! : c.options[1]!;
      d.choose(c, o.id);
    }
    const s = d.endDay();
    const a1 = snap();
    for (const [k, v] of a1) { const dv = v - b0.get(k)!; if (dv > 0) up += dv; else down += dv; }
    const vals = [...a1.values()];
    (byDay[day] ||= []).push(vals.reduce((a, b) => a + b, 0) / vals.length);
    days++;
    if (s.gameOver) break;
  }
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
console.log(`\n  ${FIELD.toUpperCase()}, ${DAYS} days`);
console.log(`    up ${up.toFixed(0)}   down ${down.toFixed(0)}   ratio ${(up / -down).toFixed(2)} : 1`);
console.log(`    net ${((up + down) / days / 30).toFixed(2)} per edge per day`);
console.log(`    island mean ${FIELD} by day:`);
console.log(`      ${byDay.map((xs, i) => `d${i + 1} ${mean(xs).toFixed(0)}`).join('  ')}\n`);
