/* ------------------------------------------------------------------ *
 * Production.
 *
 * Food is the only thing in the game that is not a feeling, and it has
 * to be downstream of the feelings — otherwise the relationship engine
 * is decoration. A villager's yield falls when they are stressed, and
 * a sector where two people refuse to speak produces almost nothing.
 *
 * That is the whole loop: manage the people, or starve.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import { HOSTILE, BONDED } from './relations.ts';

/** Rations one villager eats per day. Six villagers = 18/day. */
export const CONSUMPTION = 3;
/** Rations a neutral villager at zero stress harvests in a day. */
export const BASE_YIELD = 3.8;

/** A sector where a hostile pair is assigned together. The content already
 *  says it out loud: "nothing was harvested there". */
export const HOSTILE_MULTIPLIER = 0.35;
export const BONDED_MULTIPLIER = 1.2;

export interface Yield {
  villager: VillagerId;
  name: string;
  amount: number;
  reason: 'worked' | 'off work' | 'sick' | 'feud';
}

export interface Production {
  yields: Yield[];
  produced: number;
  consumed: number;
  net: number;
  /** Sectors losing output to a feud, for the report and the UI. */
  halted: Array<[string, string, string]>;
}

export function produce(
  cast: Villager[], rel: Relations, opts: { offWork: Set<VillagerId>; sick: VillagerId | null }
): Production {
  const yields: Yield[] = [];
  const halted: Array<[string, string, string]> = [];

  for (const v of cast) {
    if (v.id === opts.sick) { yields.push({ villager: v.id, name: v.name, amount: 0, reason: 'sick' }); continue; }
    if (opts.offWork.has(v.id)) { yields.push({ villager: v.id, name: v.name, amount: 0, reason: 'off work' }); continue; }

    // Effort is the axis; stress is what the player did to them.
    const effortFactor = 1 + 0.6 * v.axes.effort;
    const stressFactor = 1 - v.stress / 250;

    // Whoever else is working this sector today.
    let harmony = 1;
    let feud: string | null = null;
    for (const other of cast) {
      if (other === v || other.home !== v.home) continue;
      if (other.id === opts.sick || opts.offWork.has(other.id)) continue;
      const worst = rel.worst(v.id, other.id);
      if (worst <= HOSTILE) { harmony = HOSTILE_MULTIPLIER; feud = other.name; break; }
      if (worst >= BONDED) harmony = Math.max(harmony, BONDED_MULTIPLIER);
    }
    if (feud && !halted.some(h => h[0] === v.home)) halted.push([v.home, v.name, feud]);

    const amount = Math.max(0, BASE_YIELD * effortFactor * stressFactor * harmony);
    yields.push({ villager: v.id, name: v.name, amount, reason: feud ? 'feud' : 'worked' });
  }

  const produced = yields.reduce((n, y) => n + y.amount, 0);
  const consumed = cast.length * CONSUMPTION;
  return { yields, produced, consumed, net: produced - consumed, halted };
}
