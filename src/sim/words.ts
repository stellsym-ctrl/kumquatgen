/* ------------------------------------------------------------------ *
 * Numbers into words (D59).
 *
 * The engine thinks in affinity and days; the player should never have
 * to. "Priya and Bea are at -50" meant nothing to anybody who had not
 * read relations.ts. Every place that used to print a raw relationship
 * number or a bare day number says it through here, so the scale reads
 * the same on every screen.
 *
 * Pure functions of their arguments: safe for the simulation to call
 * while building a card, and they never touch the rng.
 * ------------------------------------------------------------------ */

/** The five steps of a relationship, worst first. Thresholds match the
 *  engine's own: -45 is HOSTILE (a shared sector produces 35%), +30 is a
 *  friendship for the score, +60 is where a couple holds. */
export const BOND_STEPS = [
  { min: -Infinity, label: "Can't stand each other", phrase: 'cannot stand each other', tone: 'hostile' },
  { min: -45 + 1e-9, label: 'At odds', phrase: 'are at odds', tone: 'cold' },
  { min: -15, label: 'Neutral', phrase: 'get along well enough', tone: 'neutral' },
  { min: 30, label: 'Friends', phrase: 'are friends', tone: 'warm' },
  { min: 60, label: 'Inseparable', phrase: 'are inseparable', tone: 'close' }
] as const;
export type BondTone = typeof BOND_STEPS[number]['tone'];

export function bondStep(score: number): typeof BOND_STEPS[number] {
  let s: typeof BOND_STEPS[number] = BOND_STEPS[0];
  for (const b of BOND_STEPS) if (score >= b.min) s = b;
  return s;
}
/** "Priya and Bea cannot stand each other". */
export const bondPhrase = (score: number): string => bondStep(score).phrase;
export const bondLabel = (score: number): string => bondStep(score).label;

/** How long ago `day` was, from `today`, in words. */
export function ago(day: number, today: number): string {
  const n = Math.max(0, today - day);
  return n === 0 ? 'earlier today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
/** "for 3 days", "since yesterday". */
export function forHowLong(day: number, today: number): string {
  const n = Math.max(0, today - day);
  return n <= 1 ? 'since yesterday' : `for ${n} days`;
}
