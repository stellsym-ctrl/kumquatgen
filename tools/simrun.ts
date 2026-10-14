/** Headless drama-engine harness. No canvas, no UI, no art.
 *  Run: npx tsx tools/simrun.ts [days] [seed] [strategy]
 *  strategy: kind | harsh | random (how the fake player answers)
 *
 *  This is the only thing that matters in week one: do the numbers produce
 *  situations worth reading? If this output is boring, no interface saves it.
 */
import { makeRng, dailySeed, range } from '../src/core/rng.ts';

import { initialRelations } from '../src/sim/setup.ts';

import { Director } from '../src/sim/director.ts';
import { forecast } from '../src/sim/cards.ts';
import { parseCast, buildCast, validateSetup, chemistry, traitName } from '../src/sim/setup.ts';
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
  const s = d.endDay();
  console.log('\n  \x1b[1mEVENING REPORT\x1b[0m');
  for (const m of reporter.build({ summary: s, cast, memories: d.burnBook, seed: SEED })) {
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
      ? `\n  hostile: ${s.hostilePairs.map(([a, b, n]) => `${a}/${b} ${n}`).join(', ')}`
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
