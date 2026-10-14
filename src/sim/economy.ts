/* ------------------------------------------------------------------ *
 * Production.
 *
 * Food is the only thing in the game that is not a feeling, and it has
 * to be downstream of the feelings — otherwise the relationship engine
 * is decoration.
 *
 * The link runs through the morning assignment: a villager's yield
 * falls when they are stressed, and a sector holding two people who
 * cannot stand each other produces almost nothing. Before assignment
 * existed this penalty never once fired, because everybody stood where
 * they were born.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import type { World } from './world.ts';
import { HOSTILE, BONDED } from './relations.ts';
import { SECTORS, sectorById, crowding, buildBonus, type Assignment } from './sectors.ts';

/** Rations one villager eats per day. Six villagers = 18/day. */
export const CONSUMPTION = 3;
/** Rations a neutral villager at zero stress harvests on neutral ground. */
export const BASE_YIELD = 3.8;

export const HOSTILE_MULTIPLIER = 0.35;
export const BONDED_MULTIPLIER = 1.2;

export interface Yield {
  villager: VillagerId;
  name: string;
  amount: number;
  reason: 'worked' | 'off work' | 'sick' | 'feud' | 'understaffed';
}

export interface Production {
  yields: Yield[];
  produced: number;
  consumed: number;
  net: number;
  /** [sector, villager, villager] for each sector losing output to a feud. */
  halted: Array<[string, string, string]>;
}

export interface ProduceOpts {
  offWork: Set<VillagerId>;
  sick: VillagerId | null;
  assignment: Assignment;
  world?: World;
}

export function produce(cast: Villager[], rel: Relations, opts: ProduceOpts): Production {
  const yields: Yield[] = [];
  const halted: Array<[string, string, string]> = [];
  const available = (v: Villager) => v.id !== opts.sick && !opts.offWork.has(v.id);

  for (const v of cast) {
    if (v.id === opts.sick) { yields.push({ villager: v.id, name: v.name, amount: 0, reason: 'sick' }); continue; }
    if (opts.offWork.has(v.id)) { yields.push({ villager: v.id, name: v.name, amount: 0, reason: 'off work' }); continue; }
  }

  for (const sector of SECTORS) {
    const here = cast.filter(v => opts.assignment[v.id] === sector.id && available(v));
    if (!here.length) continue;

    // A sector below its minimum crew produces nothing, however good they are.
    if (here.length < sector.needs) {
      for (const v of here)
        yields.push({ villager: v.id, name: v.name, amount: 0, reason: 'understaffed' });
      continue;
    }

    const level = opts.world?.structures.filter(s => s.owner === sector.id).length ?? 0;
    const place = sector.yield * crowding(sector, here.length) * buildBonus(level);

    for (const v of here) {
      const effortFactor = 1 + 0.6 * v.axes.effort;
      const stressFactor = 1 - v.stress / 250;

      let harmony = 1;
      let feud: string | null = null;
      for (const other of here) {
        if (other === v) continue;
        const worst = rel.worst(v.id, other.id);
        if (worst <= HOSTILE) { harmony = HOSTILE_MULTIPLIER; feud = other.name; break; }
        if (worst >= BONDED) harmony = Math.max(harmony, BONDED_MULTIPLIER);
      }
      if (feud && !halted.some(h => h[0] === sector.id))
        halted.push([sector.id, v.name, feud]);

      yields.push({
        villager: v.id, name: v.name,
        amount: Math.max(0, BASE_YIELD * effortFactor * stressFactor * harmony * place),
        reason: feud ? 'feud' : 'worked'
      });
    }
  }

  const produced = yields.reduce((n, y) => n + y.amount, 0);
  const consumed = cast.length * CONSUMPTION;
  return { yields, produced, consumed, net: produced - consumed, halted };
}

export { sectorById };
