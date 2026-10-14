/** Traits are points on four hidden axes. Collisions are computed, not authored.
 *  Display names live in content/traits.json so they can be refreshed seasonally. */
export interface Axes {
  effort: number;      // -1 does the minimum .. +1 overworks and resents it
  volatility: number;  // -1 absorbs conflict .. +1 escalates instantly
  attention: number;   // -1 invisible .. +1 demands the spotlight
  loyalty: number;     // -1 transactional .. +1 holds on past all evidence
}

export type TraitId = string;
export interface Trait extends Axes { id: TraitId; name: string }

export const mean = (a: Axes, b: Axes): Axes => ({
  effort: (a.effort + b.effort) / 2,
  volatility: (a.volatility + b.volatility) / 2,
  attention: (a.attention + b.attention) / 2,
  loyalty: (a.loyalty + b.loyalty) / 2
});

/** How badly two people grate on each other. 0 = fine, 1 = combustible. */
export const friction = (a: Axes, b: Axes): number =>
  Math.min(1,
    0.45 * Math.abs(a.effort - b.effort) +
    0.35 * Math.max(a.volatility, b.volatility) * 0.5 +
    0.30 * ((a.attention + b.attention) / 2 + 0.5) * 0.5);

/** Latent romantic pull: similar loyalty, opposite appetite for attention. */
export const spark = (a: Axes, b: Axes): number =>
  Math.min(1, 0.6 * (1 - Math.abs(a.loyalty - b.loyalty)) + 0.4 * Math.abs(a.attention - b.attention));

/** Grudges fade fast for volatile people and never for loyal ones. */
export const decayRate = (a: Axes): number => 0.9 - 0.55 * a.loyalty + 0.25 * a.volatility;
