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
import { DISGRACED, DIMINISHED, WELL_LIKED, CHERISHED, bandOf } from '../src/sim/standing.ts';

const RUNS = Number(process.argv[2] ?? 300);
const DAYS = Number(process.argv[3] ?? 20);
const CASTING = process.argv[4] ?? 'daily';
const SIZE = Number(process.argv[6] ?? 6);
const REDEEM = process.argv[5] !== 'no-redeem';
const byDay: number[][] = [];          // island mean standing
const spreadByDay: number[][] = [];    // best villager minus worst
const perV: number[][] = [];           // final standing per canonical villager
const deltas: number[] = [];           // per-card respect movement
let cards = 0, cardsMovingRespect = 0;
const lowEver: number[] = [];
let disgracedRuns = 0, recoveredRuns = 0, climbedRuns = 0, diminishedRuns = 0;
const kinds = new Map<string, number>();
const shameEver: number[] = [];
const perRunR: number[] = [];
const highEver: number[] = [];
let esteemedRuns = 0, cherishedRuns = 0;

for (let run = 0; run < RUNS; run++) {
  const rng = makeRng(9000 + run);
  const cast = CASTING === 'random'
    ? buildCast(randomCast(makeRng(400000 + run), 'personal', SIZE), 'personal')
    : buildCast(defaultSlots(SIZE === 6 ? 'daily' : 'personal', [], SIZE), SIZE === 6 ? 'daily' : 'personal');
  const rel = initialRelations(cast, rng);
  const d = new Director(cast, rel, rng, 9000 + run);
  const standing = (v) => cast.filter(o => o !== v)
    .reduce((n, o) => n + rel.get(o.id, v.id).respect, 0) / (cast.length - 1);
  let low = 100, high = -100, maxShame = 0;
  // Track the individuals, not the island's worst slot: with 98% of runs
  // ending with somebody below zero, "the worst villager climbed back" was
  // never true and recovery read as a flat 0%.
  const fell = new Set<string>(), rose = new Set<string>();
  // Two readings of "the way back exists". Climbing from DISGRACED to
  // above zero is full rehabilitation and a very high bar; climbing out of
  // the disgraced band and staying out is the arc the player actually
  // plays, so both are reported.
  const trough = new Map<string, number>(), climbed = new Set<string>();

  for (let day = 0; day < DAYS; day++) {
    d.autoAssign('smart');
    // A player trying to rehabilitate someone: put whoever the island has
    // turned on somewhere they can be seen doing well. This is the lever
    // the redemption streak is designed around, and autoAssign does not
    // know about it, so a harness that only calls autoAssign cannot tell
    // whether the way back works.
    if (REDEEM) {
      const worst = cast.map(v => ({ v, s: standing(v) })).sort((a, b) => a.s - b.s)[0]!;
      if (worst.s < 0) d.assign(worst.v.id, 'fields');
    }
    while (!d.dayComplete) {
      const c = d.nextCard();
      kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
      const before = cast.map(standing);
      // A plausible skilled player: answer crises, mediate real feuds, take
      // a gamble when the odds read well, otherwise protect the stockpile.
      let o;
      if (c.kind === 'sickness' || c.kind === 'mediation') o = c.options[0]!;
      else if (c.kind === 'spectacle')
        o = Number((c.slots?.ODDS ?? '0%').replace('%', '')) >= 55 ? c.options[0]! : c.options[1]!;
      else o = c.options[0]!.rations >= c.options[1]!.rations ? c.options[0]! : c.options[1]!;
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
    high = Math.max(high, Math.max(...vals));
    maxShame = Math.max(maxShame, ...cast.map(v => v.shame));
    cast.forEach((v, i) => {
      const now = vals[i]!;
      if (now <= DISGRACED) fell.add(v.id);
      else if (fell.has(v.id) && now > DIMINISHED) rose.add(v.id);
      if (fell.has(v.id)) {
        trough.set(v.id, Math.min(trough.get(v.id) ?? now, now));
        if (now - trough.get(v.id)! >= 20) climbed.add(v.id);
      }
    });
    if (s.gameOver || day === DAYS - 1) {
      cast.forEach((v, i) => (perV[i] ||= []).push(standing(v)));
      lowEver.push(low); shameEver.push(maxShame); highEver.push(high);
      if (high >= WELL_LIKED) esteemedRuns++;
      if (high >= CHERISHED) cherishedRuns++;
      // Within-run rank correlation. Averaging final standing across runs
      // first was the wrong test: it asks whether the ordering is the
      // effort ordering ON AVERAGE, which stays near 1 even when no single
      // island's ordering matches. The question is whether YOUR island's
      // pecking order was decided by what happened on it.
      {
        const fin = cast.map(v => standing(v));
        const eff = cast.map(v => v.axes.effort);
        const rk = (xs) => xs.map(x => xs.filter(y => y < x).length);
        const rf = rk(fin), re2 = rk(eff), n = fin.length;
        const dd = rf.reduce((acc, r, i) => acc + (r - re2[i]) ** 2, 0);
        perRunR.push(1 - 6 * dd / (n * (n * n - 1)));
      }
      if (fell.size) disgracedRuns++;
      if (fell.size && rose.size) recoveredRuns++;
      if (fell.size && climbed.size) climbedRuns++;
      if (Math.min(...vals) <= DIMINISHED) diminishedRuns++;
      break;
    }
  }
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const cast0 = buildCast(defaultSlots(SIZE === 6 ? 'daily' : 'personal', [], SIZE), SIZE === 6 ? 'daily' : 'personal');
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
console.log(`\n  THE TOP OF THE SCALE`);
const hq = [...highEver].sort((a,b)=>a-b), lq = [...lowEver].sort((a,b)=>a-b);
const pq = (xs, p) => xs[Math.floor(p * (xs.length - 1))];
console.log(`    peak high by run   p10 ${pq(hq,0.1).toFixed(0)}  median ${pq(hq,0.5).toFixed(0)}  p75 ${pq(hq,0.75).toFixed(0)}  p85 ${pq(hq,0.85).toFixed(0)}  p95 ${pq(hq,0.95).toFixed(0)}`);
console.log(`    peak low  by run   p5 ${pq(lq,0.05).toFixed(0)}  p15 ${pq(lq,0.15).toFixed(0)}  p30 ${pq(lq,0.3).toFixed(0)}  median ${pq(lq,0.5).toFixed(0)}`);
console.log(`    highest standing ever seen              ${mean(highEver).toFixed(0)}  (best run ${Math.max(...highEver).toFixed(0)})`);
console.log(`    runs reaching WELL LIKED (>=${WELL_LIKED})        ${(esteemedRuns / RUNS * 100).toFixed(0)}%`);
console.log(`    runs reaching CHERISHED  (>=${CHERISHED})        ${(cherishedRuns / RUNS * 100).toFixed(0)}%`);

console.log(`\n  THE BOTTOM OF THE SCALE`);
console.log(`    runs with a disgraced villager (<=${DISGRACED})  ${(disgracedRuns / RUNS * 100).toFixed(0)}%`);
console.log(`    ...who climbed back above ${DIMINISHED}             ${(recoveredRuns / Math.max(1, disgracedRuns) * 100).toFixed(0)}%`);
console.log(`    ...who climbed 20+ off their trough      ${(climbedRuns / Math.max(1, disgracedRuns) * 100).toFixed(0)}%`);
console.log(`    runs ending with someone below ${DIMINISHED}        ${(diminishedRuns / RUNS * 100).toFixed(0)}%`);
console.log(`    peak shame reached                      ${mean(shameEver).toFixed(0)}`);
const tot = [...kinds.values()].reduce((a, b) => a + b, 0);
console.log(`\n  CARD MIX  ${[...kinds].map(([k, n]) => `${k} ${(n / tot * 100).toFixed(0)}%`).join('  ')}`);
console.log(`    standing vs effort, rank r  ${mean(perRunR).toFixed(2)} within a run   ${(1 - 6 * dsum / (n * (n * n - 1))).toFixed(2)} averaged across runs`);
console.log(`                                (1.00 = standing is just a readout of the effort axis)`);
console.log();
