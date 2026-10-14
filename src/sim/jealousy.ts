/* ------------------------------------------------------------------ *
 * Jealousy: what a bond costs the people outside it.
 *
 * The game had a warm channel and a cold channel running independently,
 * and the warm one was a ratchet. Six of fifteen pairs warmed every day
 * with nothing ever pushing back, so a well-played island ended uniformly
 * fond: median peak affinity 98, hostile pairs at end 1.2. Skill bought
 * peace, which is exactly backwards for a game whose share layer is
 * screenshots of people falling out.
 *
 * So bonds now generate their own opposition. When two villagers pair off,
 * whoever had a claim on one of them resents it — and resents the RIVAL
 * more than the person they wanted. That is the useful bit: the feud it
 * creates is between two people who are not even the couple.
 *
 *     Priya liked Dev.  Dev and Faye paired off.  Priya hates Faye.
 *
 * It makes the two dials stop fighting each other. More bonding produces
 * more jealousy produces more feuds, so the island polarizes instead of
 * averaging, and a player cannot buy quiet by being good at the game.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import { BONDED } from './relations.ts';

/** How much a pairing stings.
 *
 *  This number is large because everything it multiplies is a fraction.
 *  The first version stacked four 0-1 factors and produced a mean sting of
 *  0.06 affinity: jealousy fired on 1% of days and the measurement came back
 *  bit-identical to no jealousy at all. Ramps below are shaped so a typical
 *  bystander lands in the 1-3 range rather than the noise floor. */
export const JEALOUSY_RATE = 70;
/** Closeness above BONDED at which a couple stings as hard as they ever will. */
export const FULL_HEAT = 25;
/** What the bystanders who are not the jilted one feel, as a fraction.
 *  Spread evenly, jealousy made four shallow grudges and no feud; the
 *  depth gap between the worst pair and the third-worst is the whole
 *  difference between one story and background noise. */
export const ALSO_RAN = 0.3;
/** The one they wanted still gets a share of it, but less than the rival. */
export const BELOVED_SHARE = 0.4;
/** Above this much closeness of their own, a villager has stopped counting
 *  other people's. The island settles into couples and whoever is left over
 *  is the one who detonates. */
export const CONTENTMENT = 85;

export interface Sting {
  /** Who is stung. */
  from: VillagerId;
  /** Who they resent — usually the rival, not the one they wanted. */
  to: VillagerId;
  amount: number;
  /** The couple that caused it, for flavour text. */
  over: [VillagerId, VillagerId];
  /** True when `to` is the person `from` actually wanted. */
  beloved: boolean;
}

/** Pure: reads relations, writes nothing, draws no randomness. */
export function stings(cast: readonly Villager[], rel: Relations): Sting[] {
  const out: Sting[] = [];

  for (const a of cast) for (const b of cast) {
    if (a.id >= b.id) continue;
    const closeness = rel.worst(a.id, b.id);
    if (closeness < BONDED) continue;
    // Only a real couple stings, and it stings more the closer they get.
    // A pair who have just crossed BONDED are barely a couple yet; by the
    // time they are 25 points past it the whole island can see it.
    const heat = Math.min(1, (closeness - BONDED) / FULL_HEAT);

    const fromThisCouple: Sting[] = [];
    let topClaim = 0, jilted: VillagerId | null = null;

    for (const x of cast) {
      if (x === a || x === b) continue;

      // Someone with a bond of their own is not counting other people's.
      const ownBest = Math.max(0, ...cast
        .filter(o => o !== x)
        .map(o => rel.worst(x.id, o.id)));
      const unattached = 1 - 0.8 * Math.min(1, ownBest / CONTENTMENT);

      // Did x have a claim on either of them? No claim, no sting.
      const toA = Math.max(0, rel.get(x.id, a.id).affinity);
      const toB = Math.max(0, rel.get(x.id, b.id).affinity);
      // Square-rooted: a modest fondness is still enough to feel sidelined,
      // and the difference that matters is caring at all versus not.
      const claim = Math.sqrt(Math.max(toA, toB) / 100);
      if (claim <= 0) continue;

      const beloved = toA >= toB ? a : b;
      const rival = toA >= toB ? b : a;

      // Even a villager who does not need to be the centre notices. Clamped
      // low rather than allowed to go negative: the axes run -1..1, and
      // without this a withdrawn villager would GAIN affinity from watching
      // someone else pair off.
      const attn = Math.max(0.12, 0.4 + 0.6 * x.axes.attention);
      const amount = JEALOUSY_RATE * attn * heat * claim * unattached;
      // One floor, on the event — being sidelined is a single thing felt on
      // two edges, and filtering the halves separately silently dropped the
      // quieter one.
      if (amount < 0.5) continue;

      if (claim > topClaim) { topClaim = claim; jilted = x.id; }
      fromThisCouple.push({ from: x.id, to: rival.id, amount, over: [a.id, b.id], beloved: false });
      fromThisCouple.push({ from: x.id, to: beloved.id, amount: amount * BELOVED_SHARE, over: [a.id, b.id], beloved: true });
    }

    // One person loses out most, and the island should be able to name them.
    for (const st of fromThisCouple) {
      const share = st.from === jilted ? 1 : ALSO_RAN;
      out.push({ ...st, amount: st.amount * share });
    }
  }
  return out;
}
