import type { Rng } from '../core/rng.ts';
/* ------------------------------------------------------------------ *
 * Personality: the interpersonal circumplex.
 *
 * Two axes read straight off the source diagram — warmth (vertical) and
 * intensity (horizontal) — plus effort, which the diagram does not carry.
 *
 * The third quantity is the one that matters: TENSION, the distance
 * between a villager's two traits. Two traits from one quadrant make a
 * coherent person; traits from opposite corners (Compassionate +
 * Intimidating) make someone who contradicts themselves. Averaging four
 * independent axes could never express that — +0.9 and -0.9 effort just
 * produced a mediocre worker.
 * ------------------------------------------------------------------ */

export type TraitId = string;
export type Quadrant = 'friendly' | 'crazy' | 'phlegmatic' | 'hostile';

export interface Trait {
  id: TraitId;
  name: string;
  quadrant: Quadrant;
  i: number;   // intensity, -1 restrained .. +1 intense
  w: number;   // warmth,    -1 cold .. +1 warm
  e: number;   // effort,    -1 does the minimum .. +1 overworks
}

/** Where a villager sits, and how much they disagree with themselves. */
export interface Core {
  warmth: number;
  intensity: number;
  /** 0 = both traits in the same spot, 1 = opposite corners. */
  tension: number;
}

const clamp = (n: number) => Math.max(-1, Math.min(1, n));

export function core(a: Trait, b: Trait): Core {
  const dx = a.i - b.i, dy = a.w - b.w;
  return {
    warmth: (a.w + b.w) / 2,
    intensity: (a.i + b.i) / 2,
    tension: Math.min(1, Math.hypot(dx, dy) / (2 * Math.SQRT2))
  };
}

/* ---------------------- derived behaviour axes ---------------------- *
 * Kept under the same four names the simulation already reads, so the
 * director, the cards and the economy need no changes.
 * ------------------------------------------------------------------ */

export interface Axes {
  effort: number;
  volatility: number;
  attention: number;
  loyalty: number;
}

export function axesOf(c: Core, effort: number): Axes {
  return {
    effort: clamp(effort),
    // Intense, or quietly at war with yourself.
    volatility: clamp(0.60 * c.intensity + 0.50 * c.tension),
    // The Crazy quadrant peaks here: warm and loud.
    attention: clamp(0.70 * c.intensity + 0.30 * c.warmth),
    // Warmth, undermined by self-contradiction. The small offset keeps a
    // neutral villager from reading as actively disloyal — without it a cold
    // cast has nobody willing to walk for anyone and every island ends in a
    // death.
    loyalty: clamp(0.15 + 0.75 * c.warmth - 0.30 * c.tension)
  };
}

/* ------------------------- pair interaction ------------------------ *
 * The circumplex's real payoff: warmth invites like warmth, while
 * intensity invites its complement. Two loud people clash whatever
 * their warmth; one loud and one quiet fit together.
 * ------------------------------------------------------------------ */

/** How badly two people grate. 0 = fine, 1 = combustible. */
export function friction(a: Core, b: Core): number {
  const warmthGap = Math.abs(a.warmth - b.warmth) / 2;
  const heat = Math.max(0, (a.intensity + b.intensity) / 2);
  // Heat outweighs the warmth gap: two loud people clash even when both are
  // warm. Two Crazy villagers should be as combustible as two Hostile ones,
  // just funnier about it.
  return Math.min(1, 0.45 * warmthGap + 0.70 * heat + 0.25 * Math.max(a.tension, b.tension));
}

/** Latent pull: similar warmth, complementary intensity, both reasonably warm. */
export function spark(a: Core, b: Core): number {
  const sameWarmth = 1 - Math.abs(a.warmth - b.warmth) / 2;
  const differentVolume = Math.abs(a.intensity - b.intensity) / 2;
  const bothWarm = 0.5 + (a.warmth + b.warmth) / 4;
  return Math.max(0, Math.min(1, sameWarmth * differentVolume * bothWarm * 2));
}

/** Two restrained people work steadily and generate nothing to watch.
 *  A real tradeoff: stack the fields with calm villagers and you eat
 *  well and have no story. */
export const stagnation = (a: Core, b: Core): number =>
  Math.max(0, -(a.intensity + b.intensity) / 2);

/** How fast a pair close the distance between them, whatever that distance
 *  turns out to be.
 *
 *  Without this every romance on the island ran at the same speed: the best
 *  pair climbed about five points a day and became a couple on day ten of
 *  twelve, in nearly every seed. One tempo means one story.
 *
 *  Two loud people who want each other are a fortnight compressed into two
 *  days. Two quiet ones are a slow burn you watch for a month and a half.
 *  Both should be possible on the same island, and which one you have
 *  should be readable off the roster before day one. */
export const MIN_TEMPO = 0.18;
export const MAX_TEMPO = 3.4;
export function tempo(a: Core, b: Core): number {
  const s = spark(a, b);
  // Volume, not warmth: intensity is how loudly these two do anything.
  const volume = Math.max(0, (a.intensity + b.intensity) / 2 + 0.5);
  const drag = stagnation(a, b);
  // Spark decides whether it happens and how hot it starts; volume decides
  // how fast. Mixing the two gave every romance roughly one speed, because
  // the pairs with chemistry were also the pairs with noise.
  const raw = 0.25 + 0.45 * s + 2.20 * volume - 1.40 * drag;
  return Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, raw));
}

/** Grudges fade fast for the volatile and never for the loyal. */
export const decayRate = (a: Axes): number => 0.9 - 0.55 * a.loyalty + 0.25 * a.volatility;

/* --------------------------- archetypes ---------------------------- */

const PAIR_NAMES: Record<string, string> = {
  'friendly|friendly': 'The Sweetheart',
  'crazy|friendly': 'The Firework',
  'friendly|phlegmatic': 'The Anchor',
  'friendly|hostile': 'The Two-Face',
  'crazy|crazy': 'The Menace',
  'crazy|hostile': 'The Live Wire',
  'crazy|phlegmatic': 'The Sleeper',
  'phlegmatic|phlegmatic': 'The Wall',
  'hostile|phlegmatic': 'The Cold Front',
  'hostile|hostile': 'The Nightmare'
};

/** Diagonal pairings (Friendly+Hostile, Crazy+Phlegmatic) are the
 *  contradictory ones — maximum tension, hardest to manage. */
export const archetype = (a: Quadrant, b: Quadrant): string =>
  PAIR_NAMES[[a, b].sort().join('|')] ?? 'Unclassified';

export const isDiagonal = (a: Quadrant, b: Quadrant): boolean => {
  const k = [a, b].sort().join('|');
  return k === 'friendly|hostile' || k === 'crazy|phlegmatic';
};

/* ------------------------------------------------------------------ *
 * Inheritance.
 *
 * A child's personality comes from the circumplex, like everybody
 * else's — midway between their parents, with a wobble — and is then
 * SNAPPED to two real traits, because the coordinates are the model but
 * the traits are the content layer. A villager the evening report
 * cannot name is not a villager.
 *
 * The tension term is the interesting one: it is the mean of the
 * parents' own tension PLUS half the distance between them. Two very
 * different people make a contradictory child, so the diagonal
 * archetypes arrive by inheritance rather than by authoring, and the
 * player can see exactly why.
 * ------------------------------------------------------------------ */

/** How far a child can land from the midpoint of their parents. */
export const INHERIT_JITTER = 0.25;
/** How much of the distance between the parents becomes the child's own
 *  internal contradiction. */
export const INHERIT_TENSION = 0.5;

export function inherit(a: Core, b: Core, rng: Rng): Core {
  const wobble = () => (rng() * 2 - 1) * INHERIT_JITTER;
  const gap = Math.hypot(a.intensity - b.intensity, a.warmth - b.warmth) / (2 * Math.SQRT2);
  return {
    warmth: clamp((a.warmth + b.warmth) / 2 + wobble()),
    intensity: clamp((a.intensity + b.intensity) / 2 + wobble()),
    tension: Math.min(1, (a.tension + b.tension) / 2 + gap * INHERIT_TENSION)
  };
}

/** Two real traits whose own `core()` lands as close to `target` as the
 *  table allows.
 *
 *  Exhaustive over the pairs rather than clever: 93 traits is 4278 pairs,
 *  which is nothing, and a nearest-neighbour shortcut on each axis
 *  separately picks pairs whose MIDPOINT is right but whose tension is
 *  wrong — and tension is the half of this that carries the drama. */
export function snapToTraits(
  target: Core, table: Record<TraitId, Trait>, ids: readonly TraitId[]
): [TraitId, TraitId] {
  let best: { pair: [TraitId, TraitId]; cost: number } | null = null;
  for (let i = 0; i < ids.length; i++) {
    const ta = table[ids[i]!];
    if (!ta) continue;
    for (let j = i + 1; j < ids.length; j++) {
      const tb = table[ids[j]!];
      if (!tb) continue;
      const c = core(ta, tb);
      // Position and contradiction weighted about equally. Tension is not a
      // rounding detail here: it decides whether the child is an Anchor or
      // a Two-Face, which is most of what the player will notice.
      const cost = (c.warmth - target.warmth) ** 2
        + (c.intensity - target.intensity) ** 2
        + ((c.tension - target.tension) * 1.1) ** 2;
      if (!best || cost < best.cost) best = { pair: [ids[i]!, ids[j]!], cost };
    }
  }
  return best?.pair ?? [ids[0]!, ids[1]!];
}
