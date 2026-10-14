/** The onboarding screen, in a terminal. Shows what a cast will do to itself
 *  before a single day is simulated.
 *
 *  npx tsx tools/castcheck.ts "Dylan:mainchar+shortfuse,Sam:tryhard+receipts,..."
 *  npx tsx tools/castcheck.ts            # the canonical daily cast
 *  npx tsx tools/castcheck.ts --traits   # list available traits
 */
import { defaultSlots, parseCast, buildCast, chemistry, validateSetup, TRAITS, traitName, type Slot } from '../src/sim/setup.ts';

if (process.argv.includes('--traits')) {
  console.log('\n  TRAITS  (effort / volatility / attention / loyalty)\n');
  for (const t of TRAITS)
    console.log(`  ${t.id.padEnd(11)} ${t.name.padEnd(18)} ` +
      [t.effort, t.volatility, t.attention, t.loyalty]
        .map(n => (n > 0 ? '+' : '') + n.toFixed(2)).join('  '));
  console.log();
  process.exit(0);
}

const spec = process.argv[2];
let slots: Slot[];
let mode: 'daily' | 'personal' = 'daily';

if (spec) {
  mode = 'personal';
  slots = parseCast(spec, 'personal');
} else {
  slots = defaultSlots('daily');
}

const issues = validateSetup(slots, mode);
for (const i of issues)
  console.log(`  ${i.level === 'error' ? '\x1b[31m✗' : '\x1b[33m!'}\x1b[0m ` +
    `${i.slot !== null ? `slot ${i.slot + 1}: ` : ''}${i.message}`);
if (issues.some(i => i.level === 'error')) process.exit(1);

const cast = buildCast(slots, mode);
console.log(`\n  ${mode === 'daily' ? 'DAILY ISLAND (fixed cast)' : 'YOUR ISLAND'}\n`);
for (const v of cast)
  console.log(`  ${v.name.padEnd(12)} ${v.archetype.padEnd(16)} `
    + `${v.traits.map(traitName).join(' · ').padEnd(32)}`
    + `\x1b[2mw ${v.core.warmth >= 0 ? '+' : ''}${v.core.warmth.toFixed(2)}`
    + `  i ${v.core.intensity >= 0 ? '+' : ''}${v.core.intensity.toFixed(2)}`
    + `  T ${v.core.tension.toFixed(2)}\x1b[0m`);

const c = chemistry(cast);
console.log('\n  CHEMISTRY');
console.log(`  worst pairing   ${c.hottest ? `${c.hottest.a} / ${c.hottest.b}  ${(c.hottest.score * 100).toFixed(0)}% friction` : '—'}`);
console.log(`  likely romance  ${c.romance ? `${c.romance.a} / ${c.romance.b}  ${(c.romance.score * 100).toFixed(0)}%` : '—'}`);
console.log(`  mediator        ${c.mediator ?? '\x1b[31mnobody\x1b[0m'}`);
console.log(`  dullest pair    ${c.dullest ? `${c.dullest.a} / ${c.dullest.b}  ${(c.dullest.score * 100).toFixed(0)}% stagnation` : '\u2014'}`);
console.log(`  labour          ${c.labour > 0 ? '+' : ''}${c.labour.toFixed(2)}`);
console.log();
for (const v of c.verdicts) console.log(`  \x1b[2m${v}\x1b[0m`);
console.log();
