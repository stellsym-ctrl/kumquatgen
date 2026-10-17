/* ------------------------------------------------------------------ *
 * The chronicle: what the island looked like each evening.
 *
 * The recap's headline is camaraderie ACCUMULATED over the run, not a
 * snapshot of the last night. Summing per evening does the job a death
 * penalty would otherwise have to do: an island that falls apart on day
 * nine stops earning on day nine, so peace on a dead island cannot
 * outscore an island that lasted.
 *
 * Pure: it is handed adults and relations and keeps numbers. It never
 * reads the simulation's rng and never writes to it.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import { HOSTILE } from './relations.ts';

/** Two villagers are friends when BOTH like the other at least this much.
 *  A mutual floor, like HOSTILE: one-sided warmth is a crush, not a
 *  friendship, and the camp can tell the difference. */
export const FRIEND = 30;

export interface Evening {
  day: number;
  /** Mutual friendships among adults in camp: [a, b, floor]. */
  friendships: Array<[VillagerId, VillagerId, number]>;
  /** Mutual hostility among adults in camp. */
  feuds: number;
  /** Adults in camp with no friend at all tonight. */
  friendless: VillagerId[];
  /** Children in camp. A baby is something the whole camp shares. */
  children: number;
  adults: number;
}

export interface Birth { day: number; child: VillagerId; parents: [VillagerId, VillagerId] }

const pairKey = (a: VillagerId, b: VillagerId) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** One evening, read off the relations. Pure. */
export function observe(
  day: number, adults: readonly Villager[], children: number, rel: Relations
): Evening {
  const friendships: Evening['friendships'] = [];
  const befriended = new Set<VillagerId>();
  let feuds = 0;
  for (const a of adults) for (const b of adults) {
    if (a.id >= b.id) continue;
    const floor = rel.worst(a.id, b.id);
    if (floor >= FRIEND) { friendships.push([a.id, b.id, floor]); befriended.add(a.id); befriended.add(b.id); }
    if (floor <= HOSTILE) feuds++;
  }
  return {
    day, friendships, feuds, children, adults: adults.length,
    friendless: adults.filter(v => !befriended.has(v.id)).map(v => v.id)
  };
}

export class Chronicle {
  readonly evenings: Evening[] = [];
  readonly births: Birth[] = [];
  /** Start of each pair's current, unbroken friendship. */
  private since = new Map<string, number>();

  record(e: Evening): void {
    const tonight = new Set(e.friendships.map(([a, b]) => pairKey(a, b)));
    for (const k of [...this.since.keys()]) if (!tonight.has(k)) this.since.delete(k);
    for (const k of tonight) if (!this.since.has(k)) this.since.set(k, e.day);
    this.evenings.push(e);
  }

  born(b: Birth): void { this.births.push(b); }

  /** The day this pair's current friendship began, or null if they are
   *  not friends tonight. */
  friendsSince(a: VillagerId, b: VillagerId): number | null {
    return this.since.get(pairKey(a, b)) ?? null;
  }

  get last(): Evening | undefined { return this.evenings[this.evenings.length - 1]; }
}
