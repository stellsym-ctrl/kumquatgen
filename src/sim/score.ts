/* ------------------------------------------------------------------ *
 * Camaraderie: the recap's headline number.
 *
 * Every evening the island earns a point per friendship, loses half a
 * point per feud, and earns half a point per child in camp. Summed over
 * the run (D50).
 *
 * Why these three and not "fewest feuds": the kind stand-in has the
 * fewest feuds of any policy and starves 94% of the time. Friendships
 * rank the policies correctly; feuds are counted at half weight because
 * five hostile pairs is the intended texture (D39), not a failure.
 *
 * Why a child counts: on friendships alone, saying yes to a child beat
 * saying no in only 45% of paired runs, so the procreate card was
 * dominated by "no" (D49). Half a friendship per evening puts yes ahead
 * most of the time without making it automatic. Re-measure with
 * `npm run recap` before touching any of these.
 * ------------------------------------------------------------------ */

import type { Evening } from './chronicle.ts';

export const PER_FRIENDSHIP = 1;
export const PER_FEUD = -0.5;
export const PER_CHILD = 0.5;

export const eveningScore = (e: Evening): number =>
  e.friendships.length * PER_FRIENDSHIP + e.feuds * PER_FEUD + e.children * PER_CHILD;

export const camaraderie = (evenings: readonly Evening[]): number =>
  Math.round(evenings.reduce((n, e) => n + eveningScore(e), 0));

/** What the number means, in words. Thresholds sit on the measured spread
 *  of skilled islands that survived (D50), so the middle label is the
 *  middle island. */
export const LABELS: ReadonlyArray<readonly [number, string]> = [
  [75, 'A family'],
  [55, 'Thick as thieves'],
  [35, 'A close island'],
  [15, 'Getting along'],
  [0, 'A camp of strangers'],
  [-Infinity, 'An island at war']
];

export const labelFor = (score: number): string =>
  LABELS.find(([min]) => score >= min)![1];
