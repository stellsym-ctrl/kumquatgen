/** Headless drama-engine harness. No canvas, no UI, no art.
 *  Run: npx tsx tools/simrun.ts [days] [seed] [strategy]
 *  strategy: kind | harsh | random (how the fake player answers)
 *
 *  This is the only thing that matters in week one: do the numbers produce
 *  situations worth reading? If this output is boring, no interface saves it.
 */
import { makeRng, dailySeed, range } from '../src/core/rng';
import { makeVillager, type Villager } from '../src/sim/villager';
import { Relations } from '../src/sim/relations';
import type { Axes } from '../src/sim/traits';
import { Director } from '../src/sim/director';
import { forecast } from '../src/sim/cards';
import traitData from '../src/content/traits.json';

const DAYS = Number(process.argv[2] ?? 6);
const SEED = Number(process.argv[3] ?? dailySeed());
const STRATEGY = (process.argv[4] ?? 'random') as 'kind' | 'harsh' | 'random';

const TABLE: Record<string, Axes> = Object.fromEntries(traitData.traits.map(t =>
  [t.id, { effort: t.effort, volatility: t.volatility, attention: t.attention, loyalty: t.loyalty }]));

const LOOK = { hair: 'bob', hairCol: '#333', skin: '#D9A878', shirt: '#4A5A66', dark: '#333B40' };
const NAMES = ['Marcus', 'Priya', 'Dev', 'Faye', 'Otto', 'Bea'];
const PAIRS: Array<[string, string]> = [
  ['tryhard', 'receipts'], ['mainchar', 'shortfuse'], ['avoidant', 'minimum'],
  ['golden', 'receipts'], ['prepper', 'nofilter'], ['scattered', 'mainchar']
];

const rng = makeRng(SEED);
const cast: Villager[] = NAMES.map((n, i) =>
  makeVillager(`v${i}`, n, PAIRS[i]!, TABLE, { ...LOOK }, 'camp'));
const rel = new Relations();
for (const a of cast) for (const b of cast) {
  if (a === b) continue;
  rel.set(a.id, b.id, { affinity: range(rng, -30, 35), respect: range(rng, -30, 45) });
}
const d = new Director(cast, rel, rng);
const name = (id: string) => cast.find(v => v.id === id)!.name;

console.log(`\n  THE KUMQUAT GENERATION — seed ${SEED}, ${STRATEGY} player, ${DAYS} days\n`);

for (let day = 0; day < DAYS; day++) {
  console.log(`\x1b[1m── DAY ${d.state.day} ─────────────────────────────────────\x1b[0m`);
  while (!d.dayComplete) {
    const card = d.nextCard();
    console.log(`\n  \x1b[2m${card.kicker}\x1b[0m`);
    console.log(`  \x1b[1m${card.title}\x1b[0m`);
    console.log(`  ${card.prompt}`);
    for (const o of card.options) {
      const f = forecast(o).map(([id, n]) =>
        `${name(id)} ${n > 0 ? '+' : ''}${n}`).join('  ');
      console.log(`    [${o.id}] ${o.label.padEnd(26)} \x1b[2m${f}\x1b[0m`);
    }
    const choice =
      STRATEGY === 'kind' ? card.options[0].id :
      STRATEGY === 'harsh' ? card.options[1].id :
      card.options[Math.floor(rng() * 2)]!.id;
    const ev = d.choose(card, choice);
    console.log(`  \x1b[33m→ ${ev.choice}\x1b[0m — ${ev.outcome}`);
  }
  const s = d.endDay();
  console.log(`\n  rations ${s.rations}` +
    (s.sick ? `   \x1b[31msick: ${s.sick}\x1b[0m` : '') +
    (s.hostilePairs.length
      ? `\n  hostile: ${s.hostilePairs.map(([a, b, n]) => `${a}/${b} ${n}`).join(', ')}`
      : '\n  no active feuds'));
  if (d.burnBook.length) {
    console.log('  burn book: ' + d.burnBook.slice(-4).map(m =>
      `${name(m.holder)}→${name(m.about)} ${m.kind} d${m.day} (${m.weight.toFixed(0)})`).join(', '));
  }
  console.log();
  if (s.gameOver) { console.log(`\x1b[31m  THE ISLAND COLLAPSED on day ${s.day}.\x1b[0m\n`); break; }
}
