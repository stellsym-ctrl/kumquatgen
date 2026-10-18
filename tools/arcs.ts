/** Arcs instrument: the D51 gates for the favour, the ultimatum and the cove.
 *
 *  How often each fires, how each resolves, whether any option is a
 *  best answer (each option forced on the first occurrence, paired against
 *  the others on the same seed), and what the island looks like overall.
 *
 *  npm run arcs -- [runs]      BASE=<seed> to move the batch
 */
import { makeRng } from '../src/core/rng.ts';
import { choose, type Policy } from './player.ts';
import { Director, ISLAND_DAYS } from '../src/sim/director.ts';
import type { DaySummary } from '../src/sim/director.ts';
import type { CardKind } from '../src/sim/cards.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { recapFrom } from '../src/sim/recap.ts';

const RUNS = Number(process.argv[2] ?? 600);
const BASE = Number(process.env.BASE ?? 40000);

interface Out { score: number; survived: boolean; hostile: number; exiles: number; minPop: number;
  kinds: Map<string, number>; picks: string[]; beats: string[]; met: Set<string> }

/** Plays one island. `force` answers the first card of a kind with a given option. */
function play(seed: number, policy: Policy, force?: { kind: CardKind; option: string }): Out {
  const rng = makeRng(seed), prng = makeRng(seed ^ 0x9e3779b9);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const d = new Director(cast, initialRelations(cast, rng), rng, seed);
  let last!: DaySummary, forced = false, minPop = 99;
  const kinds = new Map<string, number>(), picks: string[] = [], beats: string[] = [], met = new Set<string>();
  for (let day = 0; day < ISLAND_DAYS; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) {
      const c = d.nextCard();
      kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
      let o = choose(policy, c, prng, d.state.rations, d.state.day);
      if (force && !forced && c.kind === force.kind) {
        const f = c.options.find(x => x.id === force.option);
        if (f) { o = f; forced = true; }
        met.add(c.kind);
      }
      picks.push(`${c.kind}.${o.threadKey?.split('.').slice(1).join('.') || o.id}`);
      d.choose(c, o.id);
    }
    last = d.endDay();
    beats.push(...last.beats);
    minPop = Math.min(minPop, d.present.length);
    if (last.final) break;
  }
  return { score: recapFrom(d, last).score, survived: !last.gameOver, hostile: last.hostilePairs.length,
    exiles: d.exiled.length, minPop, kinds, picks, beats, met: forced ? new Set([force!.kind]) : new Set() };
}

const pct = (n: number, d: number) => (d ? `${Math.round(100 * n / d)}%` : '—');
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

console.log(`\n  ARCS  (${RUNS} runs x ${ISLAND_DAYS} days, daily cast, BASE ${BASE})`);
const base: Record<string, Out[]> = {};
for (const p of ['skilled', 'careless', 'kind', 'harsh'] as Policy[])
  base[p] = Array.from({ length: RUNS }, (_, i) => play(BASE + i, p));

for (const p of ['skilled', 'careless'] as Policy[]) {
  const rs = base[p]!;
  const fired = (k: string) => pct(rs.filter(r => r.kinds.has(k)).length, RUNS);
  const count = (prefix: string) => rs.flatMap(r => r.picks).filter(x => x.startsWith(prefix)).length;
  console.log(`\n  ${p}`);
  console.log(`    favour fires ${fired('favour')}   back ${count('favour.back')} · refuse ${count('favour.refuse')} · talk ok ${count('favour.talk.ok')} / fail ${count('favour.talk.fail')}     gate 40-60%`);
  console.log(`    ultimatum fires ${fired('ultimatum')}   exile ${count('ultimatum.exile')} · leave ${count('ultimatum.leave')} · stall ${count('ultimatum.stall')} · bluff ${count('ultimatum.bluff')} · defused by mediation ${rs.filter(r => r.picks.includes('ultimatum.stall') && !r.picks.some((x, i) => i > r.picks.indexOf('ultimatum.stall') && /ultimatum\.(exile|leave|bluff)/.test(x))).length}     gate 35-50%`);
  const back = rs.flatMap(r => r.beats).filter(b => b.includes('back from the cove'));
  const closer = back.filter(b => b.includes('Neither of them')).length;
  console.log(`    storm fires ${fired('storm')}   both ${count('storm.both')} · one ${count('storm.one')} · none ${count('storm.none')}   came back closer ${pct(closer, back.length)} of ${back.length}     gate 25-40%, closer 40-60%`);
  console.log(`    confession ${count('confession.tell')} told · ${count('confession.deny')} denied   found out ${count('foundout')}`);
  console.log(`    exiles per run ${mean(rs.map(r => r.exiles)).toFixed(2)}   lowest population ${Math.min(...rs.map(r => r.minPop))}   survival ${pct(rs.filter(r => r.survived).length, RUNS)}   hostile pairs ${mean(rs.map(r => r.hostile)).toFixed(1)}   camaraderie ${mean(rs.map(r => r.score)).toFixed(0)}`);
}
console.log(`\n  camaraderie: ${(['skilled', 'kind', 'careless', 'harsh'] as Policy[]).map(p => `${p} ${mean(base[p]!.map(r => r.score)).toFixed(0)}`).join(' · ')}`);
console.log(`  arc share of all cards (skilled): ${pct(base.skilled!.reduce((n, r) => n + ['favour', 'ultimatum', 'storm', 'confession', 'foundout'].reduce((m, k) => m + (r.kinds.get(k) ?? 0), 0), 0), base.skilled!.reduce((n, r) => n + [...r.kinds.values()].reduce((a, b) => a + b, 0), 0))}`);

// Dominance: force each option on the first card of the kind, paired by seed.
console.log(`\n  DOMINANCE (skilled otherwise; an option "wins" a seed when it beats every`);
console.log(`  other option on camaraderie and does not lose on survival)   gate: none over 65%`);
const SETS: Array<[CardKind, string[]]> = [
  ['favour', ['back', 'refuse', 'talk']],
  ['ultimatum', ['exile', 'leave', 'stall']],
  ['storm', ['both', 'one', 'none']],
  ['confession', ['tell', 'deny']]
];
for (const [kind, opts] of SETS) {
  const seeds = base.skilled!.map((r, i) => (r.kinds.has(kind) ? BASE + i : -1)).filter(s => s >= 0).slice(0, 250);
  const wins = new Map(opts.map(o => [o, 0])); let n = 0;
  const avg = new Map(opts.map(o => [o, [] as number[]]));
  for (const s of seeds) {
    const outs = opts.map(o => play(s, 'skilled', { kind, option: o }));
    if (!outs.every(o => o.met.size)) continue;
    n++;
    outs.forEach((o, i) => avg.get(opts[i]!)!.push(o.score));
    outs.forEach((o, i) => {
      if (outs.every((x, j) => j === i || (o.score > x.score && (o.survived || !x.survived)))) wins.set(opts[i]!, wins.get(opts[i]!)! + 1);
    });
  }
  console.log(`    ${kind.padEnd(11)} ${n} seeds: ` + opts.map(o => `${o} wins ${pct(wins.get(o)!, n)} (mean ${mean(avg.get(o)!).toFixed(0)})`).join(' · '));
}
console.log('');
