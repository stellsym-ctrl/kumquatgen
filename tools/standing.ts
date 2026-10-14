/** Standing instrument: what the island thinks of each villager.
 *
 *  Standing is the mean respect pointed AT a villager. Respect has been
 *  written by every card since the first commit and read by nothing, so
 *  this exists to answer whether it is worth reading.
 *
 *  npm run standing -- [runs] [days] [cast]
 */
import { makeRng } from '../src/core/rng.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations, randomCast } from '../src/sim/setup.ts';

const RUNS = Number(process.argv[2] ?? 300);
const DAYS = Number(process.argv[3] ?? 12);
const CASTING = process.argv[4] ?? 'daily';
const byDay: number[][] = [];          // island mean standing
const spreadByDay: number[][] = [];    // best villager minus worst
const perV: number[][] = [];           // final standing per canonical villager
const deltas: number[] = [];           // per-card respect movement
let cards = 0, cardsMovingRespect = 0;
const lowEver: number[] = [];          // lowest standing any villager reached

for (let run = 0; run < RUNS; run++) {
  const rng = makeRng(9000 + run);
  const cast = CASTING === 'random'
    ? buildCast(randomCast(makeRng(400000 + run)), 'personal')
    : buildCast(defaultSlots('daily'), 'daily');
  const rel = initialRelations(cast, rng);
  const d = new Director(cast, rel, rng, 9000 + run);
  const standing = (v) => cast.filter(o => o !== v)
    .reduce((n, o) => n + rel.get(o.id, v.id).respect, 0) / (cast.length - 1);
  let low = 100;

  for (let day = 0; day < DAYS; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) {
      const c = d.nextCard();
      const before = cast.map(standing);
      const o = (c.kind === 'sickness' || c.kind === 'mediation') ? c.options[0]!
        : c.options[0]!.rations >= c.options[1]!.rations ? c.options[0]! : c.options[1]!;
      d.choose(c, o.id);
      const after = cast.map(standing);
      cards++;
      const moved = after.map((x, i) => Math.abs(x - before[i]!)).reduce((a, b) => a + b, 0);
      if (moved > 0.5) cardsMovingRespect++;
      for (let i = 0; i < after.length; i++) deltas.push(after[i]! - before[i]!);
    }
    const s = d.endDay();
    const vals = cast.map(standing);
    (byDay[day] ||= []).push(vals.reduce((a, b) => a + b, 0) / vals.length);
    (spreadByDay[day] ||= []).push(Math.max(...vals) - Math.min(...vals));
    low = Math.min(low, Math.min(...vals));
    if (s.gameOver || day === DAYS - 1) {
      cast.forEach((v, i) => (perV[i] ||= []).push(standing(v)));
      lowEver.push(low);
      break;
    }
  }
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const cast0 = buildCast(defaultSlots('daily'), 'daily');
console.log(`\n  ISLAND MEAN STANDING BY DAY`);
console.log(`    ${byDay.map((xs, i) => `d${i + 1} ${mean(xs).toFixed(0)}`).join('  ')}`);
console.log(`\n  SPREAD (best villager - worst) BY DAY`);
console.log(`    ${spreadByDay.map((xs, i) => `d${i + 1} ${mean(xs).toFixed(0)}`).join('  ')}`);
console.log(`\n  FINAL STANDING PER VILLAGER`);
cast0.forEach((v, i) => console.log(`    ${v.name.padEnd(8)} ${v.archetype.padEnd(16)} ${mean(perV[i]!).toFixed(0).padStart(5)}   effort ${v.axes.effort.toFixed(2)}`));
const nz = deltas.filter(x => Math.abs(x) > 0.01);
console.log(`\n  MOVEMENT`);
console.log(`    cards moving any standing   ${(cardsMovingRespect / cards * 100).toFixed(0)}%`);
console.log(`    mean |move| when it moves   ${mean(nz.map(Math.abs)).toFixed(2)} points of standing`);
console.log(`    lowest standing ever seen   ${mean(lowEver).toFixed(0)}  (worst run ${Math.min(...lowEver).toFixed(0)})`);
const rank = (xs: number[]) => xs.map(x => xs.filter(y => y < x).length);
const fin = cast0.map((_, i) => mean(perV[i]!));
const eff = cast0.map(v => v.axes.effort);
const rf = rank(fin), re_ = rank(eff);
const n = fin.length;
const dsum = rf.reduce((acc, r, i) => acc + (r - re_[i]!) ** 2, 0);
console.log(`    standing vs effort, rank r  ${(1 - 6 * dsum / (n * (n * n - 1))).toFixed(2)}   (1.00 = standing is just effort)`);
console.log();
