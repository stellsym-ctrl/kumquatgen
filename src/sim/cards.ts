import { ago, forHowLong, bondPhrase } from './words.ts';
import type { Villager, VillagerId } from './villager.ts';
import type { Relations } from './relations.ts';
import type { Memory } from './memory.ts';
import type { Rng } from '../core/rng.ts';
import { latest } from './memory.ts';
import { pick } from '../core/rng.ts';
import { plural } from './template.ts';
import { HOSTILE } from './relations.ts';
import { FRIEND } from './chronicle.ts';
import { spark } from './traits.ts';
import type { World, WorldOp } from './world.ts';
import type { Threads, ThreadOp } from './threads.ts';
import { DISGRACED, WELL_LIKED } from './standing.ts';
import type { Pending } from './setup.ts';
import type { Assignment } from './sectors.ts';

/* ------------------------------------------------------------------ *
 * A card is DATA, never prose with side effects. Effects are declared
 * up front so the UI can show the player a forecast before they commit
 * — the difference between "I misjudged that" and "this game is random".
 * ------------------------------------------------------------------ */

export type CardKind = 'labour' | 'vanity' | 'cleanse' | 'mediation' | 'grudge' | 'sickness' | 'spectacle' | 'exposure' | 'vanishing' | 'missing' | 'seclusion' | 'newcomer' | 'returning' | 'knife' | 'reckoning' | 'procreate' | 'orphan' | 'favour' | 'ultimatum' | 'storm' | 'confession' | 'foundout' | 'payback' | 'yes' | 'promise' | 'basket' | 'dinner' | 'credit' | 'campaign' | 'blanket';

/** A card scheduled by an earlier choice (D62): the storyline continues
 *  on a later day with the same people. Generators that answer one read
 *  it with `c.due(kind)` and build from its roles instead of casting. */
export interface FollowUp {
  kind: CardKind;
  /** The first day it may be dealt. It lapses three days after. */
  due: number;
  roles: Record<string, VillagerId>;
  slots?: Record<string, string>;
  /** Where it came from, for the prompt: "two days ago, when…". */
  from: { kind: CardKind; option: string; day: number };
}

export interface Effect {
  from: VillagerId;      // who changes their mind
  to: VillagerId;        // about whom
  affinity: number;
  respect: number;
}

/** A memory the option plants. `decay` is filled by the director from the
 *  holder's axes — volatile people forget, loyal people never do. */
export type PlantedMemory = Omit<Memory, 'decay'>;

export interface Option {
  id: string;
  label: string;
  effects: Effect[];
  rations: number;
  stress: Array<[VillagerId, number]>;
  memory: PlantedMemory | null;
  /** A second memory, usually the grateful counterpart to the grievance.
   *  Favours need a positive trace or they drift away within days. */
  alsoMemory?: PlantedMemory | null;
  /** Any further memories, for scenes where one event means different
   *  things to several people (D65). */
  moreMemories?: PlantedMemory[];
  /** Changes to the world this option makes: a structure raised, a
   *  condition begun. Applied by the director, read by generators. */
  world?: WorldOp[];
  /** Story arcs this option opens, closes or updates. */
  thread?: ThreadOp[];
  /** Villagers who do not farm today. Costs food through lost yield rather
   *  than a flat number, so the loss is legible and self-consistent. */
  offWork?: VillagerId[];
  /** Set by the medicine trek when it actually succeeds. The director reads
   *  this rather than inferring recovery from the effects. */
  cures?: boolean;
  /** Somebody does not survive this. The director ends the run. */
  kills?: VillagerId | null;
  /** A child taken in, or left to the island. `by: null` means nobody
   *  volunteered, which raises the child's own tension. */
  adopts?: { child: VillagerId; by: VillagerId | null } | null;
  /** A child, from these two. The director builds them, because inheritance
   *  needs the trait table and a stream of its own. */
  born?: [VillagerId, VillagerId] | null;
  /** A stranger joins the island. The director materialises them, because a
   *  card cannot add a villager — but the villager is seed-derived, so the
   *  card above already knows exactly who is arriving. */
  arrival?: 'warm' | 'wary' | null;
  /** Something went wrong in public. The director works out who saw it from
   *  the morning assignment and takes the standing off all of them at once —
   *  a card cannot name its own witnesses, because where people are standing
   *  is not decided until the morning. */
  humiliates?: { subject: VillagerId; severity: number } | null;
  /** Someone bore a cost for everybody else. Mirrors `humiliates`, and the
   *  director works out who saw it the same way. `severity` is how much it
   *  cost them, not how impressive it looked. */
  acclaims?: { subject: VillagerId; severity: number } | null;
  /** Sent to The Void. Goes through `canExile`, so a card can never take the
   *  island below its working minimum; if the gate has closed since the
   *  card was dealt, nothing happens. */
  exiles?: VillagerId | null;
  /** A remembered debt changes hands. `grievance` turns the debtor's
   *  gratitude into the creditor's grudge — same event, same day it is
   *  quoted from, opposite sign. `paid` simply settles it. */
  flips?: { holder: VillagerId; about: VillagerId; kind: string; to: 'grievance' | 'paid' } | null;
  /** Overrides the default `<kind>.<option id>` chat key when the same
   *  choice can succeed or fail. */
  threadKey?: string;
  /** Extra slots the thread may use, beyond the roles. */
  slots?: Record<string, string>;
  /** One line for the day log and the evening report. */
  outcome: string;
  /** A later card this choice sets up (D62). */
  followUp?: { kind: CardKind; inDays: number; roles: Record<string, VillagerId>; slots?: Record<string, string> } | null;
}

export interface Card {
  kind: CardKind;
  kicker: string;
  title: string;
  prompt: string;
  cast: VillagerId[];
  /** Named parts the evening report writes dialogue for. */
  roles: Record<string, VillagerId>;
  /** Extra slots the thread may use, beyond the roles. */
  slots?: Record<string, string>;
  /** Two or three. Three exists because some decisions are about HOW MUCH,
   *  not which of two things: sending nobody, sending whoever is willing, or
   *  sending the whole island after a missing villager are three different
   *  answers and the middle one is the interesting one. Anything beyond
   *  three belongs on an allocation screen, not in a card. */
  options: Option[];
}

export interface Ctx {
  day: number;
  rng: Rng;
  /** Everyone in camp. This is the default on purpose: a card is a
   *  situation that happens IN the camp, so a villager who has gone missing
   *  or walked out cannot be in one. Filtering only inside the casting
   *  selectors was not enough — generators build their supporting casts
   *  straight off this list, and an absent villager still turned up in 12
   *  of 40 cards. */
  cast: Villager[];
  /** Everyone on the island, present or not. For anything that is about the
   *  whole roster rather than about today: standing, lineage, the arcs. */
  roster: Villager[];
  rel: Relations;
  memories: Memory[];
  rations: number;
  sickId: VillagerId | null;
  /** What has been built and what is currently in effect. */
  world: World;
  /** Who is working where today. Villagers sharing ground are more likely
   *  to be cast together, which closes the loop: put two people in the same
   *  field, they fight, the feud deepens, the harvest suffers. */
  assignment: Assignment;
  /** Villagers featured in the last few cards — damped so the same two
   *  people are not the subject of every situation on the island. */
  recentCast: VillagerId[];
  /** Who the last card of THIS kind was about. Casting prefers someone
   *  else, so the same two people do not get the same question (D62). */
  avoid: VillagerId[];
  /** A follow-up of this kind that is due today and whose people are all
   *  in camp, if there is one. Pure: safe inside weight(). */
  due(kind: CardKind): FollowUp | undefined;
  /** Unfinished stories: who has gone missing, hidden a knife, walked out. */
  threads: Threads;
  /** The stranger about to arrive, if one is. Pure and seed-derived. */
  pending(): Pending;
  /** Couples who have held long enough to count. */
  settled(): { a: VillagerId; b: VillagerId; since: number }[];
  /** Children whose parents are not both in camp any more. */
  orphans(): Villager[];
  /** Villagers who are not in camp, so cannot be cast in a situation that
   *  happens in it. Derived from the threads. */
  away: readonly VillagerId[];
  by(id: VillagerId): Villager;
}

export interface Generator {
  kind: CardKind;
  /** First and last day this card may be dealt (D62). Story stages: an
   *  early-game setup sets `until`, a late-game reckoning sets `from`. */
  from?: number;
  until?: number;
  /** 0 means not applicable today. Higher competes harder. */
  weight(c: Ctx): number;
  build(c: Ctx): Card;
}

/* ------------------------- tuning constants ------------------------ *
 * One-off shocks only. Day-to-day food comes from production in
 * economy.ts — if you find yourself raising these to keep the island
 * alive, the problem is yield or stress, not the cards.
 * Measured with: npx tsx tools/economy.ts
 * ------------------------------------------------------------------ */
export const COST = {
  labourApprove: 4,    // the worker covers both fields
  labourDeny: 1,
  vanityApprove: -15,  // the single biggest discretionary drain
  vanityDeny: 0,
  cleanseAllow: -6,
  cleanseRation: 0,
  mediationLeave: -2,  // a halted sector also loses yield in economy.ts
  grudgeDrop: 2,
  grudgeRun: 0,
  // A real gamble needs a real upside. These were -2 / -4 against a 0 for
  // refusing, which made letting it happen strictly dominated: a player
  // protecting the stockpile suppressed every spectacle and the card never
  // once humiliated anybody.
  spectacleWin: 7,
  spectacleFail: -6,
  spectacleStop: 0,
  exposureSay: 0,
  exposureHush: 0,
  sicknessSend: -4,    // the trek party is offWork, which is the real cost
  sicknessWait: 2
} as const;

/* ---------------------------- selectors --------------------------- */

const SHARPNESS = 5;        // higher = more predictable casting
const RECENCY_DAMP = 0.6;   // mild fatigue; 0.3 made the engine flee whoever it just used
/** Counterpart weighting lives in one exponent so the two terms are
 *  comparable. Trait fit used to span ~3000x on its own, which made any
 *  additive history bonus pure noise. */
const FIT_WEIGHT = 2.0;     // trait fit is a nudge for counterparts
const HISTORY_WEIGHT = 4.5; // history is the stronger pull
const PROXIMITY_WEIGHT = 1.6; // sharing a sector today
/** Somebody this kind of card was last about (D62). */
const AVOID_DAMP = 0.1;

/** Weighted pick over the cast. The best-fitting villager is the most likely
 *  one, not the certain one — argmax selectors make a systemic game feel tiny.
 *  Uses the seeded rng, so casting stays deterministic for a given seed. */
function roulette(c: Ctx, score: (v: Villager) => number, not: VillagerId[] = []): Villager {
  const pool = c.cast
    // Somebody who is not in camp cannot be the subject of something that
    // happens in it. The one exception is a card built BY their own thread,
    // which names them directly rather than going through a selector.
    .filter(v => !c.away.includes(v.id))
    .filter(v => !not.includes(v.id))
    .map(v => {
      const seen = c.recentCast.filter(id => id === v.id).length;
      return { v, w: Math.exp(SHARPNESS * score(v)) * Math.pow(RECENCY_DAMP, seen) * (c.avoid.includes(v.id) ? AVOID_DAMP : 1) };
    });
  const total = pool.reduce((n, x) => n + x.w, 0);
  if (!(total > 0)) return pool[0]?.v ?? c.cast[0]!;
  let roll = c.rng() * total;
  return (pool.find(x => (roll -= x.w) <= 0) ?? pool[pool.length - 1]!).v;
}

const highest = (c: Ctx, f: (v: Villager) => number, not: VillagerId[] = []) =>
  roulette(c, f, not);

/** How tangled up two villagers already are: shared memories, and how far
 *  their mutual affinity has fallen. 0 = strangers, 1 = a running feud. */
/** Ramps to 1 by `peak`, holds, then fades to 0 by `spent + taper`. */
function window(x: number, peak: number, spent: number, taper: number): number {
  const up = Math.min(1, Math.max(0, x) / peak);
  const down = Math.max(0, (x - spent) / taper);
  return up * (1 - Math.min(1, down));
}

export function entanglement(c: Ctx, a: Villager, b: Villager): number {
  const shared = c.memories.filter(m =>
    (m.holder === a.id && m.about === b.id) || (m.holder === b.id && m.about === a.id)).length;
  const mutual = Math.min(c.rel.get(a.id, b.id).affinity, c.rel.get(b.id, a.id).affinity);
  const byMemory = Math.min(1, shared / 3);
  // Either sign. Positive affinity used to count for nothing here, which
  // meant the casting system treated two soulmates as strangers: cards
  // landed on a bonded pair 1.8% of the time, so the most interesting
  // relationship on the island was the one the game never wrote about,
  // and nothing could ever go wrong between them. Warmth has to be a
  // little stronger than resentment to pull as hard — this is still a
  // game about people falling out.
  // Both ends taper. A pair at -90 has no story left in them: there is
  // nothing to repair, nothing to escalate, and nobody is surprised. But
  // this used to saturate at -60 and stay maxed all the way to the clamp,
  // so the island's deadest pair was permanently its most castable one and
  // cards kept hammering it at -0.79 affinity per edge-day. Over twenty
  // days that is what filled the floor: a fifth of all pairs ending between
  // -100 and -80, five at once, depth gap collapsed to 15.
  //
  // Past the point of no return, the game should look elsewhere for a
  // story. That is what leaves room for a second feud to be distinct from
  // the first instead of joining it at the bottom.
  const byAffinity = mutual < 0
    ? window(-mutual, 60, 78, 24)
    : Math.min(1, mutual / 85);
  return Math.min(1, 0.55 * byMemory + 0.7 * byAffinity);
}

/** Pick the OTHER party in a two-hander.
 *
 *  Anchor roles were already concentrated — the lowest-effort villager really
 *  does ask for cover every time. Counterparts were not, so a different person
 *  covered each time and no pair ever accumulated: damage scattered across
 *  thirty edges and the island ended with four shallow feuds instead of one
 *  real one. Pulling the counterpart toward existing history is what turns
 *  scattered slights into a story. */
function counterpart(
  c: Ctx, anchor: Villager, score: (v: Villager) => number, not: VillagerId[] = []
): Villager {
  const pool = c.cast.filter(v => v.id !== anchor.id && !not.includes(v.id));
  if (!pool.length) return c.cast.find(v => v.id !== anchor.id) ?? anchor;
  const weights = pool.map(v => {
    const together = c.assignment[v.id] === c.assignment[anchor.id] ? 1 : 0;
    return (c.avoid.includes(v.id) ? AVOID_DAMP : 1) * Math.exp(
      FIT_WEIGHT * score(v) +
      HISTORY_WEIGHT * entanglement(c, anchor, v) +
      PROXIMITY_WEIGHT * together);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = c.rng() * total;
  for (let i = 0; i < pool.length; i++) if ((roll -= weights[i]!) <= 0) return pool[i]!;
  return pool[pool.length - 1]!;
}
const lowest = (c: Ctx, f: (v: Villager) => number, not: VillagerId[] = []) =>
  roulette(c, v => -f(v), not);

/** Pure: the worst affinity on the island, with no random draw. Used by
 *  weight(), which must not touch the stream. */
export function worstScore(c: Ctx): number {
  let worst = 0;
  for (const a of c.cast) for (const b of c.cast)
    if (a !== b) worst = Math.min(worst, c.rel.get(a.id, b.id).affinity);
  return worst;
}

/** Pure: the highest value of `score` across the cast. */
export const peak = (c: Ctx, score: (v: Villager) => number): number =>
  Math.max(...c.cast.map(score));

/** Accumulated grievance between a pair, both directions, unclamped. */
export function grievanceBetween(c: Ctx, a: Villager, b: Villager): number {
  return c.memories
    .filter(m => (m.holder === a.id && m.about === b.id) || (m.holder === b.id && m.about === a.id))
    .reduce((n, m) => n + (m.weight < 0 ? -m.weight : 0), 0);
}

export function worstPair(c: Ctx): { a: Villager; b: Villager; score: number } {
  const pairs: Array<{ a: Villager; b: Villager; score: number; weight: number }> = [];
  for (const a of c.cast) for (const b of c.cast) {
    if (a === b) continue;
    pairs.push({
      a, b,
      score: c.rel.get(a.id, b.id).affinity,
      weight: grievanceBetween(c, a, b)
    });
  }
  // Ranked by history, not by how far the clamp let affinity fall. Among the
  // island's hostile pairs the affinity gap between worst and third-worst is
  // 13 points while the grievance gap is 140, so sorting on affinity sent
  // the mediator to fix a pair that merely had a low number rather than the
  // pair the island is actually about — the two agreed only 52% of the time.
  pairs.sort((x, y) => y.weight - x.weight || x.score - y.score);
  // Pick among the three worst so a long-running feud is not the only story.
  const top = pairs.slice(0, 3);
  return top[Math.floor(c.rng() * top.length)] ?? pairs[0]!;
}

/** A memory is only a grudge once it has survived a night. */
const ripeMemories = (c: Ctx) => c.memories.filter(m => m.day < c.day && m.weight < -4);

/** Phrases memories resolve to. A memory is useless if it cannot be said
 *  out loud later — this map is what turns a number into a grievance. */
export const MEMORY_PHRASE: Record<string, string> = {
  covered: 'covering that shift',
  teamwork: 'the harvest',
  trek: 'the walk',
  kumquats: 'the kumquats',
  shift: 'the extra shift',
  cabana: 'the cabana',
  mediation: 'that conversation',
  refusal: 'who did not go',
  sidelined: 'what happened with the two of them',
  overlooked: 'being forgotten about',
  humiliation: 'the day they would rather not discuss',
  owed: 'the whole business',
  exposed: 'what got said out loud',
  spared: 'what did not get said',
  stopped: 'being talked out of it',
  applause: 'the attempt',
  rescue: 'who came looking',
  nobodycame: 'the days nobody came',
  called: 'that night in the trees',
  walkedout: 'the day they left',
  talkedround: 'being talked into staying',
  turnedaway: 'the vote',
  tookmeback: 'the vote',
  sentaway: 'being sent away',
  theknife: 'the knife',
  refused: 'what they were told they could not have',
  tookmein: 'who took them in',
  ultimatum: 'the ultimatum',
  turnedon: 'what got said at dinner',
  stoodby: 'being stood up for',
  repaid: 'the favour returned',
  used: 'being taken for granted',
  keptword: 'the promise, kept',
  brokenword: 'the promise',
  accused: 'being accused over the basket',
  basket: 'the basket behind the stove',
  dinner: 'the dinner',
  credit: 'the toast',
  neutral: 'refusing to take a side',
  abandoned: 'being dropped for someone else',
  hearing: 'the hearing by the fire',
  storm: 'the night of the storm',
  thecove: 'the cove',
  lied: 'the lie about the cove'
};

const nameOf = (c: Ctx, id: VillagerId) => c.by(id).name;

/** Pure read of standing from a card context — weight() must not draw. */
const standingOf = (c: Ctx, id: VillagerId): number => {
  // The whole roster: the island's opinion of somebody does not reset
  // because they are not standing in front of it today.
  const others = c.roster.filter(v => v.id !== id);
  return others.reduce((n, o) => n + c.rel.get(o.id, id).respect, 0) / Math.max(1, others.length);
};

/* --------------------------- generators --------------------------- */

/** The favour comes due (D62): a follow-up to "Cover my shift". Two days
 *  after somebody worked a double so somebody else could rest, it is the
 *  other way round. The first card in the game that is a consequence of a
 *  specific earlier choice rather than a reading of the general state,
 *  and the pattern every payback storyline follows. */
/** The story between two people, from the Burn Book, in the order it
 *  happened (D62): "It started with the cabana, 9 days ago. Since then: the
 *  kumquats, and what got said at dinner." Lets a prompt be about THIS
 *  pair instead of any pair. Text only, no rng; empty when they have no
 *  history worth telling. */
export function pairHistory(c: Ctx, a: Villager, b: Villager, said?: string): string {
  const shared = c.memories
    .filter(m => ((m.holder === a.id && m.about === b.id) || (m.holder === b.id && m.about === a.id)) && Math.abs(m.weight) > 6)
    .sort((x, y) => (x.since ?? x.day) - (y.since ?? y.day));
  const phrases: string[] = [];
  for (const m of shared) { const p = MEMORY_PHRASE[m.kind] ?? 'something'; if (!phrases.includes(p)) phrases.push(p); }
  if (!phrases.length) return '';
  const first = shared[0]!, rest = phrases.slice(1).filter(p => p !== said).slice(0, 2);
  return `It started with ${phrases[0]}, ${ago(first.since ?? first.day, c.day)}.`
    + (rest.length ? ` Since then: ${rest.join(', and ')}.` : '');
}

/** How quick-tempered a worker must be to call a covered shift in. */
export const PAYBACK_TEMPER = 0;
const payback: Generator = {
  kind: 'payback',
  weight: c => (c.due('payback') ? 14 : 0),
  build(c) {
    const f = c.due('payback')!;
    const owes = c.by(f.roles.slacker!), owed = c.by(f.roles.worker!);
    return {
      kind: 'payback',
      kicker: `Favour · from ${ago(f.from.day, c.day)}`,
      title: 'Your turn',
      prompt: `${ago(f.from.day, c.day).replace(/^./, x => x.toUpperCase())}, ${owed.name} worked a double so ${owes.name} could rest. Today ${owed.name} is the one who cannot lift a basket, and is looking straight at ${owes.name}.`,
      cast: [owes.id, owed.id],
      roles: { slacker: owes.id, worker: owed.id },
      options: [
        {
          id: 'repay',
          label: `${owes.name} returns the favour`,
          effects: [
            { from: owed.id, to: owes.id, affinity: 6, respect: 10 },
            // Paying a debt is not the same as being glad to.
            { from: owes.id, to: owed.id, affinity: -8, respect: 2 }
          ],
          // The one who rested is the worse worker, and it shows in the baskets.
          rations: -4,
          offWork: [owed.id],
          stress: [[owes.id, 22], [owed.id, -28]],
          acclaims: { subject: owes.id, severity: 0.3 },
          // Not a flip to 'paid': a returned shift squares today, not the
          // whole account. The original debt can still be called in later,
          // which is what keeps the favour arc alive (measured: settling it
          // here cut the arc from 35% of skilled runs to 24%).
          memory: { day: c.day, holder: owed.id, about: owes.id, kind: 'repaid', weight: 12 },
          alsoMemory: { day: c.day, holder: owes.id, about: owed.id, kind: 'shift', weight: -8 },
          outcome: `${owes.name} took both shifts. ${owed.name} slept until noon.`
        },
        {
          id: 'dodge',
          label: `${owes.name} has other plans`,
          effects: [
            { from: owed.id, to: owes.id, affinity: -20, respect: -14 }
          ],
          rations: 0,
          stress: [[owed.id, 16]],
          flips: { holder: owes.id, about: owed.id, kind: 'covered', to: 'grievance' },
          memory: null,
          outcome: `${owes.name} had other plans. ${owed.name} worked anyway, and has started keeping count.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * Four arcs from the storyline review (D65). Each is built from what
 * the island has actually done — a real debt, a real friendship, a real
 * day's work — so the same card means something different on every
 * island, and every option costs somebody something.
 * ------------------------------------------------------------------ */

/** Memories that mean somebody bore a cost for the holder. */
const COST_KINDS = ['covered', 'mediation', 'trek', 'rescue', 'stoodby', 'tookmein'];
/** How a load reads in a sentence about the one who carried it. */
const LOAD_VERB: Record<string, (who: string) => string> = {
  covered: who => `covered a shift for ${who}`,
  mediation: who => `talked ${who} down`,
  trek: who => `walked all night for ${who}`,
  rescue: who => `went looking for ${who}`,
  stoodby: who => `stood up for ${who}`,
  tookmein: who => `took ${who} in`
};
const listing = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/** Stress and loads it takes for the island's helper to stop (measured:
 *  fires on 54% of skilled islands and 15% of careless ones — a good
 *  player leans on the dependable villager, which is the story). */
export const YES_STRESS = 50;
export const YES_LOADS = 3;

/** Pure: the villager carrying the most for others this week, if they are
 *  worn through. Safe in weight(). */
function leanedOn(c: Ctx): { v: Villager; loads: Memory[] } | null {
  if (c.cast.length < 4) return null;
  let best: { v: Villager; loads: Memory[] } | null = null;
  for (const v of c.cast) {
    if (v.stress < YES_STRESS || c.world.has('saidno', v.id)) continue;
    const loads = c.memories.filter(m => m.about === v.id && m.weight > 4 && COST_KINDS.includes(m.kind)
      && (m.since ?? m.day) >= c.day - 6 && c.cast.some(o => o.id === m.holder));
    if (loads.length < YES_LOADS) continue;
    if (!best || loads.length > best.loads.length || (loads.length === best.loads.length && v.id < best.v.id)) best = { v, loads };
  }
  return best;
}

/** The Person Who Always Says Yes. */
const yes: Generator = {
  kind: 'yes',
  weight: c => (leanedOn(c) ? 20 : 0),
  build(c) {
    const { v: helper, loads } = leanedOn(c)!;
    const latest = [...loads].sort((a, b) => (b.since ?? b.day) - (a.since ?? a.day))[0]!;
    const asker = c.by(latest.holder);
    const taker = lowest(c, v => v.axes.effort, [helper.id, asker.id]);
    const second = lowest(c, v => v.axes.effort, [helper.id, asker.id, taker.id]);
    // One phrase per kind of load, naming everyone it was for: "talked
    // Otto and Bea down", not "talked Otto down and talked Bea down".
    const byKind = new Map<string, string[]>();
    for (const m of loads) {
      const names = byKind.get(m.kind) ?? byKind.set(m.kind, []).get(m.kind)!;
      if (!names.includes(c.by(m.holder).name)) names.push(c.by(m.holder).name);
    }
    const done = [...byKind].map(([k, names]) => (LOAD_VERB[k] ?? (w => `helped ${w}`))(listing(names)));
    const others = c.cast.filter(v => v.id !== helper.id);
    const saidNo: WorldOp[] = [{ op: 'build', kind: 'saidno', owner: helper.id }];
    return {
      kind: 'yes',
      kicker: 'The camp · the one who always says yes',
      title: 'Ask someone else',
      prompt: `In six days ${helper.name} has ${listing(done.slice(0, 3))}. This morning ${asker.name} asked for one more favour, and ${helper.name} put the tools down and walked off without answering.`,
      cast: [helper.id, asker.id, taker.id],
      roles: { helper: helper.id, asker: asker.id, taker: taker.id },
      options: [
        {
          id: 'rest',
          label: `Give ${helper.name} the day`,
          // Everyone finds out what one person was holding up.
          effects: others.map(o => ({ from: o.id, to: helper.id, affinity: 3, respect: 6 })),
          rations: 0,
          offWork: [helper.id],
          stress: [[helper.id, -40], ...others.map(o => [o.id, 6] as [VillagerId, number])],
          world: saidNo,
          memory: null,
          outcome: `${helper.name} slept in the shade all day. Everyone else found out what ${helper.name} had been doing all week.`
        },
        {
          id: 'share',
          label: 'Split the work between the others',
          effects: [
            { from: taker.id, to: helper.id, affinity: -8, respect: 2 },
            { from: second.id, to: helper.id, affinity: -4, respect: 2 },
            { from: helper.id, to: taker.id, affinity: 4, respect: 4 }
          ],
          rations: 0,
          stress: [[helper.id, -20], [taker.id, 16], [second.id, 10]],
          world: saidNo,
          memory: { day: c.day, holder: taker.id, about: helper.id, kind: 'shift', weight: -10 },
          outcome: `${taker.name} and ${second.name} split the work ${helper.name} had been doing, and said so, loudly.`
        },
        {
          id: 'insist',
          label: `Ask ${helper.name} to finish the shift`,
          effects: [
            { from: helper.id, to: asker.id, affinity: -18, respect: -8 }
          ],
          rations: 0,
          stress: [[helper.id, 22]],
          world: saidNo,
          memory: { day: c.day, holder: helper.id, about: asker.id, kind: 'used', weight: -24 },
          outcome: `${helper.name} finished the shift. ${helper.name} has not said a word to ${asker.name} since.`
        }
      ]
    };
  }
};

/** Pure: the closest pair of friends who have not promised anything yet. */
function promisePair(c: Ctx): { a: Villager; p: Villager } | null {
  if (c.world.has('promise', 'island') || c.cast.length < 4) return null;
  let best: { a: Villager; p: Villager; w: number } | null = null;
  for (const x of c.cast) for (const y of c.cast) {
    if (x.id >= y.id) continue;
    const w = Math.min(c.rel.get(x.id, y.id).affinity, c.rel.get(y.id, x.id).affinity);
    if (w < 30 || (best && w <= best.w)) continue;
    // The one who needs to hear it asks.
    const [a, p] = x.axes.attention >= y.axes.attention ? [x, y] : [y, x];
    best = { a, p, w };
  }
  return best ? { a: best.a, p: best.p } : null;
}

/** A promise is kept only by somebody still this fond of the one they
 *  promised, and not this worn out (D65). Measured over 500 islands: kept
 *  four times in five under the skilled stand-in, broken the fifth. */
export const VOW_WARMTH = 30;
export const VOW_STRESS = 60;

/** You Said You'd Walk, act one: the promise. Act two is the sickness
 *  card, which reads the thread this opens. */
const promise: Generator = {
  kind: 'promise',
  from: 3, until: 6,
  weight: c => (promisePair(c) ? 1 : 0),
  build(c) {
    const { a, p } = promisePair(c)!;
    const w = counterpart(c, a, v => v.axes.attention, [p.id]);
    const once: WorldOp[] = [{ op: 'build', kind: 'promise', owner: 'island' }];
    const open = (pub: boolean): ThreadOp[] => [{ op: 'open', kind: 'promise', subject: a.id, state: { to: p.id, pub, day: c.day } }];
    return {
      kind: 'promise',
      kicker: 'The ridge · after a bad night',
      title: `"If it's me, you'll come, right?"`,
      prompt: `After a bad night up by the ridge, ${a.name} asked ${p.name} straight out: if ${a.name} ever goes missing, or falls sick, will ${p.name} come? ${p.name} said yes before the question was finished. ${w.name} heard all of it.`,
      cast: [a.id, p.id, w.id],
      roles: { asker: a.id, promiser: p.id, other: w.id },
      options: [
        {
          id: 'public',
          label: 'Have them say it in front of everyone',
          effects: [
            { from: a.id, to: p.id, affinity: 6, respect: 6 },
            { from: p.id, to: a.id, affinity: 4, respect: 2 }
          ],
          rations: 0, stress: [], memory: null,
          world: once, thread: open(true),
          outcome: `${p.name} said it again at dinner, so everyone heard: wherever ${a.name} is, ${p.name} will come.`
        },
        {
          id: 'private',
          label: 'Leave it between the two of them',
          effects: [
            { from: a.id, to: p.id, affinity: 9, respect: 3 },
            { from: p.id, to: a.id, affinity: 7, respect: 2 }
          ],
          rations: 0, stress: [], memory: null,
          world: once, thread: open(false),
          outcome: `It stayed between ${a.name} and ${p.name}. ${w.name} pretended not to have heard.`
        },
        {
          id: 'caution',
          label: 'Nobody can promise that',
          effects: [
            { from: a.id, to: p.id, affinity: -5, respect: 0 },
            { from: p.id, to: a.id, affinity: 0, respect: 3 }
          ],
          rations: 0, stress: [[a.id, 6]], memory: null,
          world: once,
          outcome: `Nobody promised anything. ${a.name} noticed how fast ${p.name} agreed to that.`
        }
      ]
    };
  }
};

/** Pure: a real debt of gratitude, and somebody who would make a scene. */
function basketFor(c: Ctx): { a: Villager; b: Villager; m: Memory; acc: Villager } | null {
  if (c.day < 4 || c.rations < 40 || c.cast.length < 4 || c.world.has('basket', 'island')) return null;
  const debts = c.memories
    .filter(m => m.weight >= 12 && COST_KINDS.includes(m.kind) && c.cast.some(v => v.id === m.holder) && c.cast.some(v => v.id === m.about))
    .sort((x, y) => y.weight - x.weight || (x.holder < y.holder ? -1 : 1));
  const m = debts[0]; if (!m) return null;
  const a = c.by(m.holder), b = c.by(m.about);
  let acc: Villager | null = null, top = -Infinity;
  for (const v of c.cast) {
    if (v === a || v === b || c.rel.get(v.id, a.id).affinity > 15) continue;
    const s = v.axes.attention + v.axes.volatility;
    if (s > top) { top = s; acc = v; }
  }
  return acc ? { a, b, m, acc } : null;
}

/** The Basket Behind the Stove, act one. */
const basket: Generator = {
  kind: 'basket',
  from: 5, until: 11,
  weight: c => (basketFor(c) ? 1.2 : 0),
  build(c) {
    const { a, b, acc } = basketFor(c)!;
    const roles = { giver: a.id, thanked: b.id, accuser: acc.id };
    const once: WorldOp[] = [{ op: 'build', kind: 'basket', owner: 'island' }];
    const next = { kind: 'dinner' as CardKind, inDays: 1, roles };
    return {
      kind: 'basket',
      kicker: 'The camp · something behind the stove',
      title: 'Eight kumquats and a very bad explanation',
      prompt: `Eight kumquats have turned up in a basket behind the camp stove. ${acc.name} saw ${a.name} put them there and wants the whole camp to hear about it. ${a.name} admits it, and will not say why.`,
      cast: [acc.id, a.id, b.id],
      roles,
      options: [
        {
          id: 'confront',
          label: `Make ${a.name} explain in front of everyone`,
          effects: [
            { from: a.id, to: acc.id, affinity: -14, respect: -6 },
            { from: acc.id, to: a.id, affinity: -6, respect: -4 }
          ],
          rations: 0, stress: [[a.id, 14]],
          humiliates: { subject: a.id, severity: 0.4 },
          memory: { day: c.day, holder: a.id, about: acc.id, kind: 'accused', weight: -16 },
          world: once, followUp: next,
          outcome: `${a.name} explained nothing, in front of everyone. ${acc.name} looked pleased with that.`
        },
        {
          id: 'private',
          label: `Ask ${a.name} quietly`,
          effects: [
            { from: acc.id, to: a.id, affinity: -8, respect: -2 },
            { from: a.id, to: acc.id, affinity: -2, respect: 0 }
          ],
          rations: 0, stress: [],
          memory: { day: c.day, holder: acc.id, about: a.id, kind: 'basket', weight: -10 },
          world: once, followUp: next,
          outcome: `${a.name} told you, quietly. ${acc.name} saw the two of you talking and drew conclusions.`
        },
        {
          id: 'return',
          label: 'Put the basket back in the stores',
          effects: [
            { from: a.id, to: acc.id, affinity: -6, respect: -2 }
          ],
          rations: 0, stress: [[a.id, 14]],
          memory: { day: c.day, holder: acc.id, about: a.id, kind: 'basket', weight: -6 },
          world: once,
          outcome: `The kumquats went back into the stores. ${a.name} still has not said what they were for, and ${acc.name} has stopped asking out loud.`
        }
      ]
    };
  }
};

/** The Basket Behind the Stove, act two: what it was for. */
const dinner: Generator = {
  kind: 'dinner',
  weight: c => (c.due('dinner') ? 32 : 0),
  build(c) {
    const f = c.due('dinner')!;
    const a = c.by(f.roles.giver!), b = c.by(f.roles.thanked!), acc = c.by(f.roles.accuser!);
    const why = c.memories.filter(m => m.holder === a.id && m.about === b.id && COST_KINDS.includes(m.kind))
      .sort((x, y) => y.weight - x.weight)[0];
    const did = why ? (LOAD_VERB[why.kind] ?? (w => `helped ${w}`))(a.name) : `looked after ${a.name}`;
    return {
      kind: 'dinner',
      kicker: `The camp · the basket, ${ago(f.from.day, c.day)}`,
      title: 'A dinner nobody was supposed to know about',
      prompt: `${a.name} has finally explained the basket. ${b.name} ${did}${why ? `, ${ago(why.since ?? why.day, c.day)}` : ''}, and never once asked for anything back. ${a.name} wanted to say thank you properly, for once, without making a show of it. ${acc.name} points out that the island does not have food for private dinners.`,
      cast: [a.id, b.id, acc.id],
      roles: { giver: a.id, thanked: b.id, accuser: acc.id },
      options: [
        {
          id: 'allow',
          label: 'Let them have their dinner',
          effects: [
            { from: b.id, to: a.id, affinity: 18, respect: 8 },
            { from: a.id, to: b.id, affinity: 10, respect: 4 },
            { from: acc.id, to: a.id, affinity: -12, respect: -6 }
          ],
          rations: -8, stress: [[a.id, -10], [b.id, -14]],
          memory: { day: c.day, holder: b.id, about: a.id, kind: 'dinner', weight: 16 },
          alsoMemory: { day: c.day, holder: acc.id, about: a.id, kind: 'basket', weight: -14 },
          outcome: `${a.name} and ${b.name} ate by the water. ${acc.name} counted the stores, out loud, twice.`
        },
        {
          id: 'return',
          label: 'Put the food back',
          effects: [
            { from: b.id, to: a.id, affinity: 6, respect: 4 },
            { from: a.id, to: acc.id, affinity: -6, respect: -2 }
          ],
          rations: 0, stress: [[a.id, 14]],
          memory: null,
          outcome: `The kumquats went back in the stores. ${b.name} said it was the thought that counted, and meant it, mostly.`
        },
        {
          id: 'invite',
          label: `Make it dinner for three, with ${acc.name}`,
          effects: [
            { from: b.id, to: a.id, affinity: 8, respect: 4 },
            { from: acc.id, to: a.id, affinity: 10, respect: 4 },
            { from: a.id, to: acc.id, affinity: 4, respect: 2 }
          ],
          rations: -10, stress: [[a.id, 6]],
          memory: { day: c.day, holder: acc.id, about: a.id, kind: 'dinner', weight: 8 },
          outcome: `${acc.name} came. It was the most awkward dinner the island has had, and somehow the warmest.`
        }
      ]
    };
  }
};

/** Pure: two people who worked the same ground today, one who carried it
 *  and one who will want the credit. */
function creditPair(c: Ctx): { w: Villager; s: Villager } | null {
  if (c.day < 4) return null;
  let best: { w: Villager; s: Villager; gap: number } | null = null;
  for (const w of c.cast) for (const s of c.cast) {
    if (w === s || !c.assignment[w.id] || c.assignment[w.id] !== c.assignment[s.id]) continue;
    if (w.axes.effort < 0.35 || s.axes.attention < 0.2 || c.world.has('credit', s.id)) continue;
    const gap = w.axes.effort - s.axes.effort;
    if (gap < 0.3 || (best && gap <= best.gap)) continue;
    best = { w, s, gap };
  }
  return best ? { w: best.w, s: best.s } : null;
}

const WHERE: Record<string, string> = { fields: 'the fields', dock: 'the dock', beach: 'the beach', camp: 'the camp', ridge: 'the ridge' };
const AT: Record<string, string> = { fields: 'in', dock: 'at', beach: 'on', camp: 'in', ridge: 'on' };

/** Someone Else Got the Credit. */
const credit: Generator = {
  kind: 'credit',
  from: 5, until: 9,
  weight: c => (creditPair(c) ? 1.4 : 0),
  build(c) {
    const { w, s } = creditPair(c)!;
    const where = WHERE[c.assignment[w.id]!] ?? 'the fields';
    const once: WorldOp[] = [{ op: 'build', kind: 'credit', owner: s.id }];
    return {
      kind: 'credit',
      kicker: `The camp · after a long day ${AT[c.assignment[w.id]!] ?? 'in'} ${where}`,
      title: 'Whose harvest was it?',
      prompt: `${w.name} saved the harvest ${AT[c.assignment[w.id]!] ?? 'in'} ${where} today, mostly by refusing to stop. At dinner ${s.name} told the story of it in great detail, as if ${s.name} had been the one doing it. People clapped. ${w.name} did not.`,
      cast: [s.id, w.id],
      roles: { show: s.id, worker: w.id },
      options: [
        {
          id: 'expose',
          label: 'Say who really did it',
          effects: [
            { from: s.id, to: w.id, affinity: -14, respect: -2 },
            { from: w.id, to: s.id, affinity: -4, respect: -8 }
          ],
          rations: 0, stress: [[s.id, 12]],
          humiliates: { subject: s.id, severity: 0.5 },
          acclaims: { subject: w.id, severity: 0.5 },
          memory: { day: c.day, holder: s.id, about: w.id, kind: 'exposed', weight: -16 },
          world: once,
          outcome: `${w.name} got the credit in the end. ${s.name} got the silence that comes after.`
        },
        {
          id: 'let',
          label: 'Let the toast stand',
          effects: [
            { from: w.id, to: s.id, affinity: -18, respect: -10 }
          ],
          rations: 0, stress: [[w.id, 10]],
          acclaims: { subject: s.id, severity: 0.35 },
          memory: { day: c.day, holder: w.id, about: s.id, kind: 'credit', weight: -20 },
          world: once,
          outcome: `The toast stood. ${s.name} is a hero tonight, and ${w.name} knows exactly what kind.`
        },
        {
          id: 'private',
          label: `Ask ${s.name} to thank ${w.name} privately`,
          effects: [
            { from: s.id, to: w.id, affinity: 6, respect: 6 },
            { from: w.id, to: s.id, affinity: 3, respect: 0 }
          ],
          rations: 0, stress: [[s.id, 8]],
          memory: null,
          world: once,
          outcome: `${s.name} thanked ${w.name} quietly, by the water. Nobody else ever heard about it, which is what ${w.name} will remember.`
        }
      ]
    };
  }
};

/** Pure: an ultimatum given its three days, at least a day in, with time
 *  left — the window for The Vote Before the Vote (D68). */
function campaignFor(c: Ctx): { holder: Villager; target: Villager } | null {
  for (const t of c.threads.active('ultimatum')) {
    if (c.threads.age(t, c.day) < 1 || (t.deadline ?? Infinity) <= c.day || c.world.has('campaign', t.subject)) continue;
    const holder = c.cast.find(v => v.id === t.subject), target = c.cast.find(v => v.id === t.state.target);
    if (holder && target && c.cast.length >= 4) return { holder, target };
  }
  return null;
}

/** The Vote Before the Vote: the three days of an ultimatum, spent
 *  campaigning. The decision at the end is made by the island these days
 *  leave behind. */
const campaign: Generator = {
  kind: 'campaign',
  weight: c => (campaignFor(c) ? 22 : 0),
  build(c) {
    const { holder, target } = campaignFor(c)!;
    const neutral = highest(c, v => v.axes.loyalty - v.axes.volatility, [holder.id, target.id]);
    const swing = lowest(c, v => Math.abs(c.rel.get(v.id, holder.id).affinity - c.rel.get(v.id, target.id).affinity), [holder.id, target.id, neutral.id]);
    const once: WorldOp[] = [{ op: 'build', kind: 'campaign', owner: holder.id }];
    const lower = standingOf(c, holder.id) <= standingOf(c, target.id) ? holder : target;
    const higher = lower === holder ? target : holder;
    return {
      kind: 'campaign',
      kicker: `The camp · ${holder.name} or ${target.name}`,
      title: "Everyone says they're neutral",
      prompt: `Since the ultimatum, ${holder.name} and ${target.name} have both been asking people to pick a side. ${neutral.name} refuses to, and ${holder.name} has taken that personally. ${target.name} has offered to cover a shift for ${swing.name} tomorrow, which nobody thinks is a coincidence.`,
      cast: [holder.id, target.id, neutral.id, swing.id],
      roles: { holder: holder.id, target: target.id, neutral: neutral.id, swing: swing.id },
      options: [
        {
          id: 'forbid',
          label: 'No campaigning',
          effects: [
            { from: holder.id, to: target.id, affinity: -6, respect: 0 },
            { from: target.id, to: holder.id, affinity: -4, respect: 0 }
          ],
          rations: 0, stress: [[holder.id, 12], [target.id, 10]],
          memory: null, world: once,
          outcome: `Nobody campaigned, out loud. ${holder.name} and ${target.name} spent the day glaring instead.`
        },
        {
          id: 'allow',
          label: 'Let them talk to people',
          effects: [
            { from: swing.id, to: target.id, affinity: 12, respect: 4 },
            { from: swing.id, to: holder.id, affinity: -6, respect: -2 },
            { from: neutral.id, to: holder.id, affinity: -10, respect: -4 },
            { from: holder.id, to: neutral.id, affinity: -10, respect: -4 }
          ],
          rations: 0, stress: [[neutral.id, 10]],
          memory: { day: c.day, holder: holder.id, about: neutral.id, kind: 'neutral', weight: -12 },
          alsoMemory: { day: c.day, holder: swing.id, about: target.id, kind: 'covered', weight: 12 },
          world: once,
          outcome: `${swing.name} is leaning toward ${target.name} now. ${holder.name} has stopped speaking to ${neutral.name}.`
        },
        {
          id: 'hearing',
          label: 'Have it out in the open',
          effects: [
            { from: holder.id, to: target.id, affinity: -8, respect: -4 },
            { from: target.id, to: holder.id, affinity: -8, respect: -4 }
          ],
          rations: 0, stress: [[holder.id, 8], [target.id, 8]],
          humiliates: { subject: lower.id, severity: 0.4 },
          acclaims: { subject: higher.id, severity: 0.25 },
          memory: { day: c.day, holder: lower.id, about: higher.id, kind: 'hearing', weight: -14 },
          world: once,
          outcome: `It all came out by the fire. ${higher.name} came off better, and ${lower.name} knows it.`
        }
      ]
    };
  }
};

/** Pure: two people drawing close, and a friend of one of them left out. */
function blanketFor(c: Ctx): { a: Villager; b: Villager; f: Villager } | null {
  let best: { a: Villager; b: Villager; f: Villager; w: number } | null = null;
  for (const a of c.cast) for (const b of c.cast) {
    if (a.id >= b.id || c.world.has('blanket', a.id) || c.world.has('blanket', b.id)) continue;
    const w = Math.min(c.rel.get(a.id, b.id).affinity, c.rel.get(b.id, a.id).affinity);
    if (w < 45 || w >= 90 || (best && w <= best.w)) continue;
    const f = c.cast.filter(v => v !== a && v !== b)
      .map(v => ({ v, k: Math.max(c.rel.get(v.id, a.id).affinity, c.rel.get(v.id, b.id).affinity) }))
      .filter(x => x.k >= 30).sort((x, y) => y.k - x.k || (x.v.id < y.v.id ? -1 : 1))[0];
    if (f) best = { a, b, f: f.v, w };
  }
  return best;
}

/** The Wrong Blanket: the early, gossiped-about stage of an attraction,
 *  before the island's couple mechanics apply, and the friend it costs. */
const blanket: Generator = {
  kind: 'blanket',
  from: 5, until: 9,
  weight: c => (blanketFor(c) ? 1.6 : 0),
  build(c) {
    const { a: x, b: y, f } = blanketFor(c)!;
    // The friend's friend is the one they are losing.
    const [a, b] = c.rel.get(f.id, x.id).affinity >= c.rel.get(f.id, y.id).affinity ? [x, y] : [y, x];
    const mutual = Math.min(c.rel.get(a.id, b.id).affinity, c.rel.get(b.id, a.id).affinity);
    const once: WorldOp[] = [{ op: 'build', kind: 'blanket', owner: a.id }, { op: 'build', kind: 'blanket', owner: b.id }];
    return {
      kind: 'blanket',
      kicker: 'The camp · two nights running',
      title: 'The wrong blanket',
      prompt: `A blanket from the shelter ${a.name} sleeps in has turned up in the one ${b.name} sleeps in, two nights running. ${f.name}, who used to sit with ${a.name} every evening, has noticed. So has everyone else.`,
      cast: [a.id, b.id, f.id],
      roles: { a: a.id, b: b.id, friend: f.id },
      options: [
        {
          id: 'hush',
          label: 'Tell everyone to drop it',
          effects: [
            { from: a.id, to: b.id, affinity: 4, respect: 0 },
            { from: b.id, to: a.id, affinity: 4, respect: 0 },
            { from: f.id, to: a.id, affinity: -4, respect: 0 }
          ],
          rations: 0, stress: [[f.id, 8]],
          memory: null, world: once,
          outcome: `Nobody mentioned the blanket again, which made it the only thing anyone was thinking about.`
        },
        {
          id: 'let',
          label: 'Let the island talk',
          effects: [
            { from: a.id, to: b.id, affinity: 8, respect: 0 },
            { from: b.id, to: a.id, affinity: 8, respect: 0 },
            { from: f.id, to: a.id, affinity: -12, respect: -4 }
          ],
          rations: 0, stress: [[a.id, 6], [b.id, 6]],
          memory: { day: c.day, holder: f.id, about: a.id, kind: 'abandoned', weight: -14 },
          world: once,
          outcome: `By dinner the island had decided ${a.name} and ${b.name} were a thing. By breakfast they were a bit more of one. ${f.name} ate alone.`
        },
        {
          id: 'ask',
          label: 'Ask them about it',
          effects: mutual >= 60
            ? [{ from: a.id, to: b.id, affinity: 10, respect: 2 }, { from: b.id, to: a.id, affinity: 10, respect: 2 }, { from: f.id, to: a.id, affinity: 4, respect: 4 }]
            : [{ from: a.id, to: b.id, affinity: -6, respect: 0 }, { from: b.id, to: a.id, affinity: -6, respect: 0 }, { from: f.id, to: a.id, affinity: 2, respect: 2 }],
          rations: 0, stress: [[a.id, 10], [b.id, 10]],
          memory: null, world: once,
          threadKey: mutual >= 60 ? 'blanket.ask.yes' : 'blanket.ask.no',
          outcome: mutual >= 60
            ? `${a.name} and ${b.name} admitted it, sort of. ${f.name} was the first to say good, which was kind.`
            : `It was just a cold night, apparently. ${a.name} and ${b.name} have been very careful not to sit together since.`
        }
      ]
    };
  }
};

const labour: Generator = {
  kind: 'labour',
  weight: () => 10,
  build(c) {
    const slacker = lowest(c, v => v.axes.effort);
    const worker = counterpart(c, slacker, v => v.axes.effort);
    return {
      kind: 'labour',
      kicker: 'Favour · labour swap',
      title: 'Cover my shift',
      prompt: `${slacker.name} says they are at their absolute limit and wants ${worker.name} to take the harvest as well as their own.`,
      cast: [slacker.id, worker.id],
      roles: { slacker: slacker.id, worker: worker.id },
      options: [
        {
          id: 'approve',
          label: `Make ${worker.name} do it`,
          effects: [
            { from: worker.id, to: slacker.id, affinity: -15, respect: -11 },
            { from: slacker.id, to: worker.id, affinity: 10, respect: 4 }
          ],
          rations: COST.labourApprove,
          // A cost borne for somebody else, in front of everybody.
          acclaims: { subject: worker.id, severity: 0.3 },
          stress: [[slacker.id, -30], [worker.id, 26]],
          memory: { day: c.day, holder: worker.id, about: slacker.id, kind: 'shift', weight: -15 },
          alsoMemory: { day: c.day, holder: slacker.id, about: worker.id, kind: 'covered', weight: 14 },
          // The favour will be called in (D62) — by somebody who would. A
          // patient worker lets it ride, and the debt waits for the bigger
          // reckoning of the favour arc instead.
          followUp: worker.axes.volatility >= PAYBACK_TEMPER
            ? { kind: 'payback', inDays: 2, roles: { slacker: slacker.id, worker: worker.id } } : null,
          outcome: `${worker.name} worked both shifts.`
        },
        {
          id: 'deny',
          label: `Tell ${slacker.name} to work`,
          effects: [
            { from: slacker.id, to: worker.id, affinity: -17, respect: 3 },
            { from: worker.id, to: slacker.id, affinity: 7, respect: 8 }
          ],
          rations: COST.labourDeny,
          stress: [[slacker.id, 12]],
          memory: { day: c.day, holder: slacker.id, about: worker.id, kind: 'shift', weight: -12 },
          outcome: `${slacker.name} was made to work and did not enjoy it.`
        }
      ]
    };
  }
};

const vanity: Generator = {
  kind: 'vanity',
  weight(c) {
    // Nobody asks for a second cabana.
    const without = c.cast.filter(v => !c.world.has('cabana', v.id));
    if (!without.length) return 0;
    return 6 + Math.round(peak(c, v => v.axes.attention) * 6);
  },
  build(c) {
    const diva = highest(c, v => v.axes.attention, c.world.owners('cabana'));
    const others = c.cast.filter(v => v !== diva);
    // Not everyone cares equally. Jealousy lands hardest on whoever already
    // has history with the diva; the rest shrug. Spreading an even -11 across
    // five edges every time was dragging the whole island down together and
    // producing four shallow feuds instead of one deep one.
    const sorted = [...others].sort((x, y) =>
      entanglement(c, diva, y) + y.axes.attention - entanglement(c, diva, x) - x.axes.attention);
    const stung = sorted.slice(0, 2);
    const shrug = sorted.slice(2);
    return {
      kind: 'vanity',
      kicker: 'Favour · resource siphon',
      title: 'The cabana',
      prompt: `${diva.name} wants twenty premium kumquats and half the good bamboo to build a private cabana. For morale, apparently.`,
      cast: [diva.id],
      roles: { diva: diva.id, other: others[0]!.id },
      options: [
        {
          id: 'approve',
          label: 'Approve the siphon',
          world: [{ op: 'build', kind: 'cabana', owner: diva.id }],
          effects: [
            ...stung.map(o => ({ from: o.id, to: diva.id, affinity: -16, respect: -9 })),
            ...shrug.map(o => ({ from: o.id, to: diva.id, affinity: -4, respect: -3 })),
            ...stung.map(o => ({ from: diva.id, to: o.id, affinity: 7, respect: 0 }))
          ],
          rations: COST.vanityApprove,
          stress: [[diva.id, -20]],
          memory: { day: c.day, holder: others[0]!.id, about: diva.id, kind: 'cabana', weight: -14 },
          outcome: `${diva.name} got the cabana. Everyone else counted the kumquats.`
        },
        {
          id: 'deny',
          label: 'Deny it',
          effects: [
            ...stung.map(o => ({ from: diva.id, to: o.id, affinity: -12, respect: 0 })),
            ...others.map(o => ({ from: o.id, to: diva.id, affinity: 5, respect: 4 }))
          ],
          rations: COST.vanityDeny,
          stress: [[diva.id, 22]],
          memory: null,
          outcome: `${diva.name} was refused and has told everyone about it.`
        }
      ]
    };
  }
};

const cleanse: Generator = {
  kind: 'cleanse',
  weight(c) {
    // One cleanse at a time, and nobody re-announces one already running.
    if (c.world.under('cleanse').length >= c.cast.length - 1) return 0;
    return c.rations > 60 ? 7 : 2;
  },
  build(c) {
    const busy = c.world.under('cleanse');
    const diva = highest(c, v => v.axes.attention * 0.6 + v.axes.volatility * 0.4, busy);
    const quiet = counterpart(c, diva, v => -v.axes.attention, busy);
    return {
      kind: 'cleanse',
      kicker: 'Favour · food premium',
      title: 'The cleanse',
      prompt: `${diva.name} has announced a three-day cleanse and will eat only kumquats. That is ${quiet.name}'s share of the kumquats.`,
      cast: [diva.id, quiet.id],
      roles: { diva: diva.id, quiet: quiet.id },
      options: [
        {
          id: 'allow',
          label: `Let ${diva.name} have them`,
          world: [{ op: 'begin', kind: 'cleanse', who: diva.id, days: 3 }],
          effects: [
            { from: quiet.id, to: diva.id, affinity: -19, respect: -9 },
            { from: diva.id, to: quiet.id, affinity: 6, respect: 0 }
          ],
          rations: COST.cleanseAllow,
          stress: [[quiet.id, 18]],
          memory: { day: c.day, holder: quiet.id, about: diva.id, kind: 'kumquats', weight: -19 },
          outcome: `${quiet.name} went without so ${diva.name} could cleanse.`
        },
        {
          id: 'ration',
          label: 'Ration them equally',
          effects: [
            { from: diva.id, to: quiet.id, affinity: -14, respect: -6 },
            { from: quiet.id, to: diva.id, affinity: 4, respect: 5 }
          ],
          rations: COST.cleanseRation,
          stress: [[diva.id, 16]],
          memory: { day: c.day, holder: diva.id, about: quiet.id, kind: 'kumquats', weight: -11 },
          outcome: 'The kumquats were split evenly. Nobody was happy.'
        }
      ]
    };
  }
};

/** Pure: the pair an open ultimatum is about, if both are in camp. */
function ultimatumPair(c: Ctx): { a: Villager; b: Villager; holder: VillagerId } | null {
  const t = c.threads.active('ultimatum')[0];
  if (!t) return null;
  const a = c.cast.find(v => v.id === t.subject), b = c.cast.find(v => v.id === t.state.target);
  return a && b ? { a, b, holder: a.id } : null;
}

const mediation: Generator = {
  kind: 'mediation',
  // An open ultimatum is a race, and this card is the only way to win it:
  // it comes up more often, and it is about THAT pair.
  weight(c) { return ultimatumPair(c) ? 30 : worstScore(c) <= HOSTILE ? 18 : 0; },
  build(c) {
    const pinned = ultimatumPair(c);
    const { a, b, score } = pinned
      ? { ...pinned, score: c.rel.worst(pinned.a.id, pinned.b.id) }
      : worstPair(c);
    const mediator = highest(c, v => v.axes.loyalty - v.axes.volatility, [a.id, b.id]);
    const odds = Math.round(Math.max(8, Math.min(88, 52 + mediator.axes.loyalty * 26 + score * 0.4)));
    const works = c.rng() * 100 < odds;
    return {
      kind: 'mediation',
      kicker: 'Social favour · mediation',
      title: 'Send a mediator',
      prompt: (pinned
        ? `There is an ultimatum hanging over ${a.name} and ${b.name}, and talking it through is the only way out that does not end with somebody leaving. `
        : score <= HOSTILE ? `${a.name} and ${b.name} cannot stand each other and will not share a sector. ${pairHistory(c, a, b)} `.replace('  ', ' ')
        : score < -15 ? `${a.name} and ${b.name} are at odds and have stopped speaking. `
        : `${a.name} and ${b.name} have started avoiding each other. `)
        + `${mediator.name} could spend a full day on it instead of working, with about a ${odds}% chance of getting through to them.`,
      cast: [a.id, b.id, mediator.id],
      roles: { a: a.id, b: b.id, mediator: mediator.id },
      options: [
        {
          id: 'send',
          label: `Send ${mediator.name} in`,
          threadKey: works ? 'mediation.send.ok' : 'mediation.send.fail',
          // Made peace inside the window: the bag gets unpacked.
          thread: works && pinned ? [{ op: 'close', kind: 'ultimatum', subject: pinned.holder }] : [],
          // Sitting all day between two people who are not speaking. Credit
          // only when it holds — the island is generous about effort, not
          // infinitely so.
          acclaims: works ? { subject: mediator.id, severity: 0.6 } : null,
          effects: works
            ? [
                { from: a.id, to: b.id, affinity: 26, respect: 8 },
                { from: b.id, to: a.id, affinity: 26, respect: 8 },
                { from: a.id, to: mediator.id, affinity: 9, respect: 6 },
                { from: b.id, to: mediator.id, affinity: 9, respect: 6 }
              ]
            : [
                { from: a.id, to: mediator.id, affinity: -18, respect: -10 },
                { from: b.id, to: mediator.id, affinity: -18, respect: -10 }
              ],
          rations: 0,
          offWork: [mediator.id],
          stress: [[mediator.id, 20]],
          alsoMemory: works
            ? { day: c.day, holder: a.id, about: mediator.id, kind: 'mediation', weight: 18 }
            : null,
          memory: works
            ? null
            : { day: c.day, holder: a.id, about: mediator.id, kind: 'mediation', weight: -16 },
          outcome: works
            ? `${mediator.name} actually fixed it.`
            : `${mediator.name} failed, and both of them blame ${mediator.name} now.`
        },
        {
          id: 'leave',
          label: 'Leave them to it',
          effects: [
            { from: a.id, to: b.id, affinity: -9, respect: -4 },
            { from: b.id, to: a.id, affinity: -9, respect: -4 }
          ],
          rations: COST.mediationLeave,
          stress: [[a.id, 10], [b.id, 10]],
          memory: null,
          outcome: `Nothing was harvested where ${a.name} and ${b.name} were both assigned.`
        }
      ]
    };
  }
};

const grudge: Generator = {
  kind: 'grudge',
  weight(c) { return ripeMemories(c).length ? 9 : 0; },
  build(c) {
    const ripe = ripeMemories(c);
    // Weight by how much it still stings, so the loudest grievance surfaces
    // most often without being the only one that ever does.
    const total = ripe.reduce((n, m) => n + Math.abs(m.weight), 0);
    let roll = c.rng() * total;
    const m = ripe.find(x => (roll -= Math.abs(x.weight)) <= 0) ?? ripe[ripe.length - 1]!;
    const phrase = MEMORY_PHRASE[m.kind] ?? 'it';
    const holder = c.by(m.holder), about = c.by(m.about), first = m.since ?? m.day;
    return {
      kind: 'grudge',
      kicker: `Burn book · ${ago(first, c.day)}`,
      title: 'It comes up again',
      prompt: (c.day - first <= 1
        ? `${holder.name} brought up ${phrase} at dinner last night, and again at breakfast. `
        : `${holder.name} has brought up ${phrase} at every meal ${forHowLong(first, c.day)}. `)
        + `${about.name} has stopped responding.`,
      cast: [holder.id, about.id],
      roles: { holder: holder.id, about: about.id },
      slots: {
        MEM: phrase,
        DAY: String(first),
        DAYS: plural(Math.max(1, c.day - first), 'day')
      },
      options: [
        {
          id: 'drop',
          label: `Make ${holder.name} drop it`,
          effects: [
            { from: holder.id, to: about.id, affinity: -12, respect: 0 },
            { from: about.id, to: holder.id, affinity: 14, respect: 6 }
          ],
          rations: COST.grudgeDrop,
          // Swallowing something you were owed, where people can see you
          // do it.
          acclaims: { subject: holder.id, severity: 0.25 },
          stress: [[holder.id, 14]],
          memory: null,
          outcome: `${holder.name} was told to let ${phrase} go.`
        },
        {
          id: 'run',
          label: 'Let it run',
          effects: [
            { from: about.id, to: holder.id, affinity: -16, respect: -8 },
            { from: holder.id, to: about.id, affinity: 5, respect: 0 }
          ],
          rations: COST.grudgeRun,
          stress: [[about.id, 16]],
          memory: { day: c.day, holder: about.id, about: holder.id, kind: m.kind, weight: -13 },
          outcome: `${phrase} came up again. It will come up again tomorrow.`
        }
      ]
    };
  }
};

/** Why somebody will not walk for the sick: their worst grievance about
 *  them if they hold one, else the plain state of things between them. The
 *  player made the history that decides this, and needs reminding of it at
 *  exactly the moment it costs a life (D59). Text only; no rng. */
function refusal(c: Ctx, v: Villager, sick: Villager): string {
  const m = c.memories.filter(x => x.holder === v.id && x.about === sick.id && x.weight < -4)
    .sort((a, b) => a.weight - b.weight)[0];
  if (m?.kind === 'humiliation') return `${v.name} still remembers ${sick.name} watching on the day they would rather not discuss, ${ago(m.since ?? m.day, c.day)}.`;
  if (m) return `${v.name} has not forgiven ${sick.name} for ${MEMORY_PHRASE[m.kind] ?? 'what happened'}, ${ago(m.since ?? m.day, c.day)}.`;
  const worst = c.rel.worst(v.id, sick.id);
  if (worst < -15) return `${v.name} and ${sick.name} ${bondPhrase(worst)}.`;
  if (standingOf(c, sick.id) < 0) return `${v.name} says ${sick.name} has never walked anywhere for anybody.`;
  return `${v.name} is not close enough to ${sick.name} to walk all night.`;
}

/** The climax card. Whether the trek happens is not the player's call —
 *  it is a query against the Burn Book of everyone healthy. */
const sickness: Generator = {
  kind: 'sickness',
  weight: c => (c.sickId ? 40 : 0),
  build(c) {
    const sick = c.by(c.sickId!);
    const healthy = c.cast.filter(v => v.id !== sick.id);
    // Willingness is affinity plus loyalty, not a hard affinity cut. A single
    // threshold put almost every relationship within a few points of it, so
    // survival swung 50 points on a 4-point tuning change. The loyal walk for
    // someone they are annoyed with; the transactional need to actually
    // like them.
    // Standing counts too: people will walk through the night for someone
    // they respect but do not especially like. It is also the safety valve
    // on the humiliation systems — a nastier island has fewer willing
    // trekkers and more deaths, and this is what a well-regarded villager
    // gets in return for having earned it.
    //
    // The bar is 3 rather than 12 because RECENTRE pins the island's mean
    // standing near zero. It was set when the mean was free to float up to
    // 25, so the standing term was quietly worth about nine free points to
    // everybody; once the centre held, that subsidy vanished and deaths
    // rose. Any constant compared against standing has to assume a zero
    // centre now.
    const willing = healthy.filter(v =>
      c.rel.get(v.id, sick.id).affinity
      + v.axes.loyalty * 25
      + standingOf(c, sick.id) * 0.35 > 6);
    // The party scales with the island. Three was absolute, which on a
    // four-person island meant sending three quarters of the labour force
    // into the forest for a day — survival at four villagers was 19% almost
    // entirely because the costs of a crisis did not shrink with the cast.
    const party = Math.max(1, Math.min(3, Math.floor(c.cast.length / 2)));
    // You Said You'd Walk (D65): somebody promised. A promise is made on a
    // good day and tested on a bad one: whoever made it walks only if they
    // still like the sick villager and are not worn through themselves.
    // Willing in general is not enough, or a promise between friends could
    // never break and promising would simply be the right answer.
    const vow = c.threads.find('promise', sick.id);
    const vower = vow ? healthy.find(v => v.id === vow.state.to) : undefined;
    const pub = !!vow?.state.pub, vowDay = Number(vow?.state.day ?? c.day);
    const able = !!vower && willing.includes(vower) && vower.stress < VOW_STRESS
      && c.rel.get(vower.id, sick.id).affinity >= VOW_WARMTH;
    if (vower && !able && willing.includes(vower)) willing.splice(willing.indexOf(vower), 1);
    const enough = willing.length >= party;
    const kept = able, broke = !!vower && !able;
    const trio = (kept ? [vower!, ...willing.filter(v => v !== vower)] : willing).slice(0, party);
    const refusers = healthy.filter(v => !willing.includes(v));
    if (broke) refusers.sort((x, y) => (x === vower ? -1 : y === vower ? 1 : 0));
    const vowLine = kept ? ` ${vower!.name} promised ${sick.name} this, ${ago(vowDay, c.day)}, and is already lacing up.`
      : broke ? ` ${vower!.name} promised${pub ? ', in front of everyone,' : ''} to come for ${sick.name}, ${ago(vowDay, c.day)}.` : '';
    const vowClose: ThreadOp[] = vower ? [{ op: 'close', kind: 'promise', subject: sick.id }] : [];
    const brokenWord: PlantedMemory[] = broke ? [{ day: c.day, holder: sick.id, about: vower!.id, kind: 'brokenword', weight: -30 }] : [];
    const crew = `${['One villager', 'Two villagers', 'Three villagers'][party - 1]} must cross the island for the medicine.`;
    return {
      kind: 'sickness',
      kicker: 'Crisis · the medicine trek',
      title: `${sick.name} is sick`,
      prompt: enough
        ? `${crew} ${listing(trio.map(v => v.name))} ${trio.length === 1 ? 'is' : 'are'} willing to go.${vowLine}`
        : `${crew} Only ${willing.length} will go.${vowLine} ${refusers.slice(0, 2).map(v => refusal(c, v, sick)).join(' ')}`,
      cast: [sick.id, ...healthy.map(v => v.id)],
      roles: {
        sick: sick.id,
        goer: (trio[0] ?? healthy[0]!).id,
        refuser: (refusers[0] ?? healthy[healthy.length - 1]!).id
      },
      options: [
        {
          id: 'send',
          label: enough ? 'Send the trek' : 'Send them anyway',
          threadKey: enough ? 'sickness.send.ok' : 'sickness.send.fail',
          cures: enough,
          // The archetypal act: a night's walk for someone who would
          // otherwise die, at real cost to the people who go.
          acclaims: enough ? { subject: (trio[0] ?? healthy[0]!).id, severity: 0.95 } : null,
          // Concentrated on whoever led it. Spread evenly across the trio this
          // injected up to 144 affinity in one card and made the sickness
          // crisis the island's main romance engine — 34% of every point of
          // warmth the game produced, more than a whole day's work. You are
          // grateful to all of them; you fall for the one who carried you.
          effects: enough
            ? trio.flatMap((v, i) => i === 0
                ? [{ from: v.id, to: sick.id, affinity: 26, respect: 10 },
                   { from: sick.id, to: v.id, affinity: 48, respect: 14 }]
                : [{ from: v.id, to: sick.id, affinity: 8, respect: 6 },
                   { from: sick.id, to: v.id, affinity: 10, respect: 10 }])
            : refusers.flatMap(v => [
                { from: sick.id, to: v.id, affinity: -45, respect: -20 }
              ]),
          rations: COST.sicknessSend,
          offWork: trio.map(v => v.id),
          stress: trio.map(v => [v.id, 24] as [VillagerId, number]),
          alsoMemory: enough
            ? { day: c.day, holder: sick.id, about: (trio[0] ?? healthy[0]!).id, kind: 'trek', weight: 46 }
            : null,
          memory: enough
            ? null
            : { day: c.day, holder: sick.id, about: refusers[0]?.id ?? healthy[0]!.id, kind: 'refusal', weight: -45 },
          thread: vowClose,
          moreMemories: [...brokenWord,
            ...(kept ? [{ day: c.day, holder: sick.id, about: vower!.id, kind: 'keptword', weight: 20 }] : [])],
          humiliates: broke && pub ? { subject: vower!.id, severity: 0.5 } : null,
          outcome: (enough
            ? `${listing(trio.map(v => v.name))} made the trek. ${sick.name} will live.`
            : `The trek failed. ${sick.name} is worse, and remembers exactly who stayed behind.`)
            + (kept ? ` ${vower!.name} kept the promise.` : broke ? ` ${vower!.name} did not keep the promise, and everyone ${pub ? 'heard it made' : 'knows now'}.` : '')
        },
        {
          id: 'wait',
          label: 'Keep everyone working',
          effects: healthy.map(v => ({ from: sick.id, to: v.id, affinity: -22, respect: -8 })),
          rations: COST.sicknessWait,
          stress: [[sick.id, 30]],
          memory: { day: c.day, holder: sick.id, about: healthy[0]!.id, kind: 'refusal', weight: -40 },
          // A refusal is a refusal whoever made the call.
          ...(broke ? { thread: vowClose, moreMemories: brokenWord } : {}),
          outcome: broke ? `Nobody went. ${sick.name} noticed, and noticed ${vower!.name} most.` : `Nobody went. ${sick.name} noticed.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * The two standing cards.
 *
 * Prose here is deliberately plain. The chat threads that dress these up
 * are written only once the triggers have been measured firing — this
 * project has shipped four mechanics that turned out never to run, and
 * twenty-four hand-authored threads is a bad thing to find out with.
 * ------------------------------------------------------------------ */

/** The gamble. Someone wants to do something in front of everyone. */
const spectacle: Generator = {
  kind: 'spectacle',
  weight(c) {
    // Wanting an audience is the qualification; being wound up only makes
    // it likelier and worse. Multiplying the two gated the card behind
    // stress entirely, so it never appeared before about day six and came
    // to 5% of the mix.
    const appetite = peak(c, v => v.axes.attention + v.stress / 140);
    return appetite > 0.1 ? 3 + Math.round(appetite * 7) : 0;
  },
  build(c) {
    const show = highest(c, v => v.axes.attention + v.stress / 140);
    const crowd = c.cast.filter(v => v !== show && c.assignment[v.id] === c.assignment[show.id]);
    const bystander = crowd[0] ?? c.cast.find(v => v !== show)!;
    // Readable off the roster: effort carries it, stress and shame do not.
    const odds = 0.5 + 0.35 * show.axes.effort - show.stress / 320 - show.shame / 280;
    const lands = c.rng() < odds;
    return {
      kind: 'spectacle',
      kicker: 'Standing · in front of everyone',
      title: 'The attempt',
      prompt: `${show.name} has an idea and wants everyone to watch.`,
      cast: [show.id, bystander.id],
      roles: { show: show.id, other: bystander.id },
      slots: { ODDS: `${Math.round(odds * 100)}%`, CROWD: plural(crowd.length, 'person') },
      options: [
        {
          id: 'let',
          label: 'Let them try',
          threadKey: lands ? 'spectacle.let.ok' : 'spectacle.let.fail',
          humiliates: lands ? null : { subject: show.id, severity: 0.85 },
          effects: lands
            ? crowd.map(o => ({ from: o.id, to: show.id, affinity: 6, respect: 16 }))
            : [],
          rations: lands ? COST.spectacleWin : COST.spectacleFail,
          stress: [[show.id, lands ? -18 : 20]],
          memory: null,
          alsoMemory: lands
            ? { day: c.day, holder: show.id, about: bystander.id, kind: 'applause', weight: 12 }
            : null,
          outcome: lands
            ? `${show.name} pulled it off, and made sure everyone saw.`
            : `${show.name} did not pull it off, and everyone saw.`
        },
        {
          id: 'stop',
          label: 'Talk them out of it',
          // No humiliation, but being managed in public is its own small cost.
          effects: [
            { from: show.id, to: bystander.id, affinity: -10, respect: -4 },
            ...crowd.map(o => ({ from: o.id, to: show.id, affinity: 0, respect: -5 }))
          ],
          rations: COST.spectacleStop,
          stress: [[show.id, 10]],
          memory: { day: c.day, holder: show.id, about: bystander.id, kind: 'stopped', weight: -12 },
          outcome: `${show.name} was talked out of it, in front of the same people.`
        }
      ]
    };
  }
};

/** Someone's failure becomes public. Both options humiliate somebody —
 *  the player is choosing a target, not avoiding one. That is the engine. */
const exposure: Generator = {
  kind: 'exposure',
  weight(c) {
    // No hard gate on anyone being well regarded. Requiring someone above
    // a standing of 15 was a cliff: on islands where nobody was respected
    // the card vanished entirely rather than getting rarer, and it fell to
    // 5% of the mix. You can only bring down someone who is up, so the
    // height of the tallest villager scales it instead.
    if (!ripeMemories(c).length) return 0;
    const top = Math.max(...c.cast.map(v => standingOf(c, v.id)));
    return 5 + Math.round(Math.max(0, Math.min(1, top / 40)) * 7);
  },
  build(c) {
    const ripe = ripeMemories(c);
    // Pile on. Picked uniformly, exposure spread 3.8 humiliations a run
    // almost evenly across all six villagers — about -7 points each, which
    // the standing drift then walked back, and nobody was ever disgraced.
    // A story about someone losing the island needs the island to keep
    // choosing the same person, so a subject who is already down is far
    // likelier to be the one it happens to next.
    const mean = c.cast.reduce((n, v) => n + standingOf(c, v.id), 0) / c.cast.length;
    const weights = ripe.map(x => {
      const fallen = Math.max(0, (mean - standingOf(c, x.about)) / 30);
      return Math.abs(x.weight) * (1 + 2.2 * fallen);
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = c.rng() * total;
    const m = ripe.find((_, i) => (roll -= weights[i]!) <= 0) ?? ripe[ripe.length - 1]!;
    const teller = c.by(m.holder);
    const subject = c.by(m.about);
    const crowd = c.cast.filter(v =>
      v !== subject && c.assignment[v.id] === c.assignment[subject.id]);
    return {
      kind: 'exposure',
      kicker: `Standing · from ${ago(m.since ?? m.day, c.day)}`,
      title: 'It gets said out loud',
      prompt: `${teller.name} is about to tell everyone what ${subject.name} did.`,
      cast: [teller.id, subject.id],
      roles: { teller: teller.id, subject: subject.id, other: (crowd[0] ?? teller).id },
      slots: { MEM: MEMORY_PHRASE[m.kind] ?? 'it', DAY: String(m.day) },
      options: [
        {
          id: 'say',
          label: 'Let it be said',
          humiliates: { subject: subject.id, severity: 0.7 },
          effects: [
            { from: subject.id, to: teller.id, affinity: -22, respect: -6 },
            ...crowd.filter(o => o !== teller).map(o => ({ from: o.id, to: teller.id, affinity: 0, respect: 4 }))
          ],
          rations: COST.exposureSay,
          stress: [[subject.id, 18]],
          memory: { day: c.day, holder: subject.id, about: teller.id, kind: 'exposed', weight: -24 },
          outcome: `${teller.name} said it. Nobody is going to forget it.`
        },
        {
          id: 'hush',
          label: 'Shut it down',
          // Nobody likes a snitch, so the teller takes it instead.
          humiliates: { subject: teller.id, severity: 0.45 },
          effects: [
            { from: subject.id, to: teller.id, affinity: -8, respect: 0 },
            { from: teller.id, to: subject.id, affinity: -6, respect: 0 }
          ],
          rations: COST.exposureHush,
          stress: [[teller.id, 14]],
          alsoMemory: { day: c.day, holder: subject.id, about: teller.id, kind: 'spared', weight: 10 },
          memory: null,
          outcome: `It was shut down. ${teller.name} is the one who looks bad now.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * The missing villager.
 *
 * The first arc in the game that spans days, and the first card with
 * three options — because "any number of people can go and look" is a
 * question of HOW MUCH, not which of two things, and the middle answer
 * is the interesting one.
 *
 * Nothing announces the disappearance. The villager simply stops being
 * in camp, the roster greys them out, and the morning assignment has an
 * empty slot in it. A player who is not paying attention loses a day
 * before the card fires, and that silence is most of the drama.
 * ------------------------------------------------------------------ */

/** Days unseen before the island notices. */
const NOTICE_AFTER = 1;
/** Days after noticing before being stuck becomes life-threatening. */
const SEARCH_WINDOW = 2;

/** Someone wanders off. Rare, and never while the island is already
 *  dealing with a crisis — two emergencies at once is noise, not story. */
const vanishing: Generator = {
  kind: 'vanishing',
  weight(c) {
    // Two people already stranded at the cove is a crisis of its own, and
    // a third gone would leave three in camp.
    if (c.sickId || c.threads.has('missing') || c.threads.has('cove')) return 0;
    if (c.cast.length < 4) return 0;
    // Not in the first few days. Somebody walking off into the forest only
    // means something once the island has relationships to walk away from,
    // and an empty slot on the assignment screen only reads as wrong once
    // the player has learned what the screen normally looks like.
    if (c.day < 4) return 0;
    // Low loyalty wanders; high attention does not wander quietly.
    const drift = peak(c, v => (1 - v.axes.loyalty) / 2 - Math.max(0, v.axes.attention) * 0.5);
    // Weight 2 against the other generators' 10-14 still fired in 82% of
    // twenty-day runs, which makes a disappearance routine rather than an
    // event. It should be the thing that happened on SOME islands.
    return drift > 0.45 ? 0.7 : 0;
  },
  build(c) {
    const walker = highest(c, v => (1 - v.axes.loyalty) / 2 - Math.max(0, v.axes.attention) * 0.5);
    const other = c.cast.find(v => v !== walker) ?? walker;
    return {
      kind: 'vanishing',
      kicker: 'The forest',
      title: 'Nobody has seen them',
      prompt: `${walker.name} went up past the ridge this morning and has not come back.`,
      cast: [walker.id],
      roles: { walker: walker.id, other: other.id },
      options: [
        {
          id: 'wait',
          label: 'They will turn up',
          thread: [{ op: 'open', kind: 'missing', subject: walker.id, days: NOTICE_AFTER + SEARCH_WINDOW }],
          effects: [], rations: 0, stress: [], memory: null,
          outcome: `${walker.name} did not come back tonight.`
        },
        {
          id: 'call',
          label: 'Call for them now',
          // Shouting into the trees costs an evening and almost never works,
          // but it starts the clock a day earlier.
          thread: [{ op: 'open', kind: 'missing', subject: walker.id, days: SEARCH_WINDOW, state: { called: true } }],
          effects: c.cast.filter(v => v !== walker)
            .map(v => ({ from: walker.id, to: v.id, affinity: 6, respect: 0 })),
          rations: -2,
          stress: [[other.id, 8]],
          memory: null,
          outcome: `They called until dark. ${walker.name} is still out there.`
        }
      ]
    };
  }
};

/** The decision. Three answers, and the middle one is the game. */
const missing: Generator = {
  kind: 'missing',
  weight(c) {
    const t = c.threads.active('missing')[0];
    if (!t) return 0;
    if (c.threads.age(t, c.day) < NOTICE_AFTER && !t.state.called) return 0;
    // Outranks everything else: somebody is not here.
    return 40;
  },
  build(c) {
    const t = c.threads.active('missing')[0]!;
    const lost = c.by(t.subject);
    const here = c.cast;
    const days = c.threads.age(t, c.day);
    // The people who care are also the people who find them.
    const keen = here.filter(v =>
      c.rel.get(v.id, lost.id).affinity + v.axes.loyalty * 30 > 10);
    // Per attempt, not cumulative. At 0.18 + 0.17 per searcher a party of
    // four found them 86% of the time on the first try and 98% across the
    // window, so the arc had no stakes at all: being lost was an
    // inconvenience with a guaranteed happy ending.
    const odds = (party: number) =>
      Math.min(0.80, 0.12 + 0.08 * party + 0.03 * days);
    const willingFound = c.rng() < odds(keen.length);
    const allFound = c.rng() < odds(here.length);
    const refusers = here.filter(v => !keen.includes(v));

    const foundEffects = (party: Villager[]): Effect[] => party.flatMap(v => [
      { from: lost.id, to: v.id, affinity: 24, respect: 12 },
      { from: v.id, to: lost.id, affinity: 10, respect: 4 }
    ]);

    return {
      kind: 'missing',
      kicker: `The forest · day ${days + 1}`,
      title: `${lost.name} is still gone`,
      prompt: `${lost.name} has not been seen for ${plural(days + 1, 'day')}. ${keen.length
        ? `${keen.map(v => v.name).join(', ')} would go and look.`
        : 'Nobody has offered to go and look.'}`,
      cast: [lost.id, ...(keen[0] ? [keen[0].id] : [])],
      roles: {
        lost: lost.id,
        goer: (keen[0] ?? here[0]!).id,
        refuser: (refusers[0] ?? here[here.length - 1]!).id
      },
      slots: { DAYS: plural(days + 1, 'day'), KEEN: String(keen.length) },
      options: [
        {
          id: 'willing',
          label: keen.length ? `Send ${plural(keen.length, 'searcher')}` : 'Send who you can',
          threadKey: willingFound ? 'missing.willing.ok' : 'missing.willing.fail',
          thread: willingFound ? [{ op: 'close', kind: 'missing', subject: lost.id }] : [],
          acclaims: willingFound && keen[0] ? { subject: keen[0].id, severity: 0.8 } : null,
          effects: willingFound ? foundEffects(keen) : [],
          rations: 0,
          offWork: keen.map(v => v.id),
          stress: keen.map(v => [v.id, 12] as [VillagerId, number]),
          alsoMemory: willingFound && keen[0]
            ? { day: c.day, holder: lost.id, about: keen[0].id, kind: 'rescue', weight: 38 }
            : null,
          memory: !willingFound && refusers[0]
            ? { day: c.day, holder: lost.id, about: refusers[0].id, kind: 'nobodycame', weight: -30 }
            : null,
          outcome: willingFound
            ? `${keen.map(v => v.name).join(', ')} found ${lost.name} at the bottom of an embankment.`
            : `They searched until dark and found nothing.`
        },
        {
          id: 'everyone',
          label: 'Everyone goes',
          threadKey: allFound ? 'missing.everyone.ok' : 'missing.everyone.fail',
          thread: allFound ? [{ op: 'close', kind: 'missing', subject: lost.id }] : [],
          acclaims: null,
          effects: allFound ? foundEffects(here) : [],
          rations: 0,
          // The whole island in the trees: no harvest at all today.
          offWork: here.map(v => v.id),
          stress: here.map(v => [v.id, 10] as [VillagerId, number]),
          memory: null,
          outcome: allFound
            ? `The whole island went out. They brought ${lost.name} back on a stretcher of bamboo.`
            : `The whole island searched and nothing was harvested. ${lost.name} is still out there.`
        },
        {
          id: 'wait',
          label: 'Nobody goes',
          effects: here.map(v => ({ from: lost.id, to: v.id, affinity: -14, respect: -6 })),
          rations: 0,
          stress: [[lost.id, 16]],
          memory: refusers[0] || here[0]
            ? { day: c.day, holder: lost.id, about: (refusers[0] ?? here[0]!).id,
                kind: 'nobodycame', weight: -34 }
            : null,
          outcome: `Nobody went. The harvest came in and ${lost.name} did not.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * Walking out, the stranger who fills the gap, and asking to come back.
 *
 * Two ways to leave and they are opposites. Somebody the island has
 * written off goes because they cannot stand being here; somebody the
 * island admires goes because they have decided they are carrying it.
 * Same mechanic, and the island reads the two completely differently.
 *
 * The over-confident route was measured before it was built and the
 * obvious gate was dead: nobody with high ATTENTION ever reaches
 * CHERISHED, because attention correlates with volatility and
 * volatility costs standing. The archetype that would strut off never
 * earns the standing to do it. Leaving out of pride turned out to be a
 * competence-and-detachment story — high standing, low loyalty — which
 * is an archetype the game does produce, on 20% of days.
 * ------------------------------------------------------------------ */

const SECLUSION_EARLIEST = 6;
/** Days alone before they think about coming back. */
const SECLUSION_WINDOW = 4;

interface Leaver { v: Villager; proud: boolean }

/** Pure: who, if anyone, is on the point of walking out. */
function wouldLeave(c: Ctx): Leaver | null {
  if (c.day < SECLUSION_EARLIEST) return null;
  if (c.threads.has('seclusion') || c.threads.has('missing')) return null;
  if (c.cast.length <= 5) return null;
  const ranked = c.cast
    .map(v => ({ v, s: standingOf(c, v.id) }))
    .sort((a, b) => b.s - a.s);
  const bottom = ranked[ranked.length - 1]!;
  if (bottom.s <= DISGRACED) return { v: bottom.v, proud: false };
  const top = ranked[0]!;
  if (top.s >= WELL_LIKED && top.v.axes.loyalty < 0.1) return { v: top.v, proud: true };
  return null;
}

const seclusion: Generator = {
  kind: 'seclusion',
  weight(c) { return wouldLeave(c) ? 12 : 0; },
  build(c) {
    const { v, proud } = wouldLeave(c)!;
    const others = c.cast.filter(o => o !== v);
    // Whoever minds most, for the thread to have somebody to answer.
    const closest = [...others].sort((a, b) =>
      c.rel.get(b.id, v.id).affinity - c.rel.get(a.id, v.id).affinity)[0]!;
    return {
      kind: 'seclusion',
      kicker: proud ? 'The ridge · above all this' : 'The ridge · done with it',
      title: proud ? `${v.name} is finished with the group` : `${v.name} has had enough`,
      prompt: proud
        ? `${v.name} has worked out that the island needs them more than they need the island, and is taking a shelter up the ridge to prove it.`
        : `${v.name} says nobody here wants them around and they are going to save everyone the trouble.`,
      cast: [v.id, closest.id],
      roles: { leaver: v.id, closest: closest.id, other: others[0]!.id },
      slots: { WHY: proud ? 'above it' : 'done with it' },
      options: [
        {
          id: 'go',
          label: 'Let them go',
          threadKey: proud ? 'seclusion.go.proud' : 'seclusion.go.sulk',
          thread: [{ op: 'open', kind: 'seclusion', subject: v.id,
                     days: SECLUSION_WINDOW, state: { proud } }],
          // The island does not agree. Everyone moves by their own prior
          // affinity: whoever liked them feels abandoned, whoever did not
          // feels vindicated. No authored branches — it falls out of state.
          effects: others.flatMap(o => {
            const felt = c.rel.get(o.id, v.id).affinity;
            return felt > 20
              ? [{ from: o.id, to: v.id, affinity: -16, respect: -6 }]
              : felt < -20
                ? [{ from: o.id, to: v.id, affinity: 4, respect: -10 }]
                : [];
          }),
          rations: 0,
          stress: others
            .filter(o => c.rel.get(o.id, v.id).affinity > 20)
            .map(o => [o.id, 14] as [VillagerId, number]),
          memory: c.rel.get(closest.id, v.id).affinity > 20
            ? { day: c.day, holder: closest.id, about: v.id, kind: 'walkedout', weight: -22 }
            : null,
          outcome: `${v.name} took a shelter up the ridge.`
        },
        {
          id: 'stay',
          label: 'Talk them round',
          threadKey: proud ? 'seclusion.stay.proud' : 'seclusion.stay.sulk',
          // Being begged is its own humiliation for the proud one, and for
          // the written-off one it means the island keeps somebody it has
          // already decided is worthless — which costs food through the
          // disgrace penalty every day.
          humiliates: proud ? { subject: v.id, severity: 0.4 } : null,
          acclaims: proud ? null : { subject: closest.id, severity: 0.35 },
          effects: [
            { from: v.id, to: closest.id, affinity: proud ? -12 : 20, respect: 0 },
            { from: closest.id, to: v.id, affinity: 6, respect: 0 }
          ],
          rations: -3,
          stress: [[v.id, proud ? 16 : -18], [closest.id, 12]],
          memory: null,
          alsoMemory: proud
            ? null
            : { day: c.day, holder: v.id, about: closest.id, kind: 'talkedround', weight: 26 },
          outcome: `${closest.name} talked ${v.name} into staying.`
        }
      ]
    };
  }
};

/** Somebody walks up the beach while there is a gap in the camp.
 *
 *  The card is not whether they arrive — they do — but how the island
 *  takes them, which seeds their edges warm or wary. An arrival the
 *  player can refuse is a menu; an arrival they have to live with is a
 *  situation. */
const newcomer: Generator = {
  kind: 'newcomer',
  weight(c) {
    if (!c.threads.has('seclusion')) return 0;
    if (c.world.has('arrival', 'island')) return 0;
    const t = c.threads.active('seclusion')[0]!;
    return c.threads.age(t, c.day) >= 1 ? 30 : 0;
  },
  build(c) {
    const anchor = [...c.cast].sort((a, b) => standingOf(c, b.id) - standingOf(c, a.id))[0]!;
    const warm = c.cast.find(v => v.axes.loyalty > 0.3) ?? c.cast[0]!;
    const pending = c.pending();
    // Told in the island's terms, never the engine's.
    const read = pending.kind === 'compatible'
      ? `They seem to get on with everybody.`
      : `${anchor.name} has taken against them already and cannot say why.`;
    return {
      kind: 'newcomer',
      kicker: 'The dock · a stranger',
      title: `${pending.slot.name} walks up the beach`,
      prompt: `There is a gap in the camp and ${pending.slot.name} has come to stand in it. ${read}`,
      cast: [anchor.id, warm.id],
      roles: { anchor: anchor.id, warm: warm.id, other: c.cast[0]!.id },
      slots: { STRANGER: pending.slot.name },
      options: [
        {
          id: 'welcome',
          label: 'Make room for them',
          arrival: 'warm',
          world: [{ op: 'build', kind: 'arrival', owner: 'island' }],
          effects: [], rations: -4, stress: [], memory: null,
          acclaims: { subject: warm.id, severity: 0.3 },
          outcome: `${pending.slot.name} was given a share of dinner and somewhere to sleep.`
        },
        {
          id: 'wary',
          label: 'Let them earn it',
          arrival: 'wary',
          world: [{ op: 'build', kind: 'arrival', owner: 'island' }],
          effects: [], rations: 0,
          stress: [[anchor.id, 8]],
          memory: null,
          outcome: `Nobody moved up to make room. ${pending.slot.name} found a spot anyway.`
        }
      ]
    };
  }
};

/** Four days alone and they want to come back. The island decides, which
 *  is the point: the vote is the consequence of however the player has
 *  been running the place, not a fresh choice. */
const returning: Generator = {
  kind: 'returning',
  weight(c) {
    const t = c.threads.active('seclusion')[0];
    if (!t) return 0;
    return c.threads.age(t, c.day) >= SECLUSION_WINDOW ? 35 : 0;
  },
  build(c) {
    const t = c.threads.active('seclusion')[0]!;
    const back = c.by(t.subject);
    const here = c.cast.filter(v => v.id !== back.id);
    // Each villager weighs how they felt against whether the island still
    // needs them — and the sharp part is that it only wants them back if
    // the person who took their place did not work out.
    //
    // This first asked whether ANYONE had equal effort, which is almost
    // always true, so every returner carried a -12 and the vote passed 16%
    // of the time. It is about the newcomer specifically.
    const stranger = c.world.has('arrival', 'island')
      ? here.reduce((latest, v) => (v.id > latest.id ? v : latest), here[0]!)
      : null;
    const replaced = !!stranger && stranger.axes.effort >= back.axes.effort;
    const votes = here.map(v => ({
      v,
      // A returner is asking, not demanding, and most people would rather
      // the island were whole. Indifference votes yes.
      yes: c.rel.get(v.id, back.id).affinity + (replaced ? -14 : 10)
        + v.axes.loyalty * 20 + 6 > 0
    }));
    const yes = votes.filter(x => x.yes).length;
    const carries = yes * 2 > here.length;
    const against = votes.find(x => !x.yes)?.v ?? here[0]!;
    const forThem = votes.find(x => x.yes)?.v ?? here[0]!;
    return {
      kind: 'returning',
      kicker: `The ridge · day ${c.threads.age(t, c.day)} alone`,
      title: `${back.name} wants to come back`,
      prompt: `${back.name} has walked down to the treeline and is waiting. ${yes} of ${here.length} would have them back.`,
      cast: [back.id, against.id],
      roles: { back: back.id, against: against.id, forThem: forThem.id, other: here[0]!.id },
      slots: { YES: String(yes), OF: String(here.length) },
      options: [
        {
          id: 'vote',
          label: 'Put it to the island',
          threadKey: carries ? 'returning.vote.yes' : 'returning.vote.no',
          thread: carries ? [{ op: 'close', kind: 'seclusion', subject: back.id }] : [],
          effects: carries
            ? votes.filter(x => x.yes).flatMap(x => [
                { from: back.id, to: x.v.id, affinity: 18, respect: 6 },
                { from: x.v.id, to: back.id, affinity: 8, respect: 0 }
              ])
            : here.map(v => ({ from: back.id, to: v.id, affinity: -24, respect: -8 })),
          rations: 0,
          stress: [[back.id, carries ? -24 : 30]],
          memory: carries
            ? null
            : { day: c.day, holder: back.id, about: against.id, kind: 'turnedaway', weight: -48 },
          alsoMemory: carries
            ? { day: c.day, holder: back.id, about: forThem.id, kind: 'tookmeback', weight: 34 }
            : null,
          outcome: carries
            ? `The island voted ${yes}-${here.length - yes}. ${back.name} came back down.`
            : `The island voted ${yes}-${here.length - yes}. ${back.name} walked back up the ridge.`
        },
        {
          id: 'keep',
          label: 'Keep them out there',
          // The player overrules the island. Whoever wanted them back minds.
          effects: [
            ...here.map(v => ({ from: back.id, to: v.id, affinity: -30, respect: -10 })),
            ...votes.filter(x => x.yes).map(x => ({ from: x.v.id, to: back.id, affinity: -6, respect: 0 }))
          ],
          rations: 0,
          stress: [[back.id, 34], [forThem.id, 16]],
          memory: { day: c.day, holder: back.id, about: forThem.id, kind: 'turnedaway', weight: -52 },
          outcome: `${back.name} was told to stay where they were.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * The knife.
 *
 * A villager finds one in the forest and either says so or does not.
 * Concealing it while holding a real grudge is the only thing in this
 * game that can end a run through a choice somebody made rather than
 * through neglect.
 *
 * Near-miss by default; lethal only when the grudge behind it is
 * extreme (D37). The bar is GRIEVANCE WEIGHT, not affinity: affinity is
 * clamped at -100 and 81% of twenty-day runs bottom out there, so it
 * cannot tell a real feud from a bad week. The Burn Book is unclamped,
 * and it is also what the player has been reading all game — so the
 * threat is legible rather than cheap.
 *
 * There is deliberately no card in the middle of this arc. The dread
 * lives in the evening report, and the way out is the mediation card
 * that already exists: the knife turns repairing a feud from a chore
 * into a race.
 * ------------------------------------------------------------------ */

const KNIFE_EARLIEST = 5;
/** Grievance between the pair at which the knife is actually used. */
export const KNIFE_LETHAL = 150;
/** And the bar for it coming out at all.
 *
 *  Set at 120 first, which is where a feud gets serious — and that was the
 *  bug: the card fired the moment the grudge got serious, so it never grew
 *  to the lethal bar and only 4% of reckonings were lethal. The arc has to
 *  let the thing ripen. It now comes out when it is genuinely dangerous or
 *  when the window closes, whichever happens first. */
export const KNIFE_TRIGGER = 200;
/** How long a concealed knife stays unresolved before it resolves itself. */
const KNIFE_WINDOW = 7;

const knife: Generator = {
  kind: 'knife',
  weight(c) {
    if (c.day < KNIFE_EARLIEST) return 0;
    if (c.threads.has('knife') || c.world.has('knife', 'island')) return 0;
    // Only on an island that already has something to be angry about. At a
    // flat weight of 4 a knife turned up in 94% of runs, which makes it
    // scenery; it should be the thing that happened on some islands.
    const worst = Math.max(0, ...c.cast.flatMap(a =>
      c.cast.filter(b => b !== a).map(b => grievanceBetween(c, a, b))));
    return worst >= 45 ? 1 : 0;
  },
  build(c) {
    // Whoever has the most to be angry about is the one who finds it.
    const scored = c.cast.map(v => {
      const worst = c.cast
        .filter(o => o !== v)
        .map(o => ({ o, w: grievanceBetween(c, v, o) }))
        .sort((x, y) => y.w - x.w)[0];
      return { v, target: worst?.o ?? c.cast[0]!, w: worst?.w ?? 0 };
    }).sort((a, b) => b.w - a.w);
    const finder = scored[0]!;
    const other = c.cast.find(v => v !== finder.v && v !== finder.target) ?? finder.target;
    return {
      kind: 'knife',
      kicker: 'The forest · something in the leaves',
      title: `${finder.v.name} found a knife`,
      prompt: `Up past the ridge, half under the leaf litter. ${finder.v.name} has it and nobody else knows yet.`,
      cast: [finder.v.id, finder.target.id],
      roles: { finder: finder.v.id, target: finder.target.id, other: other.id },
      slots: { TARGET: finder.target.name },
      options: [
        {
          id: 'tell',
          label: 'Tell the others',
          // Handing over an advantage, in front of everybody.
          world: [{ op: 'build', kind: 'knife', owner: 'island' }],
          acclaims: { subject: finder.v.id, severity: 0.5 },
          effects: [], rations: 2, stress: [[finder.v.id, -8]], memory: null,
          outcome: `The knife went into the stores. Everyone knows where it is.`
        },
        {
          id: 'hide',
          label: 'Say nothing',
          thread: [{ op: 'open', kind: 'knife', subject: finder.v.id,
                     days: KNIFE_WINDOW, state: { target: finder.target.id } }],
          effects: [{ from: finder.v.id, to: finder.target.id, affinity: -6, respect: 0 }],
          rations: 0,
          stress: [[finder.v.id, 10]],
          memory: null,
          outcome: `${finder.v.name} put it somewhere nobody looks.`
        }
      ]
    };
  }
};

/** It comes out. Either as a confrontation somebody survives, or not. */
const reckoning: Generator = {
  kind: 'reckoning',
  weight(c) {
    const t = c.threads.active('knife')[0];
    if (!t) return 0;
    const target = c.cast.find(v => v.id === t.state.target);
    const holder = c.cast.find(v => v.id === t.subject);
    if (!target || !holder) return 0;
    const g = grievanceBetween(c, holder, target);
    // Either the grudge has grown enough, or the arc has run out of time.
    if (g >= KNIFE_TRIGGER) return 40;
    return c.threads.age(t, c.day) >= KNIFE_WINDOW ? 40 : 0;
  },
  build(c) {
    const t = c.threads.active('knife')[0]!;
    const holder = c.by(t.subject);
    const target = c.by(t.state.target as VillagerId);
    const g = grievanceBetween(c, holder, target);
    const lethal = g >= KNIFE_LETHAL;
    const witness = c.cast.find(v => v !== holder && v !== target) ?? target;
    return {
      kind: 'reckoning',
      kicker: lethal ? 'The camp · it has gone too far' : 'The camp · it comes out',
      title: lethal ? `${holder.name} has the knife out` : `${holder.name} is holding the knife`,
      prompt: lethal
        ? `${holder.name} is between ${target.name} and the treeline and is not listening to anybody.`
        : `It is in ${holder.name}'s hand and ${target.name} has stopped talking. Nobody is moving.`,
      cast: [holder.id, target.id],
      roles: { holder: holder.id, target: target.id, witness: witness.id, other: witness.id },
      slots: { WEIGHT: String(Math.round(g)) },
      options: [
        {
          id: 'step',
          label: `Get between them`,
          threadKey: lethal ? 'reckoning.step.fail' : 'reckoning.step.ok',
          thread: [{ op: 'close', kind: 'knife', subject: holder.id }],
          // Stepping in always ends the arc. What it costs depends on how
          // far gone it was — which the player has been able to read in the
          // Burn Book for days.
          humiliates: { subject: holder.id, severity: lethal ? 1 : 0.8 },
          acclaims: { subject: witness.id, severity: 0.7 },
          effects: lethal
            ? [
                { from: target.id, to: holder.id, affinity: -60, respect: -40 },
                { from: witness.id, to: holder.id, affinity: -30, respect: -30 }
              ]
            : [
                { from: target.id, to: holder.id, affinity: -34, respect: -24 },
                { from: holder.id, to: witness.id, affinity: -14, respect: 0 }
              ],
          rations: lethal ? -6 : -2,
          stress: [[holder.id, 40], [target.id, lethal ? 46 : 28]],
          memory: { day: c.day, holder: target.id, about: holder.id, kind: 'theknife', weight: -58 },
          kills: lethal ? target.id : null,
          outcome: lethal
            ? `${witness.name} got there a moment too late. ${target.name} did not get up.`
            : `${witness.name} got in the way and took it off them. ${target.name} is bleeding but standing.`
        },
        {
          id: 'watch',
          label: 'Do nothing',
          threadKey: lethal ? 'reckoning.watch.fail' : 'reckoning.watch.ok',
          thread: [{ op: 'close', kind: 'knife', subject: holder.id }],
          humiliates: { subject: holder.id, severity: 0.6 },
          effects: c.cast.filter(v => v !== holder)
            .map(v => ({ from: v.id, to: holder.id, affinity: -26, respect: -20 })),
          rations: 0,
          stress: c.cast.map(v => [v.id, 30] as [VillagerId, number]),
          memory: { day: c.day, holder: target.id, about: holder.id, kind: 'theknife', weight: -64 },
          kills: lethal ? target.id : null,
          outcome: lethal
            ? `Nobody moved. ${target.name} did not get up.`
            : `Nobody moved. ${holder.name} put it down on their own, eventually.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * A child.
 *
 * The one card in the game that needs a relationship to have HELD, not
 * just to be good today — it reads `bonds.settled`, which is the ledger
 * of couples who have survived BOND_DAYS at soulmate. A settled couple
 * turns up in half of twenty-day runs, with five days left for a
 * childhood in two thirds of those.
 *
 * Saying no has to cost something, or this is not a decision. A child
 * eats and takes a parent off full work, so a player protecting the
 * stockpile would decline every time and the whole arc would be the
 * fifth dominated choice in this project. The couple wanted this: the
 * refusal strains the island's strongest relationship, which makes it a
 * genuine dilemma rather than an arithmetic one.
 * ------------------------------------------------------------------ */

export const MAX_POPULATION = 8;
/** Days before a child grows up. Four, not five: a settled couple's median
 *  first day is 13 of 20, so five leaves nothing. */
export const CHILDHOOD = 4;
/** Days before a refused couple will ask again. */
export const REFUSAL_COOLDOWN = 5;

const procreate: Generator = {
  kind: 'procreate',
  weight(c) {
    if (c.roster.length >= MAX_POPULATION) return 0;
    if (c.threads.has('missing') || c.sickId) return 0;
    const couple = c.settled()[0];
    if (!couple) return 0;
    // Both of them here, both grown up, and neither already minding a baby.
    const a = c.cast.find(v => v.id === couple.a);
    const b = c.cast.find(v => v.id === couple.b);
    if (!a || !b) return 0;
    const busy = c.roster.some(v => v.parents?.includes(a.id) || v.parents?.includes(b.id));
    // A couple who have just been refused do not ask again tomorrow. Without
    // this they asked every single day — 209 refusals per 100 askings — and
    // a decision the player has already made is not a decision.
    if (c.world.active('refused', a.id)) return 0;
    return busy ? 0 : 14;
  },
  build(c) {
    const couple = c.settled()[0]!;
    const a = c.by(couple.a), b = c.by(couple.b);
    const other = c.cast.find(v => v !== a && v !== b) ?? a;
    const since = c.day - couple.since;
    return {
      kind: 'procreate',
      kicker: `Together since day ${couple.since}`,
      title: `${a.name} and ${b.name} want a child`,
      prompt: `${plural(Math.max(1, since), 'day')} and they have not changed their minds. There is room in the camp and they are asking. On this island a child is grown in four days, which nobody has ever explained and nobody is going to.`,
      cast: [a.id, b.id],
      roles: { parentA: a.id, parentB: b.id, other: other.id },
      slots: { SINCE: String(couple.since), DAYS: plural(Math.max(1, since), 'day') },
      options: [
        {
          id: 'yes',
          label: 'They go ahead',
          born: [a.id, b.id],
          effects: [
            { from: a.id, to: b.id, affinity: 14, respect: 6 },
            { from: b.id, to: a.id, affinity: 14, respect: 6 }
          ],
          rations: -6,
          stress: [[a.id, -12], [b.id, -12]],
          memory: null,
          outcome: `${a.name} and ${b.name} are having a child. Here, that takes about an afternoon.`
        },
        {
          id: 'no',
          label: 'Not on this island',
          // The refusal is the point. Without a cost here the card is
          // arithmetic: a child eats and a parent works less, so declining
          // would always win and the arc would never fire.
          effects: [
            { from: a.id, to: other.id, affinity: -18, respect: -8 },
            { from: b.id, to: other.id, affinity: -18, respect: -8 },
            { from: a.id, to: b.id, affinity: -10, respect: 0 }
          ],
          rations: 0,
          stress: [[a.id, 22], [b.id, 22]],
          world: [{ op: 'begin', kind: 'refused', who: a.id, days: REFUSAL_COOLDOWN }],
          memory: { day: c.day, holder: a.id, about: other.id, kind: 'refused', weight: -30 },
          alsoMemory: { day: c.day, holder: b.id, about: other.id, kind: 'refused', weight: -30 },
          outcome: `They were told the island cannot carry it.`
        }
      ]
    };
  }
};

/** A child whose parents are not both here any more.
 *
 *  Exile, seclusion, going missing and dying all do this, so the game had
 *  four ways to orphan a child before it had any way to respond to one.
 *
 *  If somebody volunteers they take the childcare penalty and earn the
 *  island's regard for it — cost borne for others, which is the principle
 *  standing already runs on. If nobody does, everybody carries a little of
 *  it and the child's own tension rises: raised by committee, so they grow
 *  up contradicting themselves. Inheritance plus circumstance, and it costs
 *  one line. */
const orphan: Generator = {
  kind: 'orphan',
  weight(c) {
    return c.orphans().length ? 32 : 0;
  },
  build(c) {
    const kid = c.orphans()[0]!;
    const gone = (kid.parents ?? [])
      .map(id => c.roster.find(v => v.id === id))
      .filter((v): v is Villager => !!v);
    // Whoever liked the parents most is the one who would offer.
    const willing = [...c.cast]
      .filter(v => v.maturesOn === null)
      .sort((a, b) => {
        const score = (x: Villager) => gone.reduce((n, p) => n + c.rel.get(x.id, p.id).affinity, 0)
          + x.axes.loyalty * 40;
        return score(b) - score(a);
      });
    const taker = willing[0]!;
    const other = willing[1] ?? taker;
    return {
      kind: 'orphan',
      kicker: 'The camp · somebody has to',
      title: `${kid.name} has nobody`,
      prompt: `${gone.map(v => v.name).join(' and ') || 'Both parents'} are not here any more and ${kid.name} is too small to be left.`,
      cast: [taker.id],
      roles: { taker: taker.id, other: other.id, child: kid.id },
      slots: { CHILD: kid.name },
      options: [
        {
          id: 'take',
          label: `${taker.name} takes them in`,
          adopts: { child: kid.id, by: taker.id },
          acclaims: { subject: taker.id, severity: 0.75 },
          effects: c.cast.filter(v => v !== taker)
            .map(v => ({ from: v.id, to: taker.id, affinity: 8, respect: 0 })),
          rations: 0,
          stress: [[taker.id, 18]],
          memory: null,
          outcome: `${taker.name} took ${kid.name} in.`
        },
        {
          id: 'share',
          label: 'Everyone pitches in',
          // Nobody's job, so nobody does it properly.
          adopts: { child: kid.id, by: null },
          effects: [], rations: -3,
          stress: c.cast.filter(v => v.maturesOn === null)
            .map(v => [v.id, 8] as [VillagerId, number]),
          memory: null,
          outcome: `${kid.name} is everybody's problem, which means nobody's.`
        }
      ]
    };
  }
};

/* ------------------------------------------------------------------ *
 * Arcs that test the limits of a relationship (D51).
 *
 * Every arc before these started from a grudge or an accident. These go
 * after what the player has built: a debt of gratitude, a friendship, a
 * settled couple. The camaraderie headline scores friendships, so the
 * threats are aimed at friendships — the player should have something to
 * lose, and should usually be the one who decides to lose it.
 * ------------------------------------------------------------------ */

/** Gratitude heavy enough that someone would think to call it in. */
export const FAVOUR_DEBT = 26;
/** What a refused favour turns into, relative to the debt it was. Larger
 *  than one: "after everything I did" is worse than never having helped. */
export const FLIP_GAIN = 1.3;

/** Pure: a debtor whose creditor is feuding with the debtor's own friend.
 *  The dilemma only exists when all three edges are real. */
function favourDue(c: Ctx): { d: Villager; cr: Villager; e: Villager; m: Memory } | null {
  let best: { d: Villager; cr: Villager; e: Villager; m: Memory } | null = null;
  for (const m of c.memories) {
    if (m.weight < FAVOUR_DEBT || m.day >= c.day) continue;
    const d = c.cast.find(v => v.id === m.holder), cr = c.cast.find(v => v.id === m.about);
    if (!d || !cr || c.world.has('favour', `${d.id}>${cr.id}`)) continue;
    for (const e of c.cast) {
      if (e === d || e === cr) continue;
      if (c.rel.worst(cr.id, e.id) > HOSTILE || c.rel.worst(d.id, e.id) < FRIEND) continue;
      if (!best || m.weight > best.m.weight) best = { d, cr, e, m };
    }
  }
  return best;
}

const favour: Generator = {
  kind: 'favour',
  weight: c => (favourDue(c) ? 14 : 0),
  build(c) {
    const { d, cr, e, m } = favourDue(c)!;
    const what = MEMORY_PHRASE[m.kind] ?? 'what they did';
    // Talking a creditor out of their own feud: loyalty does the talking,
    // and it is easier with someone who is fond of you.
    const odds = Math.round(Math.max(10, Math.min(80,
      30 + d.axes.loyalty * 30 + c.rel.get(cr.id, d.id).affinity / 4)));
    const works = c.rng() * 100 < odds;
    const done: WorldOp[] = [{ op: 'build', kind: 'favour', owner: `${d.id}>${cr.id}` }];
    return {
      kind: 'favour',
      kicker: `Burn book · a debt from ${ago(m.since ?? m.day, c.day)}`,
      title: `${cr.name} is calling it in`,
      prompt: `${d.name} has owed ${cr.name} for ${what} ${forHowLong(m.since ?? m.day, c.day)}. Tonight ${cr.name} wants it paid back: ${d.name} is to say, in front of everyone, that ${e.name} is the problem on this island. ${d.name} and ${e.name} are friends.`,
      cast: [d.id, cr.id, e.id],
      roles: { debtor: d.id, creditor: cr.id, friend: e.id, other: e.id },
      slots: { MEM: what, DAY: String(m.since ?? m.day), ODDS: `${odds}%` },
      options: [
        {
          id: 'back',
          label: `${d.name} backs ${cr.name}`,
          world: done,
          flips: { holder: d.id, about: cr.id, kind: m.kind, to: 'paid' },
          humiliates: { subject: e.id, severity: 0.45 },
          effects: [
            { from: e.id, to: d.id, affinity: -34, respect: -12 },
            { from: d.id, to: e.id, affinity: -10, respect: 0 },
            { from: cr.id, to: d.id, affinity: 22, respect: 10 },
            { from: d.id, to: cr.id, affinity: 10, respect: 0 }
          ],
          rations: 0,
          stress: [[d.id, 16], [e.id, 18]],
          memory: { day: c.day, holder: e.id, about: d.id, kind: 'turnedon', weight: -38 },
          outcome: `${d.name} said it. ${e.name} heard every word.`
        },
        {
          id: 'refuse',
          label: `${d.name} refuses`,
          world: done,
          // The debt does not vanish, it turns. Same event, same day, now a
          // grievance the creditor holds — "after everything".
          flips: { holder: d.id, about: cr.id, kind: m.kind, to: 'grievance' },
          effects: [
            { from: cr.id, to: d.id, affinity: -28, respect: -10 },
            { from: e.id, to: d.id, affinity: 14, respect: 8 },
            { from: d.id, to: e.id, affinity: 6, respect: 0 }
          ],
          rations: 0,
          stress: [[d.id, 12], [cr.id, 16]],
          memory: null,
          alsoMemory: { day: c.day, holder: e.id, about: d.id, kind: 'stoodby', weight: 22 },
          outcome: `${d.name} would not say it. ${cr.name} has stopped counting the debt as a debt.`
        },
        {
          id: 'talk',
          label: `${d.name} tries to talk ${cr.name} down`,
          threadKey: works ? 'favour.talk.ok' : 'favour.talk.fail',
          world: done,
          flips: works ? { holder: d.id, about: cr.id, kind: m.kind, to: 'paid' } : null,
          acclaims: works ? { subject: d.id, severity: 0.5 } : null,
          effects: works
            ? [
                { from: cr.id, to: e.id, affinity: 24, respect: 6 },
                { from: e.id, to: cr.id, affinity: 18, respect: 4 },
                { from: cr.id, to: d.id, affinity: 6, respect: 8 }
              ]
            : [
                { from: cr.id, to: d.id, affinity: -16, respect: -6 },
                { from: e.id, to: d.id, affinity: -12, respect: -4 }
              ],
          rations: 0,
          offWork: [d.id],
          stress: [[d.id, 20]],
          memory: null,
          outcome: works
            ? `${d.name} talked ${cr.name} out of it, and maybe out of the feud.`
            : `${d.name} tried to make peace and annoyed both of them.`
        }
      ]
    };
  }
};

/** Grievance at which one side of a feud stops asking and starts demanding. */
export const ULTIMATUM_GRIEVANCE = 100;
const ULTIMATUM_EARLIEST = 5;
/** Days the player can buy. Mediation in that window is the way out. */
export const ULTIMATUM_WINDOW = 3;

/** Grievance one villager holds about another, one direction only. */
const heldBy = (c: Ctx, a: Villager, b: Villager): number =>
  c.memories.filter(m => m.holder === a.id && m.about === b.id && m.weight < 0)
    .reduce((n, m) => n - m.weight, 0);

interface Demand { holder: Villager; target: Villager; witness: Villager; g: number }

/** Pure: who would demand whose exile, and whose friend has to watch. */
function demand(c: Ctx): Demand | null {
  if (c.day < ULTIMATUM_EARLIEST || c.cast.length <= 5) return null;
  if (c.threads.has('ultimatum') || c.threads.has('seclusion') || c.threads.has('missing')) return null;
  let best: Demand | null = null;
  for (const a of c.cast) for (const b of c.cast) {
    if (a.id >= b.id || c.rel.worst(a.id, b.id) > HOSTILE) continue;
    const g = grievanceBetween(c, a, b);
    if (g < ULTIMATUM_GRIEVANCE) continue;
    const [holder, target] = heldBy(c, a, b) >= heldBy(c, b, a) ? [a, b] : [b, a];
    if (c.world.has('ultimatum', holder.id)) continue;
    const witness = c.cast
      .filter(v => v !== holder && v !== target && c.rel.worst(v.id, target.id) >= FRIEND)
      .sort((x, y) => c.rel.worst(y.id, target.id) - c.rel.worst(x.id, target.id))[0];
    if (!witness) continue;
    if (!best || g > best.g) best = { holder, target, witness, g };
  }
  return best;
}

/** Pure: an ultimatum whose three days are up, with everybody still here. */
function dueDemand(c: Ctx): Demand | null {
  const t = c.threads.active('ultimatum')[0];
  if (!t || c.threads.age(t, c.day) < ULTIMATUM_WINDOW) return null;
  const holder = c.cast.find(v => v.id === t.subject);
  const target = c.cast.find(v => v.id === t.state.target);
  if (!holder || !target) return null;
  const witness = c.roster.find(v => v.id === t.state.witness) ?? c.cast.find(v => v !== holder && v !== target)!;
  return { holder, target, witness, g: grievanceBetween(c, holder, target) };
}

const ultimatum: Generator = {
  kind: 'ultimatum',
  weight: c => (dueDemand(c) ? 45 : demand(c) ? 16 : 0),
  build(c) {
    const due = dueDemand(c);
    const { holder, target, witness, g } = due ?? demand(c)!;
    const close: ThreadOp[] = [{ op: 'close', kind: 'ultimatum', subject: holder.id }];
    const canExile = c.cast.length > 5;
    const sinceWitness = c.memories.find(m => m.holder === holder.id && m.about === target.id && m.weight < 0);
    const exile: Option = {
      id: 'exile',
      label: `Send ${target.name} away`,
      exiles: target.id,
      thread: due ? close : [],
      world: [{ op: 'build', kind: 'ultimatum', owner: holder.id }],
      effects: [
        { from: witness.id, to: holder.id, affinity: -32, respect: -14 },
        { from: holder.id, to: witness.id, affinity: -6, respect: 0 }
      ],
      rations: 0,
      stress: [[holder.id, -20], [witness.id, 28]],
      memory: { day: c.day, holder: witness.id, about: holder.id, kind: 'ultimatum', weight: -42 },
      outcome: `${target.name} was put on the boat. ${witness.name} watched it go.`
    };
    const leave: Option = {
      id: 'leave',
      label: `${holder.name} can go, then`,
      thread: [...(due ? close : []),
        { op: 'open', kind: 'seclusion', subject: holder.id, days: 4, state: { proud: false } }],
      world: [{ op: 'build', kind: 'ultimatum', owner: holder.id }],
      // The island sides by how it felt about the one leaving, and the
      // person left behind takes the blame from that side.
      // Walking out is not free just because nobody was sent away. The
      // leaver's friends blame the one who stayed, and the closest of them
      // keeps blaming them: concentrated, or it washes out (D20).
      effects: c.cast.filter(v => v !== holder && v !== target && c.rel.get(v.id, holder.id).affinity > 20)
        .map(v => ({ from: v.id, to: target.id, affinity: -24, respect: -6 })),
      rations: 0,
      stress: [[holder.id, 20], [target.id, 16]],
      memory: { day: c.day, holder: holder.id, about: target.id, kind: 'ultimatum', weight: -30 },
      alsoMemory: (() => {
        const friend = c.cast.filter(v => v !== holder && v !== target)
          .sort((x, y) => c.rel.get(y.id, holder.id).affinity - c.rel.get(x.id, holder.id).affinity)[0];
        return friend && c.rel.get(friend.id, holder.id).affinity > 20
          ? { day: c.day, holder: friend.id, about: target.id, kind: 'ultimatum', weight: -30 } : null;
      })(),
      outcome: `${holder.name} took a blanket and walked up the ridge.`
    };
    const stall: Option = {
      id: 'stall',
      label: 'Give it three days',
      thread: [{ op: 'open', kind: 'ultimatum', subject: holder.id, days: ULTIMATUM_WINDOW,
                 state: { target: target.id, witness: witness.id } }],
      // Once is a crisis. The same demand again after a peace is made is
      // a loop, and a peace the game immediately revokes means nothing.
      world: [{ op: 'build', kind: 'ultimatum', owner: holder.id }],
      effects: [{ from: holder.id, to: target.id, affinity: -8, respect: 0 }],
      rations: 0,
      stress: [[holder.id, 16], [target.id, 10]],
      memory: null,
      outcome: `${holder.name} agreed to three days. Nobody thinks that is long enough.`
    };
    const bluff: Option = {
      id: 'bluff',
      label: `Call the bluff`,
      thread: close,
      world: [{ op: 'build', kind: 'ultimatum', owner: holder.id }],
      humiliates: { subject: holder.id, severity: 0.6 },
      effects: [{ from: holder.id, to: target.id, affinity: -20, respect: -6 }],
      rations: 0,
      stress: [[holder.id, 30]],
      memory: { day: c.day, holder: holder.id, about: target.id, kind: 'ultimatum', weight: -34 },
      outcome: `Nobody went anywhere. ${holder.name} has to sit at the same fire as ${target.name} and everybody knows it.`
    };
    // A population gate counts who LEAVES (CLAUDE.md): three days on, the
    // camp may have shrunk, and walking out must not take it below four.
    const canLeave = c.cast.length - 1 >= 4;
    const options = due
      ? [...(canExile ? [exile] : []), ...(canLeave ? [leave] : []), bluff]
      : [...(canExile ? [exile] : [bluff]), ...(canLeave ? [leave] : []), stall];
    return {
      kind: 'ultimatum',
      kicker: due ? 'The camp · three days are up' : `Burn book · ${Math.round(g)} and counting`,
      title: due ? `${holder.name} has not changed their mind` : `It is ${target.name} or ${holder.name}`,
      prompt: (due
        ? `Three days, and ${holder.name} is still standing by the fire with a bag packed. `
        : `${holder.name} has not let go of ${sinceWitness ? MEMORY_PHRASE[sinceWitness.kind] ?? 'it' : 'it'} and said it in front of everyone tonight: ${target.name} goes, or ${holder.name} does. `)
        + `${pairHistory(c, holder, target, sinceWitness ? MEMORY_PHRASE[sinceWitness.kind] : undefined)} `.replace(/^ $/, '')
        + `${witness.name}, who would follow ${target.name} anywhere, has not said a word.`,
      cast: [holder.id, target.id, witness.id],
      roles: { holder: holder.id, target: target.id, witness: witness.id, other: witness.id },
      slots: { WEIGHT: String(Math.round(g)) },
      options
    };
  }
};

/** Last day a storm can strand anyone and still leave time for whatever
 *  they come back with. The island is twenty days (D33). */
const STORM_LATEST = 16;
const STORM_EARLIEST = 6;
/** Nights at the cove. */
export const COVE_DAYS = 2;

/** Pure: a settled couple, one of them, and the person they might come
 *  back closer to. The partner who goes is whichever has more spark with
 *  someone else — the risk is real, and the card can say why. */
function stormFor(c: Ctx): { a: Villager; b: Villager; third: Villager } | null {
  if (c.day < STORM_EARLIEST || c.day > STORM_LATEST || c.world.has('storm', 'island')) return null;
  if (c.threads.has('missing') || c.threads.has('seclusion') || c.threads.has('cove')) return null;
  // Two go to the cove, so the camp needs six to keep four. Measured: after
  // an exile, the storm took a five-person camp down to three.
  if (c.cast.length < 6) return null;
  let best: { a: Villager; b: Villager; third: Villager; s: number } | null = null;
  for (const couple of c.settled()) {
    const x = c.cast.find(v => v.id === couple.a), y = c.cast.find(v => v.id === couple.b);
    if (!x || !y) continue;
    for (const [a, b] of [[x, y], [y, x]] as const)
      for (const t of c.cast) {
        if (t === a || t === b) continue;
        if (c.rel.worst(t.id, a.id) <= -20 || c.rel.worst(t.id, b.id) <= HOSTILE) continue;
        const s = spark(a.core, t.core) + c.rel.worst(t.id, a.id) / 200;
        if (!best || s > best.s) best = { a, b, third: t, s };
      }
  }
  return best;
}

const storm: Generator = {
  kind: 'storm',
  weight: c => (stormFor(c) ? 10 : 0),
  build(c) {
    const { a, b, third } = stormFor(c)!;
    const done: WorldOp[] = [{ op: 'build', kind: 'storm', owner: 'island' }];
    return {
      kind: 'storm',
      kicker: `The cove · ${a.name} and ${b.name}, together since day ${c.settled().find(s => [s.a, s.b].includes(a.id))?.since ?? c.day}`,
      title: 'A storm is coming in',
      prompt: `Somebody has to sit out the night at the cove and keep the boat shed standing, and it will take two. ${a.name} knows the boats. ${third.name} knows the cove. Nobody has said anything about ${b.name}.`,
      cast: [a.id, third.id, b.id],
      roles: { goer: a.id, third: third.id, partner: b.id, other: b.id },
      options: [
        {
          id: 'both',
          label: `Send ${a.name} and ${third.name}`,
          world: done,
          thread: [
            { op: 'open', kind: 'cove', subject: a.id, days: COVE_DAYS, state: { with: third.id, partner: b.id } },
            { op: 'open', kind: 'cove', subject: third.id, days: COVE_DAYS, state: { with: a.id, partner: b.id, mirror: true } }
          ],
          effects: [{ from: b.id, to: third.id, affinity: -4, respect: 0 }],
          rations: 0,
          stress: [[a.id, 10], [third.id, 10], [b.id, 8]],
          memory: null,
          outcome: `${a.name} and ${third.name} went down to the cove as the rain started.`
        },
        {
          id: 'one',
          label: `Send ${third.name} alone`,
          world: done,
          effects: [
            { from: third.id, to: a.id, affinity: -10, respect: -4 },
            { from: third.id, to: b.id, affinity: -8, respect: 0 }
          ],
          rations: -Math.round(c.cast.length * 0.8),
          stress: [[third.id, 22]],
          memory: { day: c.day, holder: third.id, about: a.id, kind: 'storm', weight: -16 },
          outcome: `${third.name} held half the shed together alone and came back soaked and furious.`
        },
        {
          id: 'none',
          label: 'Let the storm have it',
          world: done,
          effects: [],
          rations: -(2 * c.cast.length + 2),
          stress: [],
          memory: null,
          outcome: 'The boat shed went into the sea, and the stores in it.'
        }
      ]
    };
  }
};

/** Pure: a secret from the cove, in one of its two states. */
const secretFor = (c: Ctx, state: 'unasked' | 'exposed') => c.threads.active('secret').find(t => {
  const a = c.cast.some(v => v.id === t.subject), b = c.cast.some(v => v.id === t.state.partner);
  if (!a || !b) return false;
  return state === 'unasked' ? !t.state.asked : !!t.state.exposed;
});

const confession: Generator = {
  kind: 'confession',
  weight: c => (secretFor(c, 'unasked') ? 45 : 0),
  build(c) {
    const t = secretFor(c, 'unasked')!;
    const a = c.by(t.subject), b = c.by(t.state.partner as VillagerId), third = c.by(t.state.with as VillagerId);
    return {
      kind: 'confession',
      kicker: `The camp · after the cove`,
      title: `${b.name} asks what happened at the cove`,
      prompt: `${a.name} and ${third.name} have barely looked at each other since they came back, which is its own kind of looking. ${b.name} has asked once, quietly, and is waiting.`,
      cast: [a.id, b.id, third.id],
      roles: { goer: a.id, partner: b.id, third: third.id, other: third.id },
      options: [
        {
          id: 'tell',
          label: `${a.name} tells the truth`,
          thread: [{ op: 'close', kind: 'secret', subject: a.id }],
          effects: [
            { from: b.id, to: a.id, affinity: -30, respect: -8 },
            { from: b.id, to: third.id, affinity: -36, respect: -10 },
            { from: a.id, to: b.id, affinity: -6, respect: 0 }
          ],
          rations: 0,
          stress: [[b.id, 26], [a.id, 14]],
          memory: { day: c.day, holder: b.id, about: third.id, kind: 'thecove', weight: -34 },
          alsoMemory: { day: c.day, holder: b.id, about: a.id, kind: 'thecove', weight: -22 },
          outcome: `${a.name} told ${b.name} everything. It was not much, and it was enough.`
        },
        {
          id: 'deny',
          label: `${a.name} says nothing happened`,
          thread: [
            { op: 'set', kind: 'secret', subject: a.id, key: 'asked', value: true },
            { op: 'set', kind: 'secret', subject: a.id, key: 'denied', value: true }
          ],
          effects: [{ from: a.id, to: b.id, affinity: -4, respect: 0 }],
          rations: 0,
          stress: [[a.id, 18], [third.id, 10]],
          memory: null,
          outcome: `"Nothing happened," ${a.name} said. ${third.name} heard it from across the fire.`
        }
      ]
    };
  }
};

const foundout: Generator = {
  kind: 'foundout',
  weight: c => (secretFor(c, 'exposed') ? 50 : 0),
  build(c) {
    const t = secretFor(c, 'exposed')!;
    const a = c.by(t.subject), b = c.by(t.state.partner as VillagerId), third = c.by(t.state.with as VillagerId);
    const close: ThreadOp[] = [{ op: 'close', kind: 'secret', subject: a.id }];
    return {
      kind: 'foundout',
      kicker: 'The camp · it comes out',
      title: `${b.name} knows about the cove`,
      prompt: `It came out the way these things do, in a joke somebody did not realise was a joke. ${b.name} knows, and knows ${a.name} looked straight at them and lied.`,
      cast: [a.id, b.id, third.id],
      roles: { goer: a.id, partner: b.id, third: third.id, other: third.id },
      options: [
        {
          id: 'public',
          label: `${b.name} has it out in front of everyone`,
          thread: close,
          humiliates: { subject: a.id, severity: 0.65 },
          effects: [
            { from: b.id, to: a.id, affinity: -46, respect: -20 },
            { from: b.id, to: third.id, affinity: -44, respect: -12 },
            { from: third.id, to: b.id, affinity: -12, respect: 0 }
          ],
          rations: 0,
          stress: [[a.id, 30], [b.id, 24], [third.id, 20]],
          memory: { day: c.day, holder: b.id, about: a.id, kind: 'lied', weight: -50 },
          alsoMemory: { day: c.day, holder: b.id, about: third.id, kind: 'thecove', weight: -36 },
          outcome: `${b.name} said it all, loudly, and the whole camp heard what ${a.name} did.`
        },
        {
          id: 'private',
          label: `${b.name} says nothing, to anyone`,
          thread: close,
          effects: [
            { from: b.id, to: a.id, affinity: -60, respect: -16 },
            { from: b.id, to: third.id, affinity: -30, respect: -6 },
            { from: a.id, to: b.id, affinity: -10, respect: 0 }
          ],
          rations: 0,
          stress: [[b.id, 40], [a.id, 16]],
          memory: { day: c.day, holder: b.id, about: a.id, kind: 'lied', weight: -58 },
          outcome: `${b.name} did not raise it. ${b.name} has not looked at ${a.name} since.`
        }
      ]
    };
  }
};

/** What a card does for the island's story, for shaping a day (D66). A
 *  day aims for one of each of the first three, lighter moments between;
 *  anything due (a crisis, the next beat of a running arc) overrides. */
export type StoryRole = 'continuation' | 'development' | 'conflict' | 'light';
export const STORY_ROLE: Record<CardKind, StoryRole> = {
  payback: 'continuation', dinner: 'continuation', returning: 'continuation', confession: 'continuation',
  foundout: 'continuation', favour: 'continuation', newcomer: 'continuation', ultimatum: 'continuation',
  missing: 'continuation', reckoning: 'continuation', orphan: 'continuation', sickness: 'continuation', campaign: 'continuation',
  promise: 'development', procreate: 'development', storm: 'development', seclusion: 'development',
  yes: 'development', credit: 'development', basket: 'development', mediation: 'development', blanket: 'development',
  grudge: 'conflict', exposure: 'conflict', labour: 'conflict', cleanse: 'conflict', knife: 'conflict', vanishing: 'conflict',
  spectacle: 'light', vanity: 'light'
};

export const GENERATORS: Generator[] = [
  labour, vanity, cleanse, mediation, grudge, sickness, spectacle, exposure,
  vanishing, missing, seclusion, newcomer, returning, knife, reckoning,
  procreate, orphan, favour, ultimatum, storm, confession, foundout, payback,
  yes, promise, basket, dinner, credit, campaign, blanket
];

export interface ForecastEntry {
  id: VillagerId;
  /** Rounded MEAN of this villager's affinity changes, not the sum. */
  delta: number;
  /** How many of their relationships move. */
  count: number;
}

/** What the card shows before the player commits.
 *
 *  Summing across targets was wrong and unreadable: one villager feeling +30
 *  toward three different people is not "+90" toward anything, and the trek
 *  reported "-110". The mean plus a count says the same thing truthfully. */
export function forecast(o: Option, limit = 3): { entries: ForecastEntry[]; more: number } {
  const acc = new Map<VillagerId, { sum: number; n: number }>();
  for (const e of o.effects) {
    const a = acc.get(e.from) ?? { sum: 0, n: 0 };
    a.sum += e.affinity; a.n++;
    acc.set(e.from, a);
  }
  const all = [...acc.entries()]
    .map(([id, a]) => ({ id, delta: Math.round(a.sum / a.n), count: a.n }))
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  return { entries: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}

export { pick, nameOf };
