/** Children instrument: the Part C gates, measured in one place.
 *
 *  Does the procreate card fire, does a pure rations-maximiser ever say
 *  yes (if never, the card is arithmetic), do children grow up before the
 *  island ends, do distant parents make conflicted children, and does
 *  every orphan get a card.
 *
 *  npm run children -- [runs] [days]
 */
import { makeRng } from '../src/core/rng.ts';
import { skilled } from './player.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations } from '../src/sim/setup.ts';
import { MAX_POPULATION } from '../src/sim/cards.ts';
import type { Card, Option } from '../src/sim/cards.ts';

const RUNS = Number(process.argv[2] ?? 300);
/** Forced answer to every procreate card: '', 'yes' or 'no'. The real
 *  dominance test — what each answer does to the island — rather than the
 *  number printed on the option. */
const FORCE = process.env.FORCE ?? '';
const DAYS = Number(process.argv[3] ?? 20);

/** Rations only: the stand-in that broke four cards before. */
const greedy = (c: Card): Option =>
  c.options.reduce((a, b) => ((b.rations ?? 0) > (a.rations ?? 0) ? b : a));

let askedRuns = 0, askedSurvived = 0, askedHostile = 0, fired = 0, asked = 0, yes = 0, greedyYes = 0, births = 0, matured = 0, survived = 0,
  overCap = 0, orphaned = 0, orphanCards = 0, silentOrphans = 0;
const gaps: { gap: number; conflicted: boolean }[] = [];

for (let run = 0; run < RUNS; run++) {
  const seed = Number(process.env.BASE ?? 7100) + run;
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = initialRelations(cast, rng);
  const d = new Director(cast, rel, rng, seed);
  let any = false, over = false, last: ReturnType<typeof d.endDay> | null = null;
  const born = new Set<string>(), grown = new Set<string>(), orphanSeen = new Set<string>(), answered = new Set<string>(), stillOrphan = new Set<string>();
  for (let day = 0; day < DAYS; day++) {
    d.autoAssign('smart');
    while (!d.dayComplete) {
      const c = d.nextCard();
      if (c.kind === 'procreate') {
        any = true; asked++;
        if (greedy(c).id === 'yes') greedyYes++;
      }
      if (c.kind === 'orphan') { orphanCards++; answered.add(c.roles?.child ?? ''); }
      let o = skilled(c, d.state.rations, d.state.day);
      if (c.kind === 'procreate' && FORCE) o = c.options.find(x => x.id === FORCE)!;
      if (c.kind === 'procreate' && o.id === 'yes') {
        yes++;
        const [a, b] = c.cast.map(id => d.cast.find(v => v.id === id)!);
        const before = new Set(d.cast.map(v => v.id));
        d.choose(c, o.id);
        const kid = d.cast.find(v => !before.has(v.id));
        if (kid) {
          born.add(kid.id);
          const gap = Math.hypot(a.core.intensity - b.core.intensity, a.core.warmth - b.core.warmth);
          gaps.push({ gap, conflicted: kid.conflicted });
        }
        continue;
      }
      d.choose(c, o.id);
    }
    const s = d.endDay();
    last = s;
    for (const v of d.cast) if (born.has(v.id) && v.maturesOn === null) grown.add(v.id);
    // An orphan counts as silent only if they were still one the next
    // morning and no card ever asked about them; a parent found the same
    // day is not an orphan anybody needed to answer for.
    for (const v of d.orphans()) { if (orphanSeen.has(v.id)) stillOrphan.add(v.id); orphanSeen.add(v.id); }
    if (d.cast.length > MAX_POPULATION) over = true;
    if (s.gameOver) break;
    if (day === DAYS - 1) survived++;
  }
  if (any) { fired++; askedRuns++; askedHostile += last?.hostilePairs.length ?? 0;
    if (last && !last.gameOver && last.day >= DAYS) askedSurvived++; }
  births += born.size; matured += grown.size;
  orphaned += orphanSeen.size;
  for (const id of stillOrphan) if (!answered.has(id)) silentOrphans++;
  if (over) overCap++;
}

const pct = (n: number, d: number) => d ? `${Math.round(100 * n / d)}%` : '—';
gaps.sort((a, b) => a.gap - b.gap);
const half = Math.floor(gaps.length / 2);
const near = gaps.slice(0, half), far = gaps.slice(half);
const share = (xs: typeof gaps) => pct(xs.filter(g => g.conflicted).length, xs.length);
console.log(`
  CHILDREN  (${RUNS} runs x ${DAYS} days, daily cast, skilled)
    procreate fires in            ${pct(fired, RUNS)} of runs        gate 25-40%
    skilled says yes              ${pct(yes, asked)} of askings
    rations-maximiser says yes    ${pct(greedyYes, asked)}               gate not 0% or 100%
    births                        ${births}
    grown up before the end       ${pct(matured, births)}               gate 50-70% (skilled only says yes by day 14)
    conflicted child, near parents ${share(near)}   far parents ${share(far)}
    orphans                       ${orphaned}, answered by a card ${pct(orphaned - silentOrphans, orphaned)}
    runs over ${MAX_POPULATION}                    ${overCap}
    survival                      ${pct(survived, RUNS)}               gate 65-80%
    islands that were asked       survival ${pct(askedSurvived, askedRuns)}   hostile pairs at end ${(askedHostile / askedRuns).toFixed(1)}${FORCE ? `   (every answer forced: ${FORCE})` : ''}
`);
