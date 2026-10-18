import type { VillagerId } from './villager.ts';

/** The ledger stores EVENTS, not numbers. Scores are derived from these.
 *  This is what lets flavour text say "the kumquats on day 4" instead of
 *  "is annoyed with you", which is the whole product.
 *
 *  Weight is SIGNED. Negative is a grievance, positive is a debt of
 *  gratitude. Before both signs existed the island could only get worse:
 *  a live memory blocks drift, so feuds stayed sharp while friendships
 *  eroded, and no pair ever reached soulmate in 300 runs. */
export interface Memory {
  day: number;
  holder: VillagerId;   // who remembers
  about: VillagerId;    // who they remember it about
  kind: string;         // 'kumquats' | 'shift' | 'covered' | 'teamwork' | ...
  /** Negative = grievance, positive = gratitude. */
  weight: number;
  decay: number;        // per-day falloff, from the holder's axes
  /** The day it was FIRST earned. `day` moves to the latest repeat (that is
   *  what keeps a live grievance ripe), so it cannot say how long somebody
   *  has been holding it; this can. Display only (D59). */
  since?: number;
}

/** Sized from the cast, not from a constant.
 *
 *  Six villagers have thirty directed edges between them and the ledger used
 *  to hold exactly thirty entries, so it was full from day three of every
 *  run and stayed pinned there: two thirds of a twenty-day island played at
 *  capacity, where every new memory evicts an existing one. A flat 60 fixed
 *  that for six villagers and would have brought the identical bug back at
 *  eight, where there are 56 edges. */
export const ledgerSize = (population: number): number =>
  Math.max(30, population * (population - 1) * 2);

/** @deprecated the six-villager value; call `ledgerSize(cast.length)`. */
export const MAX_MEMORIES = ledgerSize(6);

export function remember(list: Memory[], m: Memory, cap = MAX_MEMORIES): void {
  if (m.since === undefined) m.since = m.day;
  list.push(m);
  if (list.length <= cap) return;
  // Forget the most trivial thing, never the oldest. Evicting by age meant
  // the island's defining grudge could be pushed off the end by a routine
  // teamwork credit — and a memory is what keeps a feud from drifting back
  // to neutral, so losing it quietly erased the story.
  let weakest = 0;
  for (let i = 1; i < list.length; i++)
    if (Math.abs(list[i]!.weight) < Math.abs(list[weakest]!.weight)) weakest = i;
  list.splice(weakest, 1);
}

/** Bump an existing memory of the same kind between the same pair rather
 *  than stacking duplicates — otherwise a pair who work together daily
 *  flood the ledger and push every grievance off the end. */
export function refresh(list: Memory[], m: Memory, cap: number): void {
  const found = list.find(x => x.holder === m.holder && x.about === m.about && x.kind === m.kind);
  if (!found) { remember(list, m); return; }
  found.day = m.day;
  found.weight = Math.sign(m.weight) * Math.min(cap, Math.abs(found.weight) + Math.abs(m.weight));
}

export function ageMemories(list: Memory[]): Memory[] {
  return list
    .map(m => ({ ...m, weight: m.weight * (1 - m.decay * 0.08) }))
    .filter(m => Math.abs(m.weight) > 1);
}

export const grievances = (list: readonly Memory[]): Memory[] => list.filter(m => m.weight < 0);
export const credits = (list: readonly Memory[]): Memory[] => list.filter(m => m.weight > 0);

export const latest = (list: Memory[], holder: VillagerId): Memory | undefined =>
  [...list].reverse().find(m => m.holder === holder);
