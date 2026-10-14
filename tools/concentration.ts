/** Casting + feud instrument. Measures whether villagers have identities and
 *  whether feuds deepen or merely scatter.
 *  npx: npm run concentration -- [runs] [days] */
import { makeRng, range } from '../src/core/rng.ts';
import { Relations, HOSTILE } from '../src/sim/relations.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast } from '../src/sim/setup.ts';

const RUNS = Number(process.argv[2] ?? 300);
const DAYS = Number(process.argv[3] ?? 12);

const roleHits = new Map<string, Map<string, number>>();
const kindCount = new Map<string, number>();
const firstFeud: number[] = [];
const pairShare: number[] = [];   // within one run: top pair's share of pairings
const depthGap: number[] = [];    // worst affinity minus third-worst
const slope: number[] = [];
const dominant: number[] = [];

for (let run = 0; run < RUNS; run++) {
  const rng = makeRng(9000 + run);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = new Relations();
  for (const a of cast) for (const b of cast) {
    if (a === b) continue;
    rel.set(a.id, b.id, { affinity: range(rng, -30, 35), respect: range(rng, -30, 45) });
  }
  const d = new Director(cast, rel, rng, 9000 + run);
  let crossed20 = 0, crossed45 = 0;
  const pairs = new Map<string, number>();

  for (let day = 0; day < DAYS; day++) {
    while (!d.dayComplete) {
      const c = d.nextCard();
      kindCount.set(c.kind, (kindCount.get(c.kind) ?? 0) + 1);
      for (const [role, id] of Object.entries(c.roles)) {
        if (role === 'other') continue;
        const m = roleHits.get(role) ?? new Map<string, number>();
        m.set(id, (m.get(id) ?? 0) + 1);
        roleHits.set(role, m);
      }
      const ids = [...new Set(Object.entries(c.roles)
        .filter(([r]) => r !== 'other').map(([, id]) => id))].sort();
      if (ids.length === 2) pairs.set(ids.join('|'), (pairs.get(ids.join('|')) ?? 0) + 1);
      d.choose(c, c.options[Math.floor(rng() * 2)]!.id);
    }
    const s = d.endDay();
    let worst = 0;
    for (const a of cast) for (const b of cast)
      if (a.id < b.id) worst = Math.min(worst, rel.worst(a.id, b.id));
    if (!crossed20 && worst <= -20) crossed20 = s.day;
    if (!crossed45 && worst <= HOSTILE) crossed45 = s.day;
    if (s.gameOver || day === DAYS - 1) {
      dominant.push(s.hostilePairs.length);
      const totalPairings = [...pairs.values()].reduce((a, b) => a + b, 0);
      if (totalPairings >= 4) pairShare.push(Math.max(...pairs.values()) / totalPairings);
      const sorted: number[] = [];
      for (const a of cast) for (const b of cast)
        if (a.id < b.id) sorted.push(rel.worst(a.id, b.id));
      sorted.sort((x, y) => x - y);
      depthGap.push((sorted[2] ?? 0) - (sorted[0] ?? 0));
      break;
    }
  }
  if (crossed45) { firstFeud.push(crossed45); if (crossed20) slope.push(crossed45 - crossed20); }
}

const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
console.log(`\n  ${RUNS} runs x ${DAYS} days\n`);
console.log('  ROLE CONCENTRATION  (top villager’s share; 6 villagers uniform = 17%)');
for (const [role, m] of roleHits) {
  const total = [...m.values()].reduce((a, b) => a + b, 0);
  const top = Math.max(...m.values());
  const spread = [...m.values()].sort((a, b) => b - a).map(n => Math.round(n / total * 100));
  console.log(`    ${role.padEnd(10)} top ${String(Math.round(top / total * 100)).padStart(3)}%   spread ${spread.join('/')}`);
}
console.log(`\n  PAIR CONCENTRATION  (within a single run)`);
console.log(`    top pair's share of pairings  ${(mean(pairShare) * 100).toFixed(0)}%   (15 pairs uniform = 7%)`);
console.log(`    depth gap, worst vs 3rd-worst ${mean(depthGap).toFixed(0)}   (higher = one dominant feud)`);
console.log(`\n  FEUDS`);
console.log(`    runs reaching hostile   ${(firstFeud.length / RUNS * 100).toFixed(0)}%`);
console.log(`    mean day of first feud  ${mean(firstFeud).toFixed(1)}`);
console.log(`    days from -20 to -45    ${mean(slope).toFixed(1)}   (lower = sharper cliff)`);
console.log(`    hostile pairs at end    ${mean(dominant).toFixed(1)}   (want 1-2, not 5)`);
const totalCards = [...kindCount.values()].reduce((a, b) => a + b, 0);
console.log(`\n  CARD MIX  ${[...kindCount].map(([k, n]) => `${k} ${(n / totalCards * 100).toFixed(0)}%`).join('  ')}\n`);
