/* ------------------------------------------------------------------ *
 * The bond ledger.
 *
 * Affinity is a number that moves every night. A bond is a FACT: these
 * two became a couple on day 5, and either they still are or there is a
 * day on which they stopped. Procreation, the evening report and the
 * share card all need the fact, not the number — "together since day 5"
 * is a story, "87" is a stat.
 *
 * Hysteresis is deliberate. A couple forms at SOULMATE and survives down
 * to BONDED, so a bad day does not un-pair them and the player is not
 * watching a light flicker. What ends a bond is a real fall, which after
 * the escalation ceiling is something a grievance between two close
 * people can actually cause.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import { BONDED, SOULMATE } from './relations.ts';

/** Consecutive days a bond must survive before it counts for anything.
 *
 *  Two, not three, and that is a measurement rather than a preference.
 *  Held for three days at SOULMATE fires in 15% of well-played runs —
 *  close enough to the dead triggers this project has already found three
 *  times. Two days fires in 24%, which is often enough to be a real part
 *  of the game and rare enough to still be an event. Lowering SOULMATE
 *  itself would have got there too, and was rejected: 90 should keep
 *  meaning the ceiling. */
export const BOND_DAYS = 2;

export interface Bond {
  a: VillagerId;
  b: VillagerId;
  /** Day the pair first crossed SOULMATE. */
  since: number;
}

export interface Broken extends Bond {
  /** Day it ended. */
  until: number;
}

const key = (a: VillagerId, b: VillagerId) => [a, b].sort().join('|');

export class Bonds {
  private live = new Map<string, Bond>();
  /** Bonds that ended on the most recent tick. The report reads this. */
  broke: Broken[] = [];
  /** Every bond that has ever ended, for the run summary. */
  readonly history: Broken[] = [];

  tick(day: number, cast: readonly Villager[], rel: Relations): void {
    this.broke = [];
    for (const a of cast) for (const b of cast) {
      if (a.id >= b.id) continue;
      const k = key(a.id, b.id);
      const x = rel.get(a.id, b.id).affinity;
      const y = rel.get(b.id, a.id).affinity;
      const existing = this.live.get(k);

      // Both sides have to be in it, but they do not have to be in it
      // equally. Warmth became directional when a villager's day of
      // attachment started going mostly to one person, and the two sides of
      // the island's best pair now sit about 20 points apart for most of a
      // run — so requiring the SLOWER side to reach SOULMATE was really
      // requiring both sides to, and the first couple did not become
      // official until day 10 of 12 no matter what else was tuned.
      //
      // A floor on the quieter side rules out one-sided infatuation
      // (95 and 30 is not a couple); the average carries the rest.
      const together = Math.min(x, y) >= BONDED && (x + y) / 2 >= SOULMATE;

      if (!existing) {
        if (together) this.live.set(k, { a: a.id, b: b.id, since: day });
      } else if (Math.min(x, y) < BONDED) {
        this.live.delete(k);
        const ended: Broken = { ...existing, until: day };
        this.broke.push(ended);
        this.history.push(ended);
      }
    }
  }

  all(): Bond[] { return [...this.live.values()]; }

  /** Bonds that have survived long enough to count. */
  qualifying(day: number): Bond[] {
    return this.all().filter(b => day - b.since >= BOND_DAYS);
  }

  has(a: VillagerId, b: VillagerId): boolean { return this.live.has(key(a, b)); }

  toJSON() { return { live: this.all(), history: this.history }; }
}
