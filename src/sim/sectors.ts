/* ------------------------------------------------------------------ *
 * Sectors and the morning assignment.
 *
 * The constraint half of the daily loop. Six villagers, five sectors —
 * one sector always doubles up, forced by arithmetic rather than by a
 * rule. That guarantees one co-location every day, and co-location is
 * the only place the relationship state touches the harvest.
 *
 * The decision the player is actually making: my two best workers are
 * the ones who cannot stand each other. Take the yield hit, or the
 * feud hit?
 * ------------------------------------------------------------------ */

import { bondPhrase } from './words.ts';
import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import { standing, WELL_LIKED } from './standing.ts';
import { HOSTILE, BONDED } from './relations.ts';

export type SectorId = 'fields' | 'camp' | 'beach' | 'ridge' | 'dock';

export interface Sector {
  id: SectorId;
  name: string;
  /** Base multiplier on anything harvested here. */
  yield: number;
  /** Beyond this many workers, they get in each other's way. */
  capacity: number;
  /** Below this many workers the sector produces nothing at all. */
  needs: number;
}

export const SECTORS: Sector[] = [
  { id: 'fields', name: 'The Fields', yield: 1.25, capacity: 3, needs: 1 },
  { id: 'dock',   name: 'The Dock',   yield: 1.15, capacity: 2, needs: 2 },
  { id: 'beach',  name: 'The Beach',  yield: 0.95, capacity: 2, needs: 1 },
  { id: 'camp',   name: 'The Camp',   yield: 0.85, capacity: 2, needs: 1 },
  { id: 'ridge',  name: 'The Ridge',  yield: 0.70, capacity: 2, needs: 1 }
];
export const sectorById = (id: SectorId): Sector =>
  SECTORS.find(s => s.id === id) ?? SECTORS[0]!;

export type Assignment = Record<VillagerId, SectorId>;

/** Each build level makes a sector meaningfully better to crowd. */
export const buildBonus = (level: number): number => 1 + 0.15 * level;

/** Crowding past capacity costs everyone in the sector. */
/** Which sectors are open to a population of this size.
 *
 *  The co-location guarantee is pigeonhole arithmetic, not a rule: more
 *  villagers than sectors means at least one sector holds two, and that is
 *  the only place relationship state touches the harvest. At six into five
 *  it holds. At eight into five it holds more strongly. It breaks at the LOW
 *  end — four villagers can spread into four separate sectors and nobody
 *  ever has to work beside anyone — and seclusion, exile and death can all
 *  take an island there.
 *
 *  So the island pulls back to its core ground when it shrinks: the best
 *  sectors stay open and the marginal ones close. The guarantee then holds
 *  at every population, which is what the invariant test asserts. */
export function openSectors(population: number): Sector[] {
  const room = Math.max(1, Math.min(SECTORS.length, population - 1));
  return SECTORS.slice(0, room);
}

export const crowding = (sector: Sector, workers: number): number =>
  workers <= sector.capacity ? 1 : Math.max(0.5, 1 - 0.22 * (workers - sector.capacity));

/* --------------------------- assignment ---------------------------- */

export type Policy = 'spread' | 'greedy' | 'smart';

/**
 * spread — one villager per sector, nobody doubled up where avoidable.
 *          Safe, and leaves the good ground half-worked.
 * greedy — best workers onto the best ground, ignoring who hates whom.
 * smart  — greedy, but never puts a hostile pair in the same sector.
 */
export function autoAssign(cast: Villager[], rel: Relations, policy: Policy): Assignment {
  const out: Assignment = {};
  const order = [...cast].sort((a, b) => b.axes.effort - a.axes.effort);
  const counts = new Map<SectorId, number>(SECTORS.map(s => [s.id, 0]));
  const members = new Map<SectorId, Villager[]>(SECTORS.map(s => [s.id, []]));

  const place = (v: Villager, s: SectorId) => {
    out[v.id] = s;
    counts.set(s, (counts.get(s) ?? 0) + 1);
    members.get(s)!.push(v);
  };

  const open = openSectors(cast.length);

  if (policy === 'spread') {
    // Fill every sector once before doubling anyone up.
    const ring = [...open];
    order.forEach((v, i) => place(v, ring[i % ring.length]!.id));
    return out;
  }

  // Well-liked villagers are placed first, and spread out, because each one
  // lifts the output of whoever works beside them (MORALE_LIFT). Crowding
  // them onto the best ground wastes them. Without this, smart assignment
  // stopped beating naive spreading outright — 72% against 73% — because it
  // was still playing the version of the game that only had feuds in it.
  const liked = policy === 'smart'
    ? [...cast].filter(v => standing(cast, rel, v.id) >= WELL_LIKED)
        .sort((a, b) => standing(cast, rel, b.id) - standing(cast, rel, a.id))
    : [];
  const rest = order.filter(v => !liked.includes(v));

  if (liked.length) {
    const ring = [...open].sort((a, b) => b.yield - a.yield);
    liked.forEach((v, i) => place(v, ring[i % ring.length]!.id));
  }

  for (const v of rest) {
    const ranked = [...open].sort((a, b) => {
      const open = (s: Sector) => s.yield * crowding(s, (counts.get(s.id) ?? 0) + 1);
      // Working next to someone the island is glad to have is worth real
      // output, so it belongs in the ranking rather than only in hindsight.
      const morale = (s: Sector) =>
        members.get(s.id)!.some(o => liked.includes(o)) ? 1.12 : 1;
      return open(b) * morale(b) - open(a) * morale(a);
    });
    const pick = ranked.find(s => {
      // Never OPEN a sector we cannot crew to its minimum: a sector below
      // `needs` produces nothing, and at four villagers over three sectors
      // the dock — which needs two — routinely ended up staffed by one
      // person, throwing away a quarter of the island's labour. Survival at
      // four villagers was 13%.
      //
      // This is a guard, not a planner. An earlier version filled every
      // sector to its minimum first, which at exactly six villagers
      // (minimums total six) placed the whole cast deterministically: the
      // player had no decision left and co-location collapsed to the one
      // dock pair, taking settled couples from 50% of runs to 31%.
      if ((counts.get(s.id) ?? 0) === 0 && s.needs > 1 && rest.length < s.needs) return false;
      if (policy !== 'smart') return true;
      return !members.get(s.id)!.some(o => rel.worst(v.id, o.id) <= HOSTILE);
    }) ?? ranked[0]!;
    place(v, pick.id);
  }
  return out;
}

/** Warnings the morning screen shows before the player commits. */
export interface AssignmentWarning {
  sector: SectorId;
  kind: 'feud' | 'understaffed' | 'crowded' | 'bonded';
  message: string;
}

export function assignmentWarnings(
  cast: Villager[], rel: Relations, a: Assignment
): AssignmentWarning[] {
  const out: AssignmentWarning[] = [];
  for (const s of openSectors(cast.length)) {
    const here = cast.filter(v => a[v.id] === s.id);
    // An empty sector is a choice, not a mistake. Only a part-crewed one
    // below its minimum is wasting people.
    if (here.length > 0 && here.length < s.needs)
      out.push({ sector: s.id, kind: 'understaffed',
        message: `${s.name} needs ${s.needs} and has ${here.length}. It will produce nothing.` });
    if (here.length > s.capacity)
      out.push({ sector: s.id, kind: 'crowded',
        message: `${here.length} villagers in ${s.name}. They are getting in each other's way.` });
    for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) {
      const x = here[i]!, y = here[j]!;
      const worst = rel.worst(x.id, y.id);
      if (worst <= HOSTILE)
        out.push({ sector: s.id, kind: 'feud',
          message: `${x.name} and ${y.name} ${bondPhrase(worst)} and are both in ${s.name}. They will harvest about a third of what they should.` });
      else if (worst >= BONDED)
        out.push({ sector: s.id, kind: 'bonded',
          message: `${x.name} and ${y.name} work well together in ${s.name}.` });
    }
  }
  return out;
}
