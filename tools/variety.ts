/** How much does the story vary, on a fixed cast versus generated ones? */
import { makeRng } from '../src/core/rng.ts';
import { Director } from '../src/sim/director.ts';
import { defaultSlots, buildCast, initialRelations, randomCast, dailyCast } from '../src/sim/setup.ts';
import { standing } from '../src/sim/standing.ts';
import { skilled } from './player.ts';

for (const casting of ['daily', 'shuffled', 'random'] as const) {
  const feud = new Map<string, number>(), bond = new Map<string, number>();
  const topStand = new Map<string, number>(), lowStand = new Map<string, number>();
  const exileWho = new Map<string, number>();
  let runs = 0;
  for (let run = 0; run < 400; run++) {
    const rng = makeRng(9000 + run);
    const cast = casting === 'random'
      ? buildCast(randomCast(makeRng(400000 + run)), 'personal')
      : casting === 'shuffled'
        ? buildCast(dailyCast(500000 + run), 'personal')
        : buildCast(defaultSlots('daily'), 'daily');
    const rel = initialRelations(cast, rng);
    const d = new Director(cast, rel, rng, 9000 + run);
    for (let i = 0; i < 20; i++) {
      d.autoAssign('smart');
      while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, skilled(c, d.state.rations, d.state.day).id); }
      const s = d.endDay();
      if (s.gameOver || i === 19) {
        runs++;
        const f = d.feud;
        if (f) feud.set([f.a, f.b].sort().join('/'), (feud.get([f.a, f.b].sort().join('/')) ?? 0) + 1);
        let best = -200, bk = '';
        for (const a of cast) for (const b of cast) if (a.id < b.id) {
          const w = rel.worst(a.id, b.id);
          if (w > best) { best = w; bk = [a.name, b.name].sort().join('/'); }
        }
        if (best >= 40) bond.set(bk, (bond.get(bk) ?? 0) + 1);
        const rank = cast.map(v => ({ v, s: standing(cast, rel, v.id) })).sort((x, y) => y.s - x.s);
        // Slot index, because random casts have the same NAMES in each slot.
        const slot = (v) => `slot${cast.indexOf(v)}`;
        topStand.set(slot(rank[0]!.v), (topStand.get(slot(rank[0]!.v)) ?? 0) + 1);
        // Who the island would plausibly send to The Void: written off and
        // in a dead feud with somebody.
        for (const x of rank) {
          const worstEdge = Math.min(...cast.filter(o => o !== x.v).map(o => rel.worst(x.v.id, o.id)));
          if (x.s <= -48 && worstEdge <= -45) {
            exileWho.set(slot(x.v), (exileWho.get(slot(x.v)) ?? 0) + 1);
            break;
          }
        }
        lowStand.set(slot(rank[rank.length - 1]!.v), (lowStand.get(slot(rank[rank.length - 1]!.v)) ?? 0) + 1);
        break;
      }
    }
  }
  const top = (m: Map<string, number>) => {
    const t = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    const s = [...m].sort((a, b) => b[1] - a[1]);
    return `${(s[0]![1] / t * 100).toFixed(0)}% ${s[0]![0].padEnd(16)} (${m.size} distinct)`;
  };
  console.log(`\n  ${casting.toUpperCase()} CAST  (${runs} runs)`);
  console.log(`    the defining feud is       ${top(feud)}`);
  console.log(`    the island's best pair is  ${top(bond)}`);
  console.log(`    most-regarded villager     ${top(topStand)}`);
  console.log(`    least-regarded villager    ${top(lowStand)}`);
}
console.log();
