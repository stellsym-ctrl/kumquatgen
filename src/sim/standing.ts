/* ------------------------------------------------------------------ *
 * Standing: what the island thinks of you.
 *
 * Affinity is one-to-one — Marcus and Priya can hate each other and it is
 * nobody else's business. Standing is one-to-many, and that is a different
 * dramatic object: not two people falling out, but one person and everyone
 * else. The game could not produce that at all.
 *
 * It is built on `respect`, which every card has written since the first
 * commit and nothing has ever read. Measuring it before designing on it
 * turned up something more awkward than a dead field: respect moves on
 * 100% of cards and separates the cast cleanly, but it only ever goes UP,
 * and on the fixed cast its final ranking correlates with the effort axis
 * at r = 1.00. It was a trait readout wearing a social fact's clothes.
 *
 * Standing is never stored. It is the mean respect pointed at a villager,
 * derived on demand, the same discipline as hostilePairs().
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';

/* The bands are calibrated against the distribution the engine actually
 * produces once RECENTRE pins the island's mean near zero — measured over
 * 500 runs of 24 days, peak high p85 = 58 and peak low p30 = -49. They were
 * 80/55 and then 72/45 while the mean was free to ride up to 25, which made
 * them absolute numbers floating on a moving centre. Now that the centre
 * holds, an absolute threshold IS a relative one, which is what being well
 * regarded on an island of six should mean. */

/** The island would do anything for them. Reached in roughly a fifth of runs.
 *
 *  Recalibrated from 56 after the four story arcs landed: they are 7% of the
 *  card mix and they diluted the acclaim-bearing cards (sickness went 14% to
 *  10%), so peak standing fell and the top band went from being reached in
 *  20% of runs to 7%. Set to the p85 of peak standing on the shuffled cast,
 *  which is the production path since D45. Bands follow the distribution the
 *  engine produces; they are not chosen in advance. */
export const CHERISHED = 50;
/** Well liked: people are glad they are here. Roughly two thirds of runs. */
export const WELL_LIKED = 32;
/** @deprecated the old single band above zero; WELL_LIKED replaced it. */
export const ESTEEMED = WELL_LIKED;
/** People have stopped taking them seriously. */
export const DIMINISHED = 0;
/** Nobody will follow them anywhere. Exile stops being cruel and starts
 *  being the obvious thing to do. */
export const DISGRACED = -48;

export type Band = 'cherished' | 'well liked' | 'held' | 'diminished' | 'disgraced';

export function bandOf(value: number): Band {
  if (value >= CHERISHED) return 'cherished';
  if (value >= WELL_LIKED) return 'well liked';
  if (value >= DIMINISHED) return 'held';
  if (value > DISGRACED) return 'diminished';
  return 'disgraced';
}

/** Mean respect pointed AT this villager by everyone else. */
export function standing(cast: readonly Villager[], rel: Relations, id: VillagerId): number {
  const others = cast.filter(v => v.id !== id);
  if (!others.length) return 0;
  return others.reduce((n, o) => n + rel.get(o.id, id).respect, 0) / others.length;
}

export interface Ranked { id: VillagerId; name: string; value: number; band: Band }

export function ranked(cast: readonly Villager[], rel: Relations): Ranked[] {
  return cast
    .map(v => {
      const value = standing(cast, rel, v.id);
      return { id: v.id, name: v.name, value, band: bandOf(value) };
    })
    .sort((a, b) => b.value - a.value);
}

/** The island's average opinion of itself — what standing drifts toward. */
export function islandMean(cast: readonly Villager[], rel: Relations): number {
  if (!cast.length) return 0;
  return cast.reduce((n, v) => n + standing(cast, rel, v.id), 0) / cast.length;
}

export const lowest = (cast: readonly Villager[], rel: Relations): Ranked | undefined =>
  ranked(cast, rel)[cast.length - 1];

/** How fast a reputation fades toward the island's average when nothing
 *  happens to maintain it. Without this, standing only ever climbed:
 *  island mean went 26 -> 39 over twelve days and never once fell. */
export const STANDING_DRIFT = 1.2;
/** How much of that fade applies on the way back UP from below.
 *
 *  Asymmetric on purpose, and the same asymmetry affinity already has
 *  between escalation and repair: a good reputation decays because you
 *  have to keep earning it, a bad one sticks. Symmetric drift simply
 *  defended the bottom of the scale — humiliations landed and then walked
 *  themselves back at 1.2 a day, and nobody was ever disgraced. It also
 *  puts the way back where it belongs, in H4: visible competence, not
 *  waiting it out. */
export const DISGRACE_STICKS = 0.25;

/** How much of the island's excess regard is taken back each night.
 *
 *  Two different things were tangled together. STANDING_DRIFT is how fast
 *  ONE reputation fades when nobody maintains it, and it pulls each edge
 *  toward DIMINISHED, which preserves everyone's relative order. Where the
 *  island's centre of gravity sits is a separate question, and nothing was
 *  answering it: respect flowed +294k up against -288k down over 150 runs,
 *  a ratio of 1.02 : 1, and the mean rode that 2% residual from 17 to 25
 *  over 24 days.
 *
 *  A residual cannot be fixed by tuning the flows. Balanced by hand today it
 *  comes back the moment any card's numbers change — the same knife edge
 *  that broke the redemption curve. So the mean is corrected directly, as a
 *  proportional controller: take back a quarter of the excess per night and
 *  it converges without overshoot, whatever the cards do.
 *
 *  Subtracting the same amount from every edge changes nobody's rank and no
 *  gap between any two villagers, so the spread survives intact. It is also
 *  the better fiction: on an island of six, being well regarded is relative
 *  to the other five. If everyone has been heroic, the bar moves. */
export const RECENTRE = 0.25;
/** Below this much excess, leave it alone — rounding would fight itself. */
export const RECENTRE_DEADBAND = 2;

/* ------------------------------------------------------------------ *
 * Humiliation.
 *
 * The one thing affinity cannot express. A grievance is between two
 * people; a humiliation happens to one person in front of everyone, and
 * the damage is proportional to who saw it.
 *
 * Everyone on the island hears by evening — six people and one beach. But
 * the ones who shared the sector SAW it, and that is worth roughly twice
 * as much, which keeps the morning assignment a lever on reputation as
 * well as on food and on feuds. Scoping witnesses to the sector alone was
 * tried first and produced an average audience of 1.5 people: humiliation
 * fired on 11% of cards and moved nobody into disgrace.
 * ------------------------------------------------------------------ */

/** Needs to be roughly ten times an ordinary card's respect movement
 *  (measured at 2.24 points of standing) or it reads as a nudge rather
 *  than as the thing everyone is going to talk about. */
export const HUMILIATION_RATE = 44;
/** How much of the sting a friend absorbs on your behalf. */
export const GRACE = 0.5;

export interface Humiliation { subject: VillagerId; witness: VillagerId; loss: number }

/** What hearing about it is worth, against having been there. */
export const HEARSAY = 0.45;

/** Pure. `severity` is 0..1 and belongs to the card; `saw` is whoever
 *  shared the subject's sector. Everyone else on the island hears. */
export function humiliate(
  cast: readonly Villager[],
  rel: Relations,
  subject: VillagerId,
  saw: readonly VillagerId[],
  severity: number
): Humiliation[] {
  const out: Humiliation[] = [];
  for (const w of cast) {
    if (w.id === subject) continue;
    // People who like you are kinder about it, and people who do not are
    // not. No special case needed for the unpopular: they simply get no
    // mercy, which is the correct and crueller behaviour.
    const grace = Math.max(0, rel.get(w.id, subject).affinity) / 100;
    const present = saw.includes(w.id) ? 1 : HEARSAY;
    const loss = HUMILIATION_RATE * severity * present * (1 - GRACE * grace);
    if (loss > 0.5) out.push({ subject, witness: w.id, loss });
  }
  return out;
}

/** Shame is not stress. Stress is load; shame is withdrawal, and how much
 *  of it you take depends on how much you needed people to be watching. */
export const SHAME_RATE = 30;
/** Per day. Slower for villagers who wanted the audience in the first place.
 *  At 7 this wiped a humiliation inside two days and peak shame across a
 *  whole run came to 3 — the state existed and never did anything. */
export const SHAME_DECAY = 3;

export function shameFrom(
  subject: Villager,
  saw: readonly VillagerId[],
  castSize: number,
  severity: number
): number {
  // Being watched is worse than being talked about, but only by so much.
  const present = saw.filter(w => w !== subject.id).length / Math.max(1, castSize - 1);
  const audience = HEARSAY + (1 - HEARSAY) * present;
  return SHAME_RATE * severity * (0.5 + 0.5 * subject.axes.attention) * audience;
}

/* ------------------------------------------------------------------ *
 * The way back.
 *
 * Standing is not recovered by waiting — below DIMINISHED it barely
 * fades at all (DISGRACE_STICKS). It is recovered by being seen doing
 * something well, in front of the people who saw you fail.
 *
 * The shame multiplier is the important part: a villager carrying shame
 * earns respect back FASTER than an unshamed one earns it in the first
 * place. Redemption has to be steeper than the original climb, or
 * humiliation is a one-way trip and the player has nothing to play.
 * ------------------------------------------------------------------ */

/** Respect earned when a redemption streak pays out. */
export const RESPECT_RATE = 26;
/** Consecutive solid days a written-off villager needs before the island
 *  revises its opinion.
 *
 *  A streak rather than a daily trickle, and that is the whole fix. Paid
 *  out every day, recovery and humiliation were two flows of about the
 *  same size netting against each other, so the system sat on a knife
 *  edge: strong enough to climb back meant disgrace fell from 26% of runs
 *  to 3%, and rare enough to allow disgrace meant nobody ever climbed. An
 *  event cannot be cancelled by a trickle if the trickle has to survive
 *  three days first — and it turns redemption into something the player
 *  does on the assignment screen rather than something that happens. */
export const REDEMPTION_DAYS = 3;
/** How much faster a shamed villager climbs. At shame 100, this much extra. */
export const REDEMPTION = 1.3;
/** Shame cleared by one visibly good day. */
export const SHAME_RELIEF = 16;

export interface Earned { subject: VillagerId; witness: VillagerId; gain: number }

/** Pure. `ratio` is the day's work against what this villager's own traits
 *  predict: 1 is a solid normal day, above 1 is better than that.
 *
 *  Called only when a streak of REDEMPTION_DAYS solid days completes, so
 *  this is a lump payment rather than a daily flow.
 *
 *  Only villagers the island has turned on can earn standing this way, and
 *  that asymmetry is the design rather than a shortcut. Nobody notices a
 *  well-regarded person having an ordinary day — their reputation moves on
 *  events, in cards. People very much notice the pariah pulling their
 *  weight. Letting everyone earn standing from work just re-inflated the
 *  island, which is the ratchet this whole system exists to remove.
 *
 *  It also had to stop demanding an exceptional day. Requiring output above
 *  a neutral one sounded right and reduced to needing a good sector,
 *  uncrowded, unstressed, with no feud on it: a disgraced villager cleared
 *  that bar on 11% of days and not one in 400 runs ever climbed back. */
export function earned(
  cast: readonly Villager[],
  rel: Relations,
  subject: Villager,
  saw: readonly VillagerId[],
  ratio: number
): Earned[] {
  const here = standing(cast, rel, subject.id);
  if (here >= DIMINISHED || ratio <= 0) return [];
  // Scaled by how far down they already are: nothing much at -5, a real
  // ladder at -35. Applied flat across the whole range below zero it
  // caught villagers on the way down and disgrace stopped happening at
  // all, falling from 26% of runs to 3%. The fall should stay easy. It is
  // the bottom that needs a way out of it.
  const depth = Math.min(1, (DIMINISHED - here) / Math.abs(DISGRACED));
  const push = (1 + REDEMPTION * (subject.shame / 100)) * (0.35 + 0.65 * depth);
  const out: Earned[] = [];
  for (const w of cast) {
    if (w.id === subject.id) continue;
    const present = saw.includes(w.id) ? 1 : HEARSAY;
    const gain = RESPECT_RATE * Math.min(1.4, ratio) * push * present;
    if (gain > 0.3) out.push({ subject: subject.id, witness: w.id, gain });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Acclaim: the mirror of humiliation.
 *
 * One principle, and it is what separates being well liked from being
 * impressive: standing is earned by COST BORNE FOR OTHERS. Walking
 * through the night for someone who is ill, sitting between two people
 * who are not speaking, covering a shift that was not yours, giving up
 * the cabana — these are acclaim. Pulling off a public stunt is not; the
 * spectacle card pays its winner in respect directly, and less of it,
 * because the island can be impressed by someone it does not love.
 *
 * Deliberately event-driven, like humiliation, and not a daily flow.
 * Letting every villager earn standing from an ordinary good day was
 * tried during the redemption work and simply re-inflated the island,
 * which is the ratchet this whole system exists to remove.
 * ------------------------------------------------------------------ */

/** Slightly under HUMILIATION_RATE. It is easier to lose the island's
 *  good opinion than to earn it, which is both true and the only way the
 *  bottom of the scale stays reachable. */
export const ACCLAIM_RATE = 30;
/** How much of the credit someone who dislikes you withholds. The mirror
 *  of GRACE: a friend is kind about your failure, an enemy is grudging
 *  about your kindness. */
export const SPITE = 0.55;

export interface Acclaim { subject: VillagerId; witness: VillagerId; gain: number }

/** Pure. `severity` is 0..1 and belongs to the card: how much it cost them. */
export function acclaim(
  cast: readonly Villager[],
  rel: Relations,
  subject: VillagerId,
  saw: readonly VillagerId[],
  severity: number
): Acclaim[] {
  const out: Acclaim[] = [];
  const here = standing(cast, rel, subject);
  // Same diminishing shape as everything else that climbs in this game:
  // becoming well liked is quick, becoming cherished is not.
  const headroom = (1 - Math.max(0, here) / 115) ** 1.3;
  for (const w of cast) {
    if (w.id === subject) continue;
    const spite = Math.max(0, -rel.get(w.id, subject).affinity) / 100;
    const present = saw.includes(w.id) ? 1 : HEARSAY;
    const gain = ACCLAIM_RATE * severity * present * headroom * (1 - SPITE * spite);
    if (gain > 0.4) out.push({ subject, witness: w.id, gain });
  }
  return out;
}
