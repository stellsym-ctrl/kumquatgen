import type { Axes, Core, Trait, TraitId, Quadrant } from './traits.ts';
import { core, axesOf, archetype, isDiagonal } from './traits.ts';

export type VillagerId = string;

/** A villager is a handful of numbers. That is the point: adopted villagers
 *  arrive from other players' islands as this payload and nothing else. */
export interface Villager {
  id: VillagerId;
  name: string;
  traits: [TraitId, TraitId];
  quadrants: [Quadrant, Quadrant];
  /** Where they sit on the circumplex, and how much they contradict themselves. */
  core: Core;
  /** Derived behaviour axes, under the names the simulation already reads. */
  axes: Axes;
  /** "The Firework", "The Two-Face" — what the pair of quadrants adds up to. */
  archetype: string;
  /** Diagonal pairings are the contradictory ones. */
  conflicted: boolean;
  look: { hair: string; hairCol: string; skin: string; shirt: string; dark: string };
  home: string;
  stress: number;
  /** Withdrawal after being seen failing. Not the same axis as stress:
   *  stress is load and recovers with a quiet day, shame is social and
   *  only recovers by being seen succeeding. */
  shame: number;
  lineage: { islands: number; exiles: number; deathsCaused: number };
}

export function makeVillager(
  id: VillagerId, name: string, traits: [TraitId, TraitId],
  table: Record<TraitId, Trait>, look: Villager['look'], home: string
): Villager {
  const a = table[traits[0]], b = table[traits[1]];
  if (!a || !b) throw new Error(`unknown trait in ${traits.join(',')}`);
  const c = core(a, b);
  return {
    id, name, traits,
    quadrants: [a.quadrant, b.quadrant],
    core: c,
    axes: axesOf(c, (a.e + b.e) / 2),
    archetype: archetype(a.quadrant, b.quadrant),
    conflicted: isDiagonal(a.quadrant, b.quadrant),
    look, home,
    stress: 0, shame: 0, lineage: { islands: 1, exiles: 0, deathsCaused: 0 }
  };
}
