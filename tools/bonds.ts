/** Bond instrument. The warm counterpart to concentration.ts.
 *
 *  Procreation needs a bond held at a threshold for N consecutive days.
 *  Before that trigger is built, this answers: at which (threshold, days)
 *  does it actually fire, and does raising the firing rate flatten the
 *  feuds the game is actually about?
 *
 *  npm run bonds -- [runs] [days]
 */
import { makeRng } from '../src/core/rng.ts';
import { HOSTILE } from '../src/sim/relations.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations, randomCast } from '../src/sim/setup.ts';
import { produce } from '../src/sim/economy.ts';

const RUNS = Number(process.argv[2] ?? 300);
const DAYS = Number(process.argv[3] ?? 20);

const THRESHOLDS = [55, 60, 65, 70, 75, 80, 85, 90];
const WINDOWS = [1, 2, 3, 4];
const PLAYER = process.argv[4] ?? 'smart';
const CASTING = process.argv[5] ?? 'daily';
const SIZE = Number(process.argv[6] ?? 6);   // 'daily' = the fixed six, 'random' = any valid island

/** For one run: pairKey -> affinity on each day it existed. */
type Curve = Map<string, number[]>;

let settledRuns = 0, brokeRuns = 0, breakups = 0;
const settledDays: number[] = [], firstSettledDay: number[] = [];
let warmAwards = 0, warmPairs = 0, warmTotal = 0, warmDays = 0;
const warmShare: number[] = [];

const runs: Array<{
  curve: Curve;
  hostileAtEnd: number;
  deepest: number;
  survivedTo: number;
}> = [];

for (let run = 0; run < RUNS; run++) {
  const rng = makeRng(9000 + run);
  const cast = CASTING === 'random'
    ? buildCast(randomCast(makeRng(400000 + run), 'personal', SIZE), 'personal')
    : buildCast(defaultSlots(SIZE === 6 ? 'daily' : 'personal', [], SIZE), SIZE === 6 ? 'daily' : 'personal');
  const rel = initialRelations(cast, rng);
  const d = new Director(cast, rel, rng, 9000 + run);
  const curve: Curve = new Map();
  const flow = new Map<string, number>();
  let lastDay = 0, settledSeen = false, brokeSeen = false, settledDayCount = 0, firstSettled = 0;

  for (let day = 0; day < DAYS; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) {
      const card = d.nextCard();
      // The skilled player from tools/economy.ts, so bonds and food are
      // measured under the same hand.
      let opt;
      if (PLAYER === 'random') opt = card.options[Math.floor(rng() * 2)]!;
      else if (card.kind === 'sickness' || card.kind === 'mediation') opt = card.options[0]!;
      else opt = card.options[0]!.rations >= card.options[1]!.rations
        ? card.options[0]! : card.options[1]!;
      d.choose(card, opt.id);
    }
    // Peek at the warm inflow endDay is about to award.
    const peek = produce(cast, rel, { offWork: new Set(), sick: d.state.sickId,
      assignment: d.assignment, world: d.world });
    for (const t of peek.teamwork) {
      const k = [t.from, t.to].sort().join('|');
      flow.set(k, (flow.get(k) ?? 0) + t.gain);
      warmTotal += t.gain;
    }
    warmAwards += peek.teamwork.length;
    warmPairs += new Set(peek.teamwork.map(t => [t.from, t.to].sort().join('|'))).size;
    warmDays++;

    const s = d.endDay();
    if (s.settled.length) { settledSeen = true; settledDayCount++; firstSettled ||= s.day; }
    if (s.brokeUp.length) { brokeSeen = true; breakups += s.brokeUp.length; }
    lastDay = s.day;
    for (const a of cast) for (const b of cast) {
      if (a.id >= b.id) continue;
      const k = `${a.id}|${b.id}`;
      const list = curve.get(k) ?? [];
      list.push(rel.worst(a.id, b.id));
      curve.set(k, list);
    }
    if (s.gameOver) break;
  }

  if (settledSeen) settledRuns++;
  if (brokeSeen) brokeRuns++;
  settledDays.push(settledDayCount);
  if (firstSettled) firstSettledDay.push(firstSettled);

  let deepest = 0;
  let hostileAtEnd = 0;
  for (const series of curve.values()) {
    const end = series[series.length - 1] ?? 0;
    deepest = Math.min(deepest, Math.min(...series));
    if (end <= HOSTILE) hostileAtEnd++;
  }
  const flowTotal = [...flow.values()].reduce((a, b) => a + b, 0);
  if (flowTotal > 0) warmShare.push(Math.max(...flow.values()) / flowTotal);
  runs.push({ curve, hostileAtEnd, deepest, survivedTo: lastDay });
}

/** Longest consecutive stretch at or above `t` for any single pair. */
function longestHold(curve: Curve, t: number): number {
  let best = 0;
  for (const series of curve.values()) {
    let n = 0;
    for (const v of series) { n = v >= t ? n + 1 : 0; best = Math.max(best, n); }
  }
  return best;
}

const topBond = (r: { curve: Curve }) =>
  Math.max(...[...r.curve.values()].map(s => Math.max(...s)));

const pct = (n: number) => `${(n / RUNS * 100).toFixed(0)}%`.padStart(6);
const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;

console.log(`\n  ${RUNS} runs x ${DAYS} days, smart assignment, ${PLAYER} player, ${CASTING} cast\n`);

console.log('  TRIGGER RATE  (% of runs where some pair holds >= T for N consecutive days)');
console.log('    T \\ N ' + WINDOWS.map(n => `${n}d`.padStart(6)).join(''));
for (const t of THRESHOLDS) {
  const row = WINDOWS.map(n => pct(runs.filter(r => longestHold(r.curve, t) >= n).length));
  console.log(`    ${String(t).padStart(3)}   ${row.join('')}`);
}

console.log('\n  WARM INFLOW  (where the affinity comes from)');
console.log(`    pairs warmed per day   ${(warmPairs / warmDays).toFixed(1)}   of 15   (${(warmAwards / warmDays).toFixed(1)} directed awards)`);
console.log(`    island inflow per day  +${(warmTotal / warmDays).toFixed(0)} affinity`);
console.log(`    top pair's share       ${(mean(warmShare) * 100).toFixed(0)}%   (uniform across 15 pairs = 7%)`);

console.log('\n  THE LEDGER  (src/sim/bonds.ts, what procreation would read)');
console.log(`    runs producing a settled couple   ${pct(settledRuns)}`);
const fs = [...firstSettledDay].sort((a, b) => a - b);
const fq = (q: number) => fs.length ? fs[Math.floor(q * (fs.length - 1))] : NaN;
console.log(`    settles on day                    min ${fq(0)}  p10 ${fq(0.1)}  median ${fq(0.5)}  p90 ${fq(0.9)}  max ${fq(1)}`);
const buckets = [[2,3],[4,6],[7,10],[11,15],[16,22],[23,32],[33,45],[46,60]];
const hist = buckets.map(([lo, hi]) =>
  `${lo}-${hi}d ${String(fs.filter(d => d >= lo && d <= hi).length).padStart(3)}`);
console.log(`    ${hist.join('  ')}`);
console.log(`    never (in ${DAYS} days)            ${pct(RUNS - fs.length)}`);
console.log(`    days with a settled couple        ${mean(settledDays).toFixed(1)} of 12`);
console.log(`    runs with a break-up              ${pct(brokeRuns)}   (${(breakups / RUNS).toFixed(2)} per run)`);

console.log('\n  PEAK  (highest affinity any pair reached)');
const peaks = runs.map(topBond).sort((a, b) => a - b);
const q = (p: number) => peaks[Math.floor(p * (peaks.length - 1))];
console.log(`    median ${q(0.5)}   p25 ${q(0.25)}   p75 ${q(0.75)}   p90 ${q(0.9)}   max ${q(1)}`);

console.log('\n  POLARIZATION  (does one island hold a feud AND a bond?)');
const both = runs.filter(r => r.deepest <= HOSTILE && topBond(r) >= 60).length;
console.log(`    runs with a hostile pair          ${pct(runs.filter(r => r.deepest <= HOSTILE).length)}`);
console.log(`    runs with a bonded pair (>=60)    ${pct(runs.filter(r => topBond(r) >= 60).length)}`);
console.log(`    runs with BOTH at some point      ${pct(both)}   <- the drama shape`);
console.log(`    hostile pairs at end              ${mean(runs.map(r => r.hostileAtEnd)).toFixed(1)}`);
console.log(`    deepest feud                      ${mean(runs.map(r => r.deepest)).toFixed(0)}`);
const gaps = runs.map(r => {
  const ends = [...r.curve.values()].map(s => s[s.length - 1] ?? 0).sort((a, b) => a - b);
  return (ends[2] ?? 0) - (ends[0] ?? 0);
});
console.log(`    depth gap, worst vs 3rd-worst     ${mean(gaps).toFixed(0)}   (higher = one dominant feud)`);

console.log('\n  SPREAD BY DAY  (mean best pair / mean worst pair)');
const line: string[] = [];
for (let i = 0; i < Math.min(DAYS, 12); i++) {
  const bests: number[] = [], worsts: number[] = [];
  for (const r of runs) {
    const vals = [...r.curve.values()].map(s => s[i]).filter((v): v is number => v !== undefined);
    if (!vals.length) continue;
    bests.push(Math.max(...vals)); worsts.push(Math.min(...vals));
  }
  if (bests.length) line.push(`d${i + 1} ${mean(bests).toFixed(0)}/${mean(worsts).toFixed(0)}`);
}
console.log(`    ${line.join('  ')}\n`);
