/* ------------------------------------------------------------------ *
 * Day 20: the rescue (D70).
 *
 * The island is twenty days because that is when the boat comes. What
 * the boat finds depends on the people it finds: an island that does not
 * want to leave, one that leaves together, one that needs two boats, one
 * that leaves somebody on the beach, or one that can only just agree on
 * lighting the signal fire. An island that falls apart early is shown
 * what day 20 would have looked like, from the state it ended in — so a
 * run lost on day 3 still ends on the picture of the boat it missed.
 *
 * Presentation only: no score changes, and its own random stream.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { DaySummary } from './director.ts';
import { streamFor } from '../core/rng.ts';

export type RescueKind = 'stay' | 'together' | 'twoboats' | 'leftbehind' | 'signal';

export interface Rescue {
  kind: RescueKind;
  /** True when the island never reached day 20: this is what would have happened. */
  hypothetical: boolean;
  title: string;
  lines: string[];
  leaving: VillagerId[];
  staying: VillagerId[];
}

export interface RescueInput {
  seed: number;
  last: DaySummary;
  everyone: readonly Villager[];
  exiled: readonly VillagerId[];
  killed: VillagerId | null;
  diedOfIllness: VillagerId | null;
  away: readonly VillagerId[];
  standingOf(id: VillagerId): number;
  between(a: VillagerId, b: VillagerId): number;
}

const FRIEND = 30, HOSTILE = -45, DISGRACED = -48;
const listing = (xs: string[]) => xs.length <= 1 ? (xs[0] ?? 'nobody') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/** Friendship groups: connected by +30 both ways. */
function groups(people: Villager[], between: RescueInput['between']): Villager[][] {
  const seen = new Set<VillagerId>(), out: Villager[][] = [];
  for (const p of people) {
    if (seen.has(p.id)) continue;
    const g: Villager[] = [], stack = [p]; seen.add(p.id);
    while (stack.length) {
      const v = stack.pop()!; g.push(v);
      for (const o of people) if (!seen.has(o.id) && between(v.id, o.id) >= FRIEND) { seen.add(o.id); stack.push(o); }
    }
    out.push(g);
  }
  return out.sort((a, b) => b.length - a.length || (a[0]!.id < b[0]!.id ? -1 : 1));
}

export function rescue(r: RescueInput): Rescue {
  const gone = new Set([...r.exiled, ...(r.killed ? [r.killed] : []), ...(r.diedOfIllness ? [r.diedOfIllness] : [])]);
  // Who is on the island to be rescued: everyone left, the ridge included —
  // the boat does not care where you were sulking.
  const here = r.everyone.filter(v => !gone.has(v.id));
  const adults = here.filter(v => v.maturesOn === null);
  const ids = here.map(v => v.id), hypothetical = r.last.gameOver !== null;
  const pairs: [Villager, Villager, number][] = [];
  for (let i = 0; i < adults.length; i++) for (let j = i + 1; j < adults.length; j++)
    pairs.push([adults[i]!, adults[j]!, r.between(adults[i]!.id, adults[j]!.id)]);
  const friends = pairs.filter(p => p[2] >= FRIEND), feuds = pairs.filter(p => p[2] <= HOSTILE);
  const pick = streamFor(r.seed, 'rescue', r.last.day);
  const one = <T>(xs: readonly T[]): T => xs[Math.floor(pick() * xs.length)]!;
  const closest = [...friends].sort((a, b) => b[2] - a[2])[0];
  const worst = [...feuds].sort((a, b) => a[2] - b[2])[0];
  const lead = hypothetical ? [`The island did not last to day 20. If it had, this is what the boat would have found.`] : [];

  // The outcast: disgraced, or the one the island likes least by a distance.
  const warmth = adults.map(v => ({ v, w: adults.filter(o => o !== v).reduce((n, o) => n + r.between(o.id, v.id), 0) / Math.max(1, adults.length - 1) }))
    .sort((a, b) => a.w - b.w);
  const outcast = warmth[0] && (r.standingOf(warmth[0].v.id) <= DISGRACED || warmth[0].w <= -40) ? warmth[0].v : null;

  if (friends.length >= 6 && feuds.length <= 1) {
    const a = closest![0], b = closest![1];
    return { kind: 'stay', hypothetical, leaving: [], staying: ids,
      title: 'The boat came. Nobody got on.',
      lines: [...lead,
        `On the twentieth morning a boat came round the point. ${a.name} waved it away before anybody else could.`,
        one([`The captain waited an hour. ${b.name} made the captain tea.`, `The captain asked twice. ${b.name} offered the captain a shelter.`]),
        'As far as anyone knows, they are still there.'] };
  }

  const split = groups(adults, r.between);
  if (feuds.length >= 3 && split.length >= 2 && split[1]!.length >= 2
    && feuds.some(([x, y]) => split[0]!.includes(x) !== split[0]!.includes(y))) {
    const g1 = split[0]!.map(v => v.name), g2 = split.slice(1).flat().map(v => v.name);
    return { kind: 'twoboats', hypothetical, leaving: ids, staying: [],
      title: 'They asked for two boats.',
      lines: [...lead,
        `When the boat came, ${listing(g1)} would not get on it with ${listing(g2)}.`,
        'The captain sighed and radioed for a second boat.',
        'The two boats left an hour apart and arrived at the same dock, which nobody had thought through.'] };
  }

  if (outcast && adults.length >= 4) {
    const fond = adults.filter(o => o !== outcast).sort((x, y) => r.between(y.id, outcast.id) - r.between(x.id, outcast.id))[0];
    const waved = fond && r.between(fond.id, outcast.id) > 0
      ? `${outcast.name} waved from the beach. ${fond.name} waved back, which was more than anyone expected.`
      : `${outcast.name} waved from the beach. Nobody waved back.`;
    return { kind: 'leftbehind', hypothetical, leaving: ids.filter(id => id !== outcast.id), staying: [outcast.id],
      title: `Nobody saved a seat for ${outcast.name}.`,
      lines: [...lead, 'There was room on the boat for everyone.', 'Everyone got on, one at a time, and somehow every seat filled.', waved] };
  }

  if (friends.length >= 4 && feuds.length <= 3) {
    const pairLine = closest ? `${closest[0].name} and ${closest[1].name} sat together at the front.` : 'Everybody sat where they could.';
    const feudLine = worst ? `${worst[0].name} and ${worst[1].name} sat at opposite ends, which on a boat that size was about four feet.` : 'Nobody argued about the seats, which was a first.';
    return { kind: 'together', hypothetical, leaving: ids, staying: [],
      title: 'Everybody went home together.',
      lines: [...lead, 'The boat came on the twentieth morning, and there was room for everyone.', pairLine, feudLine,
        'Nobody looked back at the island. Then everybody did.'] };
  }

  const [w1, w2] = worst ? [worst[0], worst[1]] : [adults[0], adults[1]];
  const lighter = adults.find(v => v !== w1 && v !== w2) ?? adults[0];
  return { kind: 'signal', hypothetical, leaving: ids, staying: [],
    title: 'The signal fire.',
    lines: [...lead,
      'The boat would only stop for smoke, and the island had to light one fire together.',
      `${w1?.name ?? 'Somebody'} and ${w2?.name ?? 'somebody'} argued about the wood until noon. ${lighter?.name ?? 'Somebody'} lit it anyway.`,
      'The smoke was just enough. Everybody got on, in silence.'] };
}

export function rescueFrom(d: {
  seed: number; everyone: readonly Villager[]; exiled: readonly VillagerId[]; killed: VillagerId | null;
  diedOfIllness: VillagerId | null; away: readonly VillagerId[];
  standingOf(id: VillagerId): number; between(a: VillagerId, b: VillagerId): number;
}, last: DaySummary): Rescue {
  return rescue({ seed: d.seed, last, everyone: d.everyone, exiled: d.exiled, killed: d.killed, diedOfIllness: d.diedOfIllness,
    away: d.away, standingOf: id => d.standingOf(id), between: (a, b) => d.between(a, b) });
}
