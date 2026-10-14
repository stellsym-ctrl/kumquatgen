/** Economy instrument. Runs many seeds and reports where the food goes.
 *  npx tsx tools/economy.ts [runs] [days] */
import { makeRng } from '../src/core/rng.ts';

import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations, randomCast } from '../src/sim/setup.ts';
import type { Policy } from '../src/sim/sectors.ts';

const RUNS = Number(process.argv[2] ?? 200);
const DAYS = Number(process.argv[3] ?? 20);
const strategies = ['kind', 'harsh', 'random', 'smart'] as const;
const POLICY = (process.argv[4] ?? 'spread') as Policy;

for (const strategy of strategies) {
  const collapseDays: number[] = [];
  const curves: number[][] = [];
  const byKind = new Map<string, { n: number; sum: number }>();
  const causes = new Map<string, number>();
  let haltedDays = 0, dayCount = 0;
  let survived = 0;

  for (let run = 0; run < RUNS; run++) {
    const rng = makeRng(1000 + run);
    const SIZE = Number(process.argv[6] ?? 6);
    const MODE = SIZE === 6 ? 'daily' : 'personal';
    const cast = (process.argv[5] ?? 'daily') === 'random'
      ? buildCast(randomCast(makeRng(400000 + run), 'personal', SIZE), 'personal')
      : buildCast(defaultSlots(MODE, [], SIZE), MODE);
    const rel = initialRelations(cast, rng);
    const d = new Director(cast, rel, rng, 1000 + run);
    const curve: number[] = [];
    let dead = 0;
    for (let day = 0; day < DAYS; day++) {
      // The morning: the player looks at the warnings and moves people.
      d.autoAssign(POLICY);
      while (!d.dayComplete) {
        const card = d.nextCard();
        let opt;
        if (strategy === 'kind') opt = card.options[0];
        else if (strategy === 'harsh') opt = card.options[1];
        else if (strategy === 'random') opt = card.options[Math.floor(rng() * 2)]!;
        else {
          // A plausible skilled player: always answer a crisis, mediate a real
          // feud, otherwise protect the stockpile.
          if (card.kind === 'sickness') opt = card.options[0];
          else if (card.kind === 'mediation') opt = card.options[0];
          else opt = card.options[0].rations >= card.options[1].rations
            ? card.options[0] : card.options[1];
        }
        const rec = byKind.get(card.kind) ?? { n: 0, sum: 0 };
        rec.n++; rec.sum += opt.rations;
        byKind.set(card.kind, rec);
        d.choose(card, opt.id);
      }
      const s = d.endDay();
      curve.push(s.rations);
      dayCount++;
      if (s.production.halted.length) haltedDays++;
      if (s.gameOver && !dead) { dead = s.day; causes.set(s.gameOver, (causes.get(s.gameOver) ?? 0) + 1); break; }
    }
    curves.push(curve);
    if (dead) collapseDays.push(dead); else survived++;
  }

  const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
  console.log(`\n  \x1b[1m${strategy.toUpperCase()}\x1b[0m  (${RUNS} runs, ${DAYS} days, ${POLICY} assignment)`);
  console.log(`  survived ${DAYS} days: ${(survived / RUNS * 100).toFixed(0)}%` +
    (collapseDays.length ? `   mean collapse: day ${mean(collapseDays).toFixed(1)}` : '') +
    (causes.size ? `   (${[...causes].map(([c, n]) => `${c} ${n}`).join(', ')})` : ''));
  const maxLen = Math.max(...curves.map(c => c.length));
  const avg: string[] = [];
  for (let i = 0; i < Math.min(maxLen, 10); i++) {
    const vals = curves.map(c => c[i]).filter((v): v is number => v !== undefined);
    avg.push(`d${i + 1} ${mean(vals).toFixed(0)}`);
  }
  console.log(`  mean rations  ${avg.join('  ')}`);
  const lastProd = curves.length ? '' : '';
  void lastProd;
  console.log(`  feud halted a sector on ${(haltedDays / Math.max(1, dayCount) * 100).toFixed(0)}% of days`);
  const cardFlow = [...byKind.entries()]
    .map(([k, v]) => `${k} ${(v.sum / v.n >= 0 ? '+' : '')}${(v.sum / v.n).toFixed(1)}`)
    .join('  ');
  console.log(`  per card      ${cardFlow}`);
  const totalCards = [...byKind.values()].reduce((n, v) => n + v.n, 0);
  const totalFlow = [...byKind.values()].reduce((n, v) => n + v.sum, 0);
  console.log(`  card flow/day ${(totalFlow / totalCards * 3).toFixed(1)}   (production now carries the rest)`);
}
console.log();
