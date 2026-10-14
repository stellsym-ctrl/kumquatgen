/* ------------------------------------------------------------------ *
 * Onboarding: naming and trait assignment are ONE flow.
 *
 * The comedy is not in naming your roommate. It is in making your
 * roommate the Main Character. So a slot is a name AND two traits,
 * filled on the same screen, and the player is shown what the cast
 * will do to itself before they commit.
 * ------------------------------------------------------------------ */

import type { Trait, TraitId, Quadrant } from './traits.ts';
import { friction, spark, stagnation } from './traits.ts';
import { makeVillager, type Villager } from './villager.ts';
import { normalizeName, duplicateWarning, seedNames, CANONICAL, type CastMode } from './names.ts';
import { Relations } from './relations.ts';
import { range, type Rng } from '../core/rng.ts';
import traitData from '../content/traits.json' with { type: 'json' };

export const TRAITS = traitData.traits;
export const TRAIT_TABLE: Record<TraitId, Trait> = Object.fromEntries(
  TRAITS.map(t => [t.id, t as Trait])
);
export const traitQuadrant = (id: TraitId): Quadrant | undefined => TRAIT_TABLE[id]?.quadrant;
export const traitName = (id: TraitId) => TRAITS.find(t => t.id === id)?.name ?? id;

export const CAST_SIZE = 6;
export const TRAITS_PER_VILLAGER = 2;
/** With 93 traits a per-trait cap is meaningless. The constraint that still
 *  matters is QUADRANT balance: six villagers from one corner is one joke
 *  repeated, and an island with no restrained villager never gets any work
 *  done. */
/** At six villagers. Scaled with the cast by `quadrantCap()` so an
 *  eight-person island cannot be five Hostiles and still pass. */
export const MAX_PER_QUADRANT = 3;
/** Best spark on the island below which romance effectively cannot happen. */
export const NO_ROMANCE = 0.22;
export const quadrantCap = (population: number): number =>
  Math.max(2, Math.round(population / 2));
export const MIN_QUADRANTS = 2;

export interface Slot {
  name: string;
  traits: TraitId[];
  look: Villager['look'];
  home: string;
}

const LOOKS: Villager['look'][] = [
  { hair:'crop',  hairCol:'#2E2117', skin:'#C98A5E', shirt:'#C2543A', dark:'#3C4A5A' },
  { hair:'long',  hairCol:'#1E1512', skin:'#A5693C', shirt:'#B5417A', dark:'#2E3440' },
  { hair:'bob',   hairCol:'#36281C', skin:'#E0AE82', shirt:'#4C7FA8', dark:'#45503C' },
  { hair:'curls', hairCol:'#6B3A1E', skin:'#F0C49A', shirt:'#7A5BA8', dark:'#3A4450' },
  { hair:'cap',   hairCol:'#4A4036', skin:'#D79B6E', shirt:'#2E8468', dark:'#4A4236' },
  { hair:'bun',   hairCol:'#8A5A22', skin:'#F2CDA6', shirt:'#D8A227', dark:'#3E4A42' },
  // Seven and eight: the arrivals. A newcomer walks in while somebody is
  // in seclusion, so the island can reach eight.
  { hair:'crop',  hairCol:'#141414', skin:'#8E5A33', shirt:'#2F6F8F', dark:'#333F4A' },
  { hair:'long',  hairCol:'#A8742E', skin:'#EFD2B4', shirt:'#6B9440', dark:'#44483A' }
];
// Eight, because seclusion brings a newcomer and the population can reach it.
const HOMES = ['fields', 'camp', 'beach', 'camp', 'ridge', 'dock', 'fields', 'beach'];

/** The canonical cast. Used verbatim for the daily island, and as editable
 *  defaults everywhere else — six blank fields is the highest-friction
 *  screen in the game, and most of a TikTok click is lost on it. */
const CANONICAL_TRAITS: TraitId[][] = [
  ['competitive', 'critical'],      // Marcus  - The Nightmare, keeps score
  ['dramatic', 'flamboyant'],       // Priya   - The Menace, needs the spotlight
  ['lowkey', 'unassuming'],         // Dev     - The Wall, does the minimum
  ['compassionate', 'supportive'],  // Faye    - The Sweetheart, the mediator
  ['reliable', 'blunt'],            // Otto    - The Cold Front, dependable and rude
  ['cheerful', 'adventurous']       // Bea     - The Firework, warm and loud
];

export function defaultSlots(mode: CastMode, chosen: readonly string[] = [], size = 6): Slot[] {
  const names = seedNames(mode, chosen).slice(0, size);
  return names.map((name, i) => ({
    name,
    traits: [...CANONICAL_TRAITS[i % CANONICAL_TRAITS.length]!],
    look: { ...LOOKS[i % LOOKS.length]! },
    home: HOMES[i % HOMES.length]!
  }));
}

/** Parse a cast spec shared by every entry point:
 *    "Dylan,Sam,Ash"                       names only, canonical traits
 *    "Dylan:mainchar+shortfuse,Sam:..."    names and traits
 *  Missing slots fall back to the canonical defaults, so a partial spec
 *  still produces a playable island. */
export function parseCast(spec: string, mode: CastMode): Slot[] {
  const base = defaultSlots(mode);
  const parts = spec.split(',').map(x => x.trim()).filter(Boolean);
  if (!parts.length) return base;
  return base.map((b, i) => {
    const part = parts[i];
    if (!part) return b;
    const [rawName, rawTraits] = part.split(':');
    return {
      ...b,
      name: (rawName ?? '').trim() || b.name,
      traits: rawTraits
        ? rawTraits.split('+').map(t => t.trim()).filter(Boolean)
        : [...b.traits]
    };
  });
}

/* --------------------------- validation ---------------------------- */

export interface SetupIssue { slot: number | null; level: 'error' | 'warning'; message: string }

export function validateSetup(slots: Slot[], mode: CastMode): SetupIssue[] {
  const out: SetupIssue[] = [];
  if (mode === 'daily') {
    const canon = defaultSlots('daily');
    const tampered = slots.some((s, i) =>
      s.name !== canon[i]!.name || s.traits.join() !== canon[i]!.traits.join());
    if (tampered) out.push({ slot: null, level: 'error',
      message: 'The daily island is the same for everyone. Names and traits are fixed.' });
    return out;
  }

  slots.forEach((s, i) => {
    const v = normalizeName(s.name);
    if (!v.ok) out.push({ slot: i, level: 'error', message: v.reason });
    if (s.traits.length !== TRAITS_PER_VILLAGER)
      out.push({ slot: i, level: 'error', message: `Pick exactly ${TRAITS_PER_VILLAGER} traits.` });
    if (new Set(s.traits).size !== s.traits.length)
      out.push({ slot: i, level: 'error', message: 'Two different traits, not the same one twice.' });
    for (const t of s.traits)
      if (!TRAIT_TABLE[t]) out.push({ slot: i, level: 'error', message: `Unknown trait ${t}.` });
  });

  // A villager belongs to the quadrant both traits share, if they share one.
  const quads = new Map<Quadrant, number>();
  const present = new Set<Quadrant>();
  for (const s of slots) {
    const qs = s.traits.map(traitQuadrant).filter((q): q is Quadrant => !!q);
    for (const q of qs) present.add(q);
    if (qs.length === 2 && qs[0] === qs[1]) quads.set(qs[0]!, (quads.get(qs[0]!) ?? 0) + 1);
  }
  const cap = quadrantCap(slots.length);
  for (const [q, n] of quads)
    if (n > cap)
      out.push({ slot: null, level: 'error',
        message: `${n} villagers are pure ${q}. Maximum ${cap} — one joke repeated is not a cast.` });
  if (present.size < MIN_QUADRANTS)
    out.push({ slot: null, level: 'error',
      message: 'Everyone is from the same corner of the chart. Mix at least two.' });

  const dupe = duplicateWarning(slots.map(s => s.name));
  if (dupe) out.push({ slot: null, level: 'warning', message: dupe });
  return out;
}

/* --------------------------- chemistry ----------------------------- */

/** Shown before the player commits, for the same reason decision cards show
 *  a forecast: a bad outcome should read as a miscalculation, not a dice roll. */
export interface Chemistry {
  hottest: { a: string; b: string; score: number } | null;
  mediator: string | null;
  romance: { a: string; b: string; score: number } | null;
  labour: number;          // mean effort, -1..1
  /** Pairs so restrained together that nothing ever happens. */
  dullest: { a: string; b: string; score: number } | null;
  /** Villagers whose two traits sit in opposite corners. */
  conflicted: string[];
  verdicts: string[];
}

export function chemistry(cast: Villager[]): Chemistry {
  let hottest: Chemistry['hottest'] = null;
  let romance: Chemistry['romance'] = null;
  let dullest: Chemistry['dullest'] = null;
  for (const a of cast) for (const b of cast) {
    if (a.id >= b.id) continue;
    const f = friction(a.core, b.core);
    if (!hottest || f > hottest.score) hottest = { a: a.name, b: b.name, score: f };
    const s = spark(a.core, b.core);
    if (!romance || s > romance.score) romance = { a: a.name, b: b.name, score: s };
    const d = stagnation(a.core, b.core);
    if (!dullest || d > dullest.score) dullest = { a: a.name, b: b.name, score: d };
  }
  const med = cast.find(v => v.axes.volatility < -0.15 && v.axes.loyalty > 0.25);
  const labour = cast.reduce((n, v) => n + v.axes.effort, 0) / cast.length;

  const conflicted = cast.filter(v => v.conflicted).map(v => `${v.name} (${v.archetype})`);
  const verdicts: string[] = [];
  if (conflicted.length)
    verdicts.push(conflicted.length === 1
      ? `${conflicted[0]} contradicts themselves. Expect them to surprise you.`
      : `${conflicted.join(' and ')} contradict themselves. Expect them to surprise you.`);
  if (dullest && dullest.score > 0.5)
    verdicts.push(`${dullest.a} and ${dullest.b} will work steadily and give you nothing to watch.`);
  if (!med) verdicts.push('Nobody here can calm anyone down. Mediation will almost always fail.');
  if (labour < -0.2) verdicts.push('Almost nobody will farm. Expect to starve before anyone falls out.');
  if (labour > 0.5) verdicts.push('Everyone works. Rations will be fine and the resentment will be about something else.');
  if (hottest && hottest.score < 0.35)
    verdicts.push('This cast gets along. Peaceful, and probably boring.');
  if (hottest && hottest.score > 0.7)
    verdicts.push(`${hottest.a} and ${hottest.b} will not last the week.`);
  // About one random cast in nine never produces a bond in twenty days,
  // against one in a hundred for the hand-picked six. That is a fair outcome
  // — some groups of six have no chemistry — but the player should be told
  // on the setup screen rather than find out on day twenty.
  if (romance && romance.score < NO_ROMANCE)
    verdicts.push('Nobody here is going to fall in love. Pick someone warmer if you want that.');
  if (!verdicts.length) verdicts.push('A workable island. Something will go wrong, but not immediately.');
  return { hottest, mediator: med?.name ?? null, romance, labour, dullest, conflicted, verdicts };
}

/* -------------------------- opening state -------------------------- *
 * Day one is not noise. Villagers start where the circumplex says they
 * should: people who grate on each other begin further apart, and a pair
 * with real chemistry begins closer. Without this the setup preview
 * promises a reading the simulation never honours.
 * ------------------------------------------------------------------ */

export function initialRelations(cast: Villager[], rng: Rng): Relations {
  const rel = new Relations();
  for (const a of cast) for (const b of cast) {
    if (a === b) continue;
    const f = friction(a.core, b.core);
    const s = spark(a.core, b.core);
    rel.set(a.id, b.id, {
      // The quartic is the short end of the romance arc. Raising the linear
      // term warms the whole island; this only fires for a pair with real
      // chemistry, and lets two people arrive already halfway there — which
      // is what a couple on day two has to look like.
      affinity: 14 - 62 * f + 30 * s + 60 * s ** 4 + range(rng, -9, 9),
      // Respect tracks what the other person is visibly good for.
      respect: 10 + 20 * b.axes.effort - 12 * a.axes.volatility + range(rng, -10, 10)
    });
  }
  return rel;
}

/* ----------------------------- build ------------------------------- */

/** A valid island of six, drawn at random.
 *
 *  Needed because the daily cast is fixed, so every measurement taken on it
 *  describes one set of six personalities rather than the game. The romance
 *  arc looked near-deterministic for exactly that reason: a spread of 5 to
 *  28 days across seeds was events moving one chemistry, not chemistry
 *  varying. It is also what The Void will hand people — an adopted villager
 *  arrives with whatever traits they left home with, so balance has to hold
 *  for trait pairs nobody chose on purpose.
 *
 *  Rejection sampling against the same rules the setup screen enforces. */
export function randomCast(rng: Rng, mode: CastMode = 'personal', size = 6): Slot[] {
  const base = defaultSlots(mode, [], size);
  const ids = TRAITS.map(t => t.id);
  for (let attempt = 0; attempt < 200; attempt++) {
    const slots: Slot[] = base.map(b => {
      let a = ids[Math.floor(rng() * ids.length)]!;
      let c = ids[Math.floor(rng() * ids.length)]!;
      while (c === a) c = ids[Math.floor(rng() * ids.length)]!;
      return { ...b, traits: [a, c] };
    });
    if (!validateSetup(slots, mode).some(i => i.level === 'error')) return slots;
  }
  return base;
}

/** Seed one new villager's edges into an island that is already running.
 *
 *  `initialRelations` runs once at setup, so until now there was no way to
 *  add anybody mid-game — which both The Void and the seclusion newcomer
 *  need. Same chemistry as day one, applied only to the new pairs: the
 *  existing island's relationships are not touched.
 *
 *  Deliberately no memories and no standing history. A newcomer is
 *  unremarkable until they do something, and RECENTRE will pull their
 *  standing toward the island's own mean within a couple of days. */
export function joinIsland(
  cast: Villager[], rel: Relations, arrival: Villager, rng: Rng
): void {
  // Mutates `cast` on purpose — the director's roster is the live one.
  for (const other of cast) {
    if (other.id === arrival.id) continue;
    for (const [a, b] of [[arrival, other], [other, arrival]] as const) {
      const f = friction(a.core, b.core);
      const sp = spark(a.core, b.core);
      rel.set(a.id, b.id, {
        // A shade cooler than day one in both directions: nobody has any
        // history with the stranger yet, in either direction.
        affinity: (14 - 62 * f + 30 * sp + 60 * sp ** 4) * 0.7 + range(rng, -8, 8),
        respect: (10 + 20 * b.axes.effort - 10 * a.axes.volatility) * 0.6 + range(rng, -8, 8)
      });
    }
  }
  cast.push(arrival);
}

export function buildCast(slots: Slot[], mode: CastMode): Villager[] {
  const issues = validateSetup(slots, mode).filter(i => i.level === 'error');
  if (issues.length) throw new Error(issues.map(i => i.message).join(' '));
  return slots.map((s, i) => {
    const v = normalizeName(s.name);
    return makeVillager(
      `v${i}`,
      v.ok ? v.name : CANONICAL[i]!,
      [s.traits[0]!, s.traits[1]!],
      TRAIT_TABLE,
      s.look,
      s.home
    );
  });
}
