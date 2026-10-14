/** Headless drama-engine harness. No canvas, no UI, no art.
 *  Run: npx tsx tools/simrun.ts [days] [seed] [strategy]
 *  strategy: kind | harsh | random (how the fake player answers)
 *
 *  This is the only thing that matters in week one: do the numbers produce
 *  situations worth reading? If this output is boring, no interface saves it.
 */
import { makeRng, dailySeed } from '../src/core/rng.ts';


import { Director } from '../src/sim/director.ts';
import { forecast } from '../src/sim/cards.ts';
import { parseCast, buildCast, validateSetup, chemistry, traitName, initialRelations } from '../src/sim/setup.ts';
import { SECTORS, assignmentWarnings } from '../src/sim/sectors.ts';
import { Reporter } from '../src/sim/report.ts';

const DAYS = Number(process.argv[2] ?? 6);
const SEED = Number(process.argv[3] ?? dailySeed());
const STRATEGY = (process.argv[4] ?? 'random') as 'kind' | 'harsh' | 'random';
// Pass your own: npx tsx tools/simrun.ts 6 7 kind Dylan,Sam,Ash,Nic,Jo,Robin
// "Dylan,Sam,..." or "Dylan:mainchar+shortfuse,Sam:tryhard+receipts,..."
const SPEC = process.argv[5] ?? '';
const MODE = SPEC.trim() ? 'personal' : 'daily';

const slots = parseCast(SPEC, MODE);
const issues = validateSetup(slots, MODE);
for (const i of issues) console.error(`  ${i.level}: ${i.message}`);
if (issues.some(i => i.level === 'error')) process.exit(1);

const rng = makeRng(SEED);
const cast = buildCast(slots, MODE);
const rel = initialRelations(cast, rng);
const d = new Director(cast, rel, rng, SEED);
const reporter = new Reporter(SEED);
const name = (id: string) => cast.find(v => v.id === id)!.name;

console.log(`\n  THE KUMQUAT GENERATION — seed ${SEED}, ${STRATEGY} player, ${DAYS} days`);
for (const v of cast) console.log(
  `  ${v.name.padEnd(12)} \x1b[2m${v.archetype.padEnd(16)}\x1b[0m `
  + `${v.traits.map(traitName).join(' \u00b7 ')}`);
for (const v of chemistry(cast).verdicts) console.log(`  \x1b[2m${v}\x1b[0m`);
console.log();

for (let day = 0; day < DAYS; day++) {
  console.log(`\x1b[1m── DAY ${d.state.day} ─────────────────────────────────────\x1b[0m`);
  d.autoAssign('smart');
  const roster = SECTORS.map(sec => {
    const here = cast.filter(v => d.assignment[v.id] === sec.id).map(v => v.name);
    return here.length ? `${sec.name.replace('The ', '')}: ${here.join(', ')}` : null;
  }).filter(Boolean).join('   ');
  console.log(`  \x1b[2m${roster}\x1b[0m`);
  for (const w of assignmentWarnings(cast, rel, d.assignment))
    console.log(`  ${w.kind === 'feud' || w.kind === 'understaffed' ? '\x1b[31m!' : '\x1b[2m·'} ${w.message}\x1b[0m`);
  while (!d.dayComplete) {
    const card = d.nextCard();
    console.log(`\n  \x1b[2m${card.kicker}\x1b[0m`);
    console.log(`  \x1b[1m${card.title}\x1b[0m`);
    console.log(`  ${card.prompt}`);
    for (const o of card.options) {
      const fc = forecast(o);
      const f = fc.entries.map(e =>
        `${name(e.id)} ${e.delta > 0 ? '+' : ''}${e.delta}${e.count > 1 ? ` \u00d7${e.count}` : ''}`)
        .join('  ') + (fc.more ? `  +${fc.more} more` : '');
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
  console.log('\n  \x1b[1mEVENING REPORT\x1b[0m');
  for (const m of reporter.build({ summary: s, cast, memories: d.burnBook, seed: SEED, away: d.away, carried: d.carried })) {
    if (m.kind === 'system') console.log(`      \x1b[2m— ${m.text} —\x1b[0m`);
    else if (m.kind === 'receipt') console.log(`      \x1b[36m${m.text}\x1b[0m`);
    else console.log(`      \x1b[1m${m.from}\x1b[0m  ${m.text}`);
  }
  const p = s.production;
  console.log(`\n  harvest ${p.produced.toFixed(0)} − eaten ${p.consumed} = ` +
    `${p.net >= 0 ? '\x1b[32m+' : '\x1b[31m'}${p.net.toFixed(0)}\x1b[0m` +
    (p.halted.length ? `   \x1b[31m${p.halted.map(h => `${h[0]}: ${h[1]}/${h[2]} halted`).join(', ')}\x1b[0m` : '') +
    (p.yields.some(y => y.reason === 'off work') ? `   off work: ${p.yields.filter(y => y.reason === 'off work').map(y => y.name).join(', ')}` : ''));
  console.log(`  rations ${s.rations}` +
    (s.sick ? `   \x1b[31msick: ${s.sick}\x1b[0m` : '') +
    (s.hostilePairs.length
      ? `\n  hostile: ${s.hostilePairs.map(h => `${h.a}/${h.b} ${h.affinity} (grievance ${h.grievance.toFixed(0)})`).join(', ')}`
      : '\n  no active feuds'));
  if (d.burnBook.length) {
    console.log('  burn book: ' + d.burnBook.slice(-4).map(m =>
      `${name(m.holder)}→${name(m.about)} ${m.kind} d${m.day} (${m.weight.toFixed(0)})`).join(', '));
  }
  console.log();
  if (s.gameOver) {
    console.log(s.gameOver === 'starvation'
      ? `\x1b[31m  THE ISLAND STARVED on day ${s.day}.\x1b[0m\n`
      : `\x1b[31m  ${s.sick ?? 'Someone'} DIED on day ${s.day}. Nobody went for the medicine.\x1b[0m\n`);
    break;
  }
}
