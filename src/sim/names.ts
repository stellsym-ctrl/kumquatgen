/* ------------------------------------------------------------------ *
 * Player-supplied names.
 *
 * Names are the highest-leverage input in the game — "Dylan started a
 * cult" lands because the player knows Dylan — and also the only piece
 * of untrusted text that travels to other players through The Void.
 * Everything here exists because of one of those two facts.
 * ------------------------------------------------------------------ */

export const MAX_NAME = 14;
export const MIN_NAME = 1;

export type NameVerdict =
  | { ok: true; name: string; warning?: string }
  | { ok: false; reason: string };

/** Allowed: letters and marks from any script, spaces, hyphen, apostrophe,
 *  period. Rejected: control characters, emoji, digits-only, punctuation-only. */
const ALLOWED = /^[\p{L}\p{M}][\p{L}\p{M}\s'.’-]*$/u;
const CONTROL = /[\p{C}]/u;

export function normalizeName(raw: string): NameVerdict {
  const trimmed = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (trimmed.length < MIN_NAME) return { ok: false, reason: 'Needs a name.' };
  if (CONTROL.test(trimmed)) return { ok: false, reason: 'Remove the invisible characters.' };
  if (trimmed.length > MAX_NAME)
    return { ok: false, reason: `${MAX_NAME} characters or fewer — longer names break the speech bubbles.` };
  if (!ALLOWED.test(trimmed)) return { ok: false, reason: 'Letters, spaces, hyphens and apostrophes only.' };

  // Shouting is a layout problem, not a moral one. Fix it rather than refuse.
  const fixed = trimmed === trimmed.toUpperCase() && trimmed.length > 2
    ? trimmed[0] + trimmed.slice(1).toLowerCase()
    : trimmed;
  const cased = fixed[0]!.toUpperCase() + fixed.slice(1);

  return cased !== trimmed
    ? { ok: true, name: cased, warning: 'Adjusted the capitalisation.' }
    : { ok: true, name: cased };
}

/** Two friends really can both be called Sam. Allow it locally — the
 *  simulation keys on id, never on name — but say so, because the evening
 *  report will be confusing. */
export function duplicateWarning(names: string[]): string | null {
  const seen = new Map<string, number>();
  for (const n of names) seen.set(n.toLowerCase(), (seen.get(n.toLowerCase()) ?? 0) + 1);
  const dupes = [...seen.entries()].filter(([, n]) => n > 1).map(([n]) => n);
  return dupes.length
    ? `Two villagers are called ${dupes[0]}. That is allowed, but the group chat will be hard to follow.`
    : null;
}

/** English possessive. Templates should mostly avoid possessives, but when
 *  one is unavoidable this keeps "Chris'" from reading as a typo. */
export const possessive = (name: string): string =>
  /s$/i.test(name) ? `${name}’` : `${name}’s`;

/** Render-time guard. A name that passed validation still has to fit a
 *  speech bubble on a 360px phone. */
export const fitName = (name: string, max = 10): string =>
  name.length <= max ? name : name.slice(0, max - 1) + '…';

/* ----------------------------- the cast ---------------------------- */

/** The daily island is the same for everyone, which only works if the NAMES
 *  are the same too. "Everyone got Marcus today" is the whole comparison, and
 *  it breaks the moment one player's Marcus is called Dylan.
 *
 *  So: the daily island uses this fixed cast. Personal islands use the
 *  player's own names. Two modes, two rules. */
/** The daily island is the first six. Seven and eight are for the arrivals —
 *  a newcomer walks in while somebody is in seclusion. */
export const CANONICAL: readonly string[] = [
  'Marcus', 'Priya', 'Dev', 'Faye', 'Otto', 'Bea', 'Nkem', 'Sol'
];
export const DAILY_CAST_SIZE = 6;
export const MAX_CAST = 8;

export type CastMode = 'daily' | 'personal';

/** Pre-filled, never required. Six empty text fields at onboarding is the
 *  highest-friction screen in the game; six tappable suggestions is not. */
export function seedNames(mode: CastMode, chosen: readonly string[] = []): string[] {
  if (mode === 'daily') return CANONICAL.slice(0, DAILY_CAST_SIZE);
  return CANONICAL.map((fallback, i) => chosen[i]?.trim() || fallback);
}

/* --------------------------- travelling names ---------------------- */

/** A villager adopted from The Void keeps the name its original player gave
 *  it. That is the point — the baggage is the product — but it means the
 *  string crosses a trust boundary, so it is filtered at exile, locked on
 *  arrival, and never rendered from local state alone. */
export interface TravellingName {
  display: string;
  locked: true;
  originIsland: string;
}

export const lockName = (display: string, originIsland: string): TravellingName =>
  ({ display, locked: true, originIsland });
