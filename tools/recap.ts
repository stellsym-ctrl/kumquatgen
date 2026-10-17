/** Recap instrument: the D50 gates for the camaraderie headline.
 *
 *  Ranking across stand-in policies, the spread the labels are set on,
 *  the paired yes/no test for the child card, whether a survivor
 *  outscores an island that died, and whether early deaths still fill
 *  the card.
 *
 *  npm run recap -- [runs]      BASE=<seed> to move the batch
 */
import { makeRng } from '../src/core/rng.ts';
import { choose, type Policy } from './player.ts';
import { Director, ISLAND_DAYS } from '../src/sim/director.ts';
import type { DaySummary } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { recapFrom, type Recap } from '../src/sim/recap.ts';
import { LABELS } from '../src/sim/score.ts';

const RUNS = Number(process.argv[2] ?? 800);
const BASE = Number(process.env.BASE ?? 40000);

function play(seed: number, policy: Policy, force = ''): { recap: Recap; last: DaySummary; asked: boolean } {
  const rng = makeRng(seed), prng = makeRng(seed ^ 0x9e3779b9);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const d = new Director(cast, initialRelations(cast, rng), rng, seed);
  let last!: DaySummary, asked = false;
  for (let day = 0; day < ISLAND_DAYS; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) {
      const c = d.nextCard();
      let o = choose(policy, c, prng, d.state.rations, d.state.day);
      if (c.kind === 'procreate') { asked = true; if (force) o = c.options.find(x => x.id === force)!; }
      d.choose(c, o.id);
    }
    last = d.endDay();
    if (last.final) break;
  }
  return { recap: recapFrom(d, last), last, asked };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))] ?? 0; };

console.log(`\n  RECAP  (${RUNS} runs, daily cast, BASE ${BASE})`);
const all: Record<string, ReturnType<typeof play>[]> = {};
for (const p of ['skilled', 'kind', 'careless', 'harsh'] as Policy[]) {
  const rs = all[p] = Array.from({ length: RUNS }, (_, i) => play(BASE + i, p));
  const surv = rs.filter(r => !r.last.gameOver);
  console.log(`    ${p.padEnd(9)} camaraderie ${mean(rs.map(r => r.recap.score)).toFixed(0).padStart(4)}   survival ${(100 * surv.length / RUNS).toFixed(0)}%`);
}
console.log('      gate: skilled > kind, careless > harsh');

const sk = all.skilled!;
const surv = sk.filter(r => !r.last.gameOver).map(r => r.recap.score);
const dead = sk.filter(r => r.last.gameOver).map(r => r.recap.score);
console.log(`\n    skilled survivors p10/50/90   ${q(surv, .1)} / ${q(surv, .5)} / ${q(surv, .9)}`);
console.log(`    survivors ${mean(surv).toFixed(0)} vs islands that died ${mean(dead).toFixed(0)}     gate: survivors higher`);
const labels = new Map<string, number>();
for (const r of sk) labels.set(r.recap.label, (labels.get(r.recap.label) ?? 0) + 1);
console.log('    labels (skilled): ' + LABELS.map(([, l]) => `${l} ${(100 * (labels.get(l) ?? 0) / RUNS).toFixed(0)}%`).join(' · '));

let wins = 0, n = 0, gap = 0;
for (let i = 0; i < RUNS * 2; i++) {
  const y = play(BASE + i, 'skilled', 'yes'); if (!y.asked) continue;
  const no = play(BASE + i, 'skilled', 'no'); n++;
  const g = y.recap.score - no.recap.score; gap += g; if (g > 0) wins++;
}
console.log(`\n    child: yes beats no in ${(100 * wins / n).toFixed(0)}% of ${n} paired islands, mean gap ${(gap / n).toFixed(1)}   gate 60-75%`);

const flat = Object.values(all).flat();
const earliest = Math.min(...flat.map(r => r.last.day));
const early = flat.filter(r => r.last.day <= Math.max(8, earliest));
const filled = early.map(r => r.recap.awards.length);
console.log(`    earliest ending day ${earliest}; ${early.length} islands over by day ${Math.max(8, earliest)}, awards min ${Math.min(...filled)} mean ${mean(filled).toFixed(1)}   gate >= 4`);

const show = sk.find(r => r.recap.awards.some(a => a.id === 'generation') && !r.last.gameOver) ?? sk[0]!;
const R = show.recap;
console.log(`\n    sample, seed ${R.seed}:\n      CAMARADERIE ${R.score} · ${R.label}\n      ${R.peace}\n      ${R.facts}\n      ${R.ending}`);
for (const a of R.awards) console.log(`      ${a.title.padEnd(16)} ${a.line}${a.detail ? `  — ${a.detail}` : ''}`);
console.log('');
