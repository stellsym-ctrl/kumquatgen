import type { Axes, TraitId } from './traits.ts';
import { mean } from './traits.ts';

export type VillagerId = string;

/** A villager is a handful of numbers. That is the point: adopted villagers
 *  arrive from other players' islands as this payload and nothing else. */
export interface Villager {
  id: VillagerId;
  name: string;
  traits: [TraitId, TraitId];
  axes: Axes;
  look: { hair: string; hairCol: string; skin: string; shirt: string; dark: string };
  home: string;          // location id
  stress: number;
  lineage: { islands: number; exiles: number; deathsCaused: number };
}

export function makeVillager(
  id: VillagerId, name: string, traits: [TraitId, TraitId],
  table: Record<TraitId, Axes>, look: Villager['look'], home: string
): Villager {
  const a = table[traits[0]], b = table[traits[1]];
  if (!a || !b) throw new Error(`unknown trait in ${traits.join(',')}`);
  return {
    id, name, traits, axes: mean(a, b), look, home,
    stress: 0, lineage: { islands: 1, exiles: 0, deathsCaused: 0 }
  };
}
