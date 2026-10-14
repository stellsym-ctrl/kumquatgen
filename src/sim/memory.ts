import type { VillagerId } from './villager.ts';

/** The Burn Book stores EVENTS, not numbers. Scores are derived from these.
 *  This is what lets flavour text say "the kumquats on day 4" instead of
 *  "is annoyed with you", which is the whole product. */
export interface Memory {
  day: number;
  holder: VillagerId;   // who remembers
  about: VillagerId;    // who they remember it about
  kind: string;         // 'kumquats' | 'shift' | 'cabana' | ...
  weight: number;       // magnitude at the time
  decay: number;        // per-day falloff, from the holder's axes
}

export const MAX_MEMORIES = 20;

export function remember(list: Memory[], m: Memory): void {
  list.push(m);
  if (list.length > MAX_MEMORIES) list.shift();
}

export function ageMemories(list: Memory[]): Memory[] {
  return list
    .map(m => ({ ...m, weight: m.weight * (1 - m.decay * 0.08) }))
    .filter(m => Math.abs(m.weight) > 1);
}

export const latest = (list: Memory[], holder: VillagerId): Memory | undefined =>
  [...list].reverse().find(m => m.holder === holder);
