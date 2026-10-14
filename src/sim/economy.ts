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
import { SECTORS, openSectors, sectorById, crowding, buildBonus, type Assignment } from './sectors.ts';
import { tempo } from './traits.ts';
import { standing, DISGRACED, WELL_LIKED, CHERISHED } from './standing.ts';

/** Rations one villager eats per day. Six villagers = 18/day. */
export const CONSUMPTION = 3;
/** A child eats less and works not at all. */
export const CHILD_CONSUMPTION = 2;
/** What carrying a child around all day does to a parent's output. */
export const CHILDCARE_PENALTY = 0.75;
/** The island is a fixed piece of ground.
 *
 *  Without this, every extra villager was net positive — they eat 3 and
 *  harvest about 3.6 — so survival ran 13% at four villagers and 94% at
 *  eight, and a bigger island was simply an easier one. That is the wrong
 *  shape for a game where a newcomer arrives mid-run: they should be a
 *  mixed blessing, more social surface for less food each, not a free win.
 *
 *  Five sectors do not get larger because more people stand on them. */
export const LAND_CAPACITY = 6;
/** Sublinear, not flat. A straight LAND_CAPACITY/population made the
 *  island's TOTAL output constant — production scaled as population x
 *  (capacity/population) — so consumption grew linearly against a fixed
 *  harvest and the eighth villager was a cliff rather than a cost: survival
 *  at eight went 39% at capacity 6 and 83% at capacity 7, on the same
 *  population. The exponent makes total output grow as population^0.5:
 *  eight villagers harvest about 15% more than six in total while eating a
 *  third more, which is a mixed blessing rather than a death sentence. */
export const LAND_ELASTICITY = 0.7;
export const landFactor = (population: number): number =>
  Math.min(1, (LAND_CAPACITY / Math.max(1, population)) ** LAND_ELASTICITY);
/** Rations a neutral villager at zero stress harvests on neutral ground. */
export const BASE_YIELD = 3.3;

export const HOSTILE_MULTIPLIER = 0.35;
export const BONDED_MULTIPLIER = 1.2;

export interface Yield {
  villager: VillagerId;
  name: string;
  amount: number;
  /** What the day's work was worth before the island's contempt discounted
   *  it. Redemption is judged on this, not on `amount` — a disgraced
   *  villager produces less BECAUSE they are disgraced, so measuring their
   *  comeback against their depressed output made recovery impossible:
   *  nobody in 400 runs ever climbed back from DISGRACED. The island takes
   *  the output; the villager gets credit for the work. */
  potential: number;
  /** A neutral day for THIS villager — what their traits alone predict,
   *  on neutral ground, unstressed. Redemption is measured against this
   *  rather than against the island average, because the villager the
   *  island turns on is usually the low-effort one: judged against the
   *  average they beat a neutral day 11% of the time and could not climb
   *  back at all. Judged against themselves, a good posting and a crew
   *  who will work with them is a comeback — which puts the way out of
   *  disgrace on the assignment screen, where the player can reach it. */
  expected: number;
  reason: 'worked' | 'off work' | 'sick' | 'away' | 'child' | 'feud' | 'understaffed';
}

/** Affinity earned by working a good day together. The counterweight the
 *  game was missing: before this, nothing could make a relationship better,
 *  so the best pair on the island peaked at 21 and no run ever produced a
 *  soulmate. It also makes the morning assignment a lever on relationships,
 *  not only on food.
 *
 *  Directional, and deliberately so. When this was mutual and awarded to
 *  every pair standing in a sector, six of the island's fifteen pairs warmed
 *  every single day — +32 affinity of inflow against a grudge card's -15 on
 *  one edge. That is not romance, it is weather, and it ended with a median
 *  peak affinity of 98: every well-played island maxed out and "soulmate"
 *  meant nothing. Now each villager has one day's attachment to spend and
 *  spends most of it on whoever they already like best. */
export interface Teamwork { from: VillagerId; to: VillagerId; gain: number }

export const BOND_RATE = 21;
/** How hard a villager plays favourites among the people they worked with.
 *  0 restores the old flat broadcast; higher concentrates onto one person. */
export const ATTACH_SHARPNESS = 4.5;
/** Where a shared working day stops being able to take a relationship.
 *
 *  Grinding a good sector together should make two villagers fond of each
 *  other. It should not make them soulmates — when it could, the warm inflow
 *  had no equilibrium below the ceiling and every well-played island ended
 *  with a maxed-out pair. Past this line affinity only moves on events: the
 *  trek, the mediation, covering a shift. Which means a soulmate pair is one
 *  that went through something, and the player can point at what. */
export const TEAMWORK_CEILING = 70;
/** And where it starts. Below this, a shared shift is not a shared shift,
 *  it is a long day next to someone you cannot stand, and it makes things
 *  worse rather than better.
 *
 *  This was the wall feuds kept hitting. The old floor was HOSTILE, so a
 *  pair sitting at -44 still warmed to each other over a good harvest, got
 *  pushed back up, and the island's worst pair plateaued around -60 no
 *  matter what else changed. It also gives the morning assignment back its
 *  second edge: putting two people who resent each other on one sector now
 *  costs output AND deepens the feud. */
export const TEAMWORK_FLOOR = 0;
/** What shame takes off a villager's output. Withdrawal, not incapacity. */
export const SHAME_DRAG = 170;
/** A villager the island has written off stops being able to carry a
 *  sector. Low standing gates MECHANICS here, not just what gets said:
 *  nobody takes direction from them and nobody covers for them, so the
 *  work does not get done. It is the harsher of the two readings and it
 *  is what makes exile an answer rather than a mood — but it is only
 *  survivable because redemption is steeper than the original climb.
 *
 *  It starts biting at CONTEMPT rather than at DIMINISHED. Ramping from
 *  zero meant a merely unpopular villager — and 97% of runs end with
 *  someone below zero — lost a quarter of their output, which took the
 *  skilled player's survival from 78% to 57% without any of it reading as
 *  a story about one person. */
export const DISGRACE_PENALTY = 0.45;
export const CONTEMPT = -20;
/** The other half of what standing is for. A villager the island is glad to
 *  have raises the output of whoever is working beside them — not their own,
 *  which is the point: being well liked is worth something to the GROUP, the
 *  way being written off costs the group. It is the mirror of a feud halting
 *  a sector, and it is what makes the acclaim channel a thing the player
 *  manages rather than a number that goes up. */
export const MORALE_LIFT = 0.18;
/** How hard a bad pairing grinds, relative to how hard a good one warms. */
export const CHAFE_RATE = 0.55;

export interface Production {
  yields: Yield[];
  teamwork: Teamwork[];
  produced: number;
  consumed: number;
  net: number;
  /** [sector, villager, villager] for each sector losing output to a feud. */
  halted: Array<[string, string, string]>;
}

export interface ProduceOpts {
  offWork: Set<VillagerId>;
  sick: VillagerId | null;
  /** Not in camp at all: missing, or walked out. Unlike offWork this
   *  persists across days, and unlike sickness they are not here to be
   *  assigned anywhere. */
  away?: readonly VillagerId[];
  /** In camp but not working: too young. They eat CHILD_CONSUMPTION. */
  children?: readonly VillagerId[];
  /** Whoever is carrying a child today, at CHILDCARE_PENALTY to their work. */
  minders?: readonly VillagerId[];
  /** Away AND feeding themselves. Somebody who walked out of camp is not
   *  eating the stockpile; somebody who has gone missing still is, because
   *  nobody has noticed yet. The stockpile quietly stopping its drain is
   *  itself a tell that someone left on purpose. */
  notEating?: readonly VillagerId[];
  assignment: Assignment;
  world?: World;
}

export function produce(cast: Villager[], rel: Relations, opts: ProduceOpts): Production {
  const yields: Yield[] = [];
  const halted: Array<[string, string, string]> = [];
  const teamwork: Teamwork[] = [];
  const gone = opts.away ?? [];
  const kids = opts.children ?? [];
  const available = (v: Villager) =>
    v.id !== opts.sick && !opts.offWork.has(v.id)
    && !gone.includes(v.id) && !kids.includes(v.id);

  for (const v of cast) {
    if (kids.includes(v.id)) { yields.push({ villager: v.id, name: v.name, amount: 0, potential: 0, expected: 0, reason: 'child' }); continue; }
    if (gone.includes(v.id)) { yields.push({ villager: v.id, name: v.name, amount: 0, potential: 0, expected: 0, reason: 'away' }); continue; }
    if (v.id === opts.sick) { yields.push({ villager: v.id, name: v.name, amount: 0, potential: 0, expected: 0, reason: 'sick' }); continue; }
    if (opts.offWork.has(v.id)) { yields.push({ villager: v.id, name: v.name, amount: 0, potential: 0, expected: 0, reason: 'off work' }); continue; }
  }

  for (const sector of openSectors(cast.length)) {
    const here = cast.filter(v => opts.assignment[v.id] === sector.id && available(v));
    if (!here.length) continue;

    // A sector below its minimum crew produces nothing, however good they are.
    if (here.length < sector.needs) {
      for (const v of here)
        yields.push({ villager: v.id, name: v.name, amount: 0, potential: 0, expected: 0, reason: 'understaffed' });
      continue;
    }

    const level = opts.world?.structures.filter(s => s.owner === sector.id).length ?? 0;
    const place = sector.yield * crowding(sector, here.length) * buildBonus(level);

    for (const v of here) {
      const effortFactor = 1 + 0.6 * v.axes.effort;
      const stressFactor = 1 - v.stress / 250;
      const shameFactor = 1 - v.shame / SHAME_DRAG;
      const minding = (opts.minders ?? []).includes(v.id) ? CHILDCARE_PENALTY : 1;
      const regard = standing(cast, rel, v.id);
      const standingFactor = regard <= DISGRACED ? DISGRACE_PENALTY
        : regard < CONTEMPT
          ? 1 - (1 - DISGRACE_PENALTY) * ((regard - CONTEMPT) / (DISGRACED - CONTEMPT))
          : 1;

      // Somebody well liked on the same ground lifts everyone else there.
      let lift = 1;
      for (const other of here) {
        if (other === v) continue;
        const regard = standing(cast, rel, other.id);
        if (regard < WELL_LIKED) continue;
        lift = Math.max(lift, 1 + MORALE_LIFT
          * Math.min(1, (regard - WELL_LIKED) / (CHERISHED - WELL_LIKED)));
      }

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

      const potential = Math.max(0, BASE_YIELD * effortFactor * stressFactor
        * shameFactor * minding * harmony * lift * place * landFactor(cast.length - kids.length));
      yields.push({
        villager: v.id, name: v.name,
        amount: potential * standingFactor,
        potential,
        expected: Math.max(0.1, BASE_YIELD * effortFactor),
        reason: feud ? 'feud' : 'worked'
      });
    }

    // A day's work warms the people who shared it - but each villager has
    // only so much attachment to give, and gives most of it to whoever they
    // already like best. One couple comes out of a crew of three, not three
    // equally fond acquaintances.
    for (const v of here) {
      const mates = here.filter(o => o !== v);
      if (!mates.length) continue;
      const out = yields.find(q => q.villager === v.id)?.amount ?? 0;
      const effort = BOND_RATE * Math.min(1.4, out / BASE_YIELD);
      if (effort <= 0) continue;

      // Softmax over how v already feels. v's own reading, not the mutual
      // floor: one-sided attachment is a thing the game should be able to say.
      const weights = mates.map(o =>
        Math.exp(ATTACH_SHARPNESS * Math.max(0, rel.get(v.id, o.id).affinity) / 100));
      const total = weights.reduce((n, w) => n + w, 0);

      mates.forEach((o, i) => {
        // Diminishing: becoming friendly is easy, becoming soulmates is not.
        // Without this the 1.2x bonded multiplier feeds itself - more output
        // bonds them further, which produces more output.
        const affinity = rel.get(v.id, o.id).affinity;
        const share = effort * (weights[i]! / total);

        if (affinity < TEAMWORK_FLOOR) {
          // A long day beside someone you resent. Deepens with the dislike,
          // so a feud left on the same sector runs away rather than stalling.
          const grind = CHAFE_RATE * share * (1 + Math.abs(affinity) / 100);
          if (grind > 1.5) teamwork.push({ from: v.id, to: o.id, gain: -grind });
          return;
        }
        // The favourite still absorbs their share of the day's attention
        // even once they are past the ceiling — the budget is not handed on
        // to someone else. Capping and then redistributing simply warmed the
        // rest of the crew instead, and raised the island's inflow.
        if (affinity >= TEAMWORK_CEILING) return;
        const closeness = affinity / 100;
        // Chemistry sets the clock. Same climb, very different speeds.
        const gain = share * (1 - closeness) ** 1.6 * tempo(v.core, o.core);
        if (gain > 1.5) teamwork.push({ from: v.id, to: o.id, gain });
      });
    }
  }

  const produced = yields.reduce((n, y) => n + y.amount, 0);
  // Children eat less; somebody who walked out is feeding themselves.
  const notEating = opts.notEating ?? [];
  let consumed = 0;
  for (const v of cast) {
    if (notEating.includes(v.id)) continue;
    consumed += kids.includes(v.id) ? CHILD_CONSUMPTION : CONSUMPTION;
  }
  return { yields, teamwork, produced, consumed, net: produced - consumed, halted };
}

export { sectorById };
