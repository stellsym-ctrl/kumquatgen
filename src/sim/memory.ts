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
}

export const MAX_MEMORIES = 30;

export function remember(list: Memory[], m: Memory): void {
  list.push(m);
  if (list.length > MAX_MEMORIES) list.shift();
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
