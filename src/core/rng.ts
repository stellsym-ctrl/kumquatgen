/** Seeded PRNG. The ONLY source of randomness in the simulation. */
export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const range = (r: Rng, a: number, b: number) => a + r() * (b - a);
export const pick = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

/** Independent, deterministic sub-streams.
 *
 *  Presentation must never draw from the simulation's stream. When it does,
 *  picking a chat variant advances the simulation, and adding a seventh line
 *  of dialogue silently rebalances every island in the game. */
const hash32 = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

export function streamFor(seed: number, label: string, n = 0): Rng {
  return makeRng((Math.imul(seed >>> 0, 2654435761) ^ hash32(label) ^ Math.imul(n + 1, 40503)) >>> 0);
}

/** One island per UTC day, identical for everyone. */
export function dailySeed(now = new Date()): number {
  return now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
}
export const seedLabel = (now = new Date()) => now.toISOString().slice(0, 10);
