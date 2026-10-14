/* ------------------------------------------------------------------ *
 * Onboarding: naming and trait assignment are ONE flow.
 *
 * The comedy is not in naming your roommate. It is in making your
 * roommate the Main Character. So a slot is a name AND two traits,
 * filled on the same screen, and the player is shown what the cast
 * will do to itself before they commit.
 * ------------------------------------------------------------------ */

import type { Axes, TraitId } from './traits.ts';
import { friction, spark } from './traits.ts';
import { makeVillager, type Villager } from './villager.ts';
import { normalizeName, duplicateWarning, seedNames, CANONICAL, type CastMode } from './names.ts';
import traitData from '../content/traits.json' with { type: 'json' };

export const TRAITS = traitData.traits;
export const TRAIT_TABLE: Record<TraitId, Axes> = Object.fromEntries(
  TRAITS.map(t => [t.id, {
    effort: t.effort, volatility: t.volatility, attention: t.attention, loyalty: t.loyalty
  }])
);
export const traitName = (id: TraitId) => TRAITS.find(t => t.id === id)?.name ?? id;

export const CAST_SIZE = 6;
export const TRAITS_PER_VILLAGER = 2;
/** No trait may dominate the island — three Main Characters is one joke. */
export const MAX_SHARED_TRAIT = 2;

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
  { hair:'bun',   hairCol:'#8A5A22', skin:'#F2CDA6', shirt:'#D8A227', dark:'#3E4A42' }
];
const HOMES = ['fields', 'camp', 'beach', 'camp', 'ridge', 'dock'];

/** The canonical cast. Used verbatim for the daily island, and as editable
 *  defaults everywhere else — six blank fields is the highest-friction
 *  screen in the game, and most of a TikTok click is lost on it. */
const CANONICAL_TRAITS: TraitId[][] = [
  ['tryhard', 'receipts'], ['mainchar', 'shortfuse'], ['avoidant', 'minimum'],
  ['golden', 'receipts'], ['prepper', 'nofilter'], ['scattered', 'mainchar']
];

export function defaultSlots(mode: CastMode, chosen: readonly string[] = []): Slot[] {
  const names = seedNames(mode, chosen);
  return names.map((name, i) => ({
    name,
    traits: [...CANONICAL_TRAITS[i]!],
    look: { ...LOOKS[i]! },
    home: HOMES[i]!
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

  const counts = new Map<TraitId, number>();
  for (const s of slots) for (const t of s.traits) counts.set(t, (counts.get(t) ?? 0) + 1);
  for (const [t, n] of counts)
    if (n > MAX_SHARED_TRAIT)
      out.push({ slot: null, level: 'error',
        message: `${n} villagers are ${traitName(t)}. Maximum ${MAX_SHARED_TRAIT} — one joke repeated is not a cast.` });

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
  verdicts: string[];
}

export function chemistry(cast: Villager[]): Chemistry {
  let hottest: Chemistry['hottest'] = null;
  let romance: Chemistry['romance'] = null;
  for (const a of cast) for (const b of cast) {
    if (a.id >= b.id) continue;
    const f = friction(a.axes, b.axes);
    if (!hottest || f > hottest.score) hottest = { a: a.name, b: b.name, score: f };
    const s = spark(a.axes, b.axes);
    if (!romance || s > romance.score) romance = { a: a.name, b: b.name, score: s };
  }
  const med = cast.find(v => v.axes.volatility < -0.15 && v.axes.loyalty > 0.25);
  const labour = cast.reduce((n, v) => n + v.axes.effort, 0) / cast.length;

  const verdicts: string[] = [];
  if (!med) verdicts.push('Nobody here can calm anyone down. Mediation will almost always fail.');
  if (labour < -0.2) verdicts.push('Almost nobody will farm. Expect to starve before anyone falls out.');
  if (labour > 0.5) verdicts.push('Everyone works. Rations will be fine and the resentment will be about something else.');
  if (hottest && hottest.score < 0.35)
    verdicts.push('This cast gets along. Peaceful, and probably boring.');
  if (hottest && hottest.score > 0.7)
    verdicts.push(`${hottest.a} and ${hottest.b} will not last the week.`);
  if (!verdicts.length) verdicts.push('A workable island. Something will go wrong, but not immediately.');
  return { hottest, mediator: med?.name ?? null, romance, labour, verdicts };
}

/* ----------------------------- build ------------------------------- */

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
