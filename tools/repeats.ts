/* Repetition and progression across an island (D62).
 *
 *   node --experimental-strip-types tools/repeats.ts [runs] [policy]
 *
 * The review: "they should not get the same options back to back each
 * day", and "as the days progress, the questions should change and get
 * more complicated". Measured, not argued:
 *   - back-to-back: share of days that repeat a card kind from yesterday
 *   - same people: share of cards whose first two roles are the same two
 *     villagers as the last card of that kind
 *   - progression: share of everyday cards in days 1-7 / 8-14 / 15-20
 */
import { dailyIsland } from '../src/sim/replay.ts';
import { skilled, careless } from './player.ts';
import { streamFor } from '../src/core/rng.ts';
import { STORY_ROLE } from '../src/sim/cards.ts';

const RUNS = Number(process.argv[2] ?? 400), POLICY = process.argv[3] ?? 'skilled';
const EVERYDAY = new Set(['labour', 'vanity', 'cleanse', 'grudge', 'spectacle', 'exposure', 'mediation']);
let shaped = 0, threeRoles = 0, days = 0, repeatDays = 0, cards = 0, samePeople = 0, kindCards = 0;
const bucket = [[0, 0], [0, 0], [0, 0]];
const kinds = new Map<string, number>();
for (let r = 0; r < RUNS; r++) {
  const seed = 50000 + r, pick = streamFor(seed, 'p'), { d } = dailyIsland(seed);
  const lastCast = new Map<string, string>();
  let yesterday: string[] = [], last;
  do {
    d.autoAssign(POLICY === 'skilled' ? 'smart' : 'random');
    const today: string[] = [];
    while (!d.dayComplete) {
      const c = d.nextCard(); cards++; today.push(c.kind); kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
      const pair = c.cast.slice(0, 2).sort().join('|');
      if (lastCast.has(c.kind)) { kindCards++; if (lastCast.get(c.kind) === pair) samePeople++; }
      lastCast.set(c.kind, pair);
      const b = d.state.day <= 7 ? 0 : d.state.day <= 14 ? 1 : 2;
      bucket[b]![1]!++; if (EVERYDAY.has(c.kind)) bucket[b]![0]!++;
      d.choose(c, (POLICY === 'skilled' ? skilled(c, d.state.rations, d.state.day) : careless(c, pick)).id);
    }
    if (new Set(today.map(k => STORY_ROLE[k as keyof typeof STORY_ROLE])).size >= 3) threeRoles++;
    if (today.some(k => STORY_ROLE[k as keyof typeof STORY_ROLE] === 'continuation') && today.some(k => STORY_ROLE[k as keyof typeof STORY_ROLE] === 'light')) shaped++;
    days++; if (today.some(k => k !== 'sickness' && yesterday.includes(k))) repeatDays++;
    yesterday = today; last = d.endDay();
  } while (!last.final);
}
const pct = (a: number, b: number) => `${Math.round(100 * a / Math.max(1, b))}%`;
console.log(`\n  REPEATS  (${RUNS} runs, ${POLICY})`);
console.log(`    days repeating a kind from yesterday (not the sickness crisis) ${pct(repeatDays, days)}`);
console.log(`    days with three different story roles   ${pct(threeRoles, days)}   with a continuation and a light moment ${pct(shaped, days)}`);
console.log(`    cards casting the same two as last time ${pct(samePeople, kindCards)}`);
console.log(`    everyday cards by stage   days 1-7 ${pct(bucket[0]![0]!, bucket[0]![1]!)} · 8-14 ${pct(bucket[1]![0]!, bucket[1]![1]!)} · 15-20 ${pct(bucket[2]![0]!, bucket[2]![1]!)}`);
console.log(`    mix   ${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pct(n, cards)}`).join(' · ')}`);
