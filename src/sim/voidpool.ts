/* ------------------------------------------------------------------ *
 * The Void: villagers travelling between islands.
 *
 * A villager leaves one player's island and arrives on another's. That
 * is the only reason to open the app tomorrow (D3), and it is why no
 * character in this game may ever be a file: an adopted villager does
 * not exist until somebody else's game invents them.
 *
 * V1 needs no server. A villager travels as a CODE the player shares,
 * the way Spelunky shared daily seeds — so the pool is social, the whole
 * feature is testable offline, and a real backend can replace the codes
 * later without touching the villager format.
 *
 * This is the one place in the codebase where input arrives from a
 * stranger. Everything below is written for that: nothing is trusted,
 * nothing throws, and an unrecognised version fails cleanly instead of
 * decoding into something plausible and wrong.
 * ------------------------------------------------------------------ */

import type { Villager } from './villager.ts';
import { normalizeName, MAX_NAME } from './names.ts';
import type { Trait, TraitId } from './traits.ts';

export const CODE_VERSION = 'K1';
const SEP = '|';
/** Hard caps on anything a stranger controls. */
export const MAX_GRUDGES = 3;
export const MAX_ORIGIN = 14;
const MAX_CODE = 240;
const MAX_LINEAGE = 9999;

/** A grievance about somebody who is not on this island and never will be.
 *
 *  It cannot touch a relationship — there is nobody to hold it against —
 *  but it can be SAID, and that is the point. "On my last island someone
 *  called Marcus did the exact same thing" is the baggage the feature is
 *  for, at no mechanical risk whatsoever. */
export interface CarriedGrievance {
  kind: string;
  /** A name, not an id. Whoever it was is on another island. */
  about: string;
  /** Always negative, like every grievance in the Burn Book. */
  weight: number;
}

export interface Traveller {
  name: string;
  traits: [TraitId, TraitId];
  look: Villager['look'];
  lineage: Villager['lineage'];
  carried: CarriedGrievance[];
  /** The island they left. Flavour, and a trust label. */
  origin: string;
}

/* ------------------------------- out ------------------------------- */

const hex = (c: string) => c.replace('#', '').toLowerCase();
// Back to the case the rest of the codebase writes colours in, so a
// travelled villager's look is identical to a locally-built one.
const unhex = (c: string) => `#${c.toUpperCase()}`;
const clean = (s: string) => s.replace(/[|:;]/g, ' ').trim();

/** A short checksum so a mistyped code fails immediately rather than
 *  decoding into a villager nobody created. */
function sum(body: string): string {
  let n = 7;
  for (let i = 0; i < body.length; i++) n = (n * 31 + body.charCodeAt(i)) % 1296;
  return n.toString(36).padStart(2, '0');
}

export function encodeTraveller(t: Traveller): string {
  const look = [t.look.hair, hex(t.look.hairCol), hex(t.look.skin), hex(t.look.shirt), hex(t.look.dark)].join('');
  const lin = [t.lineage.islands, t.lineage.exiles, t.lineage.deathsCaused].join(',');
  const carried = t.carried.slice(0, MAX_GRUDGES)
    .map(g => `${clean(g.kind)}:${clean(g.about)}:${Math.round(Math.abs(g.weight))}`)
    .join(';');
  const body = [
    CODE_VERSION, clean(t.name), t.traits[0], t.traits[1],
    look, lin, clean(t.origin), carried
  ].join(SEP);
  return `${body}${SEP}${sum(body)}`;
}

/* -------------------------------- in ------------------------------- */

export type Decoded =
  | { ok: true; traveller: Traveller; warnings: string[] }
  | { ok: false; reason: string };

const int = (s: string, cap: number): number => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, cap) : 0;
};

/** Never throws. Every failure is a reason the player can read. */
export function decodeTraveller(
  raw: string,
  table: Record<TraitId, Trait>
): Decoded {
  try {
    if (typeof raw !== 'string') return { ok: false, reason: 'That is not a code.' };
    const code = raw.trim();
    if (!code) return { ok: false, reason: 'Paste a code first.' };
    if (code.length > MAX_CODE) return { ok: false, reason: 'That code is too long to be real.' };

    const parts = code.split(SEP);
    if (parts.length !== 9) return { ok: false, reason: 'That code is incomplete.' };
    const [ver, rawName, ta, tb, look, lin, origin, carried, check] = parts as string[];

    if (ver !== CODE_VERSION)
      return { ok: false, reason: `That villager is from another version of the game (${clean(ver!).slice(0, 8)}).` };
    if (sum(parts.slice(0, 8).join(SEP)) !== check)
      return { ok: false, reason: 'That code has a typo in it somewhere.' };

    const verdict = normalizeName(rawName!);
    if (!verdict.ok) return { ok: false, reason: `That villager's name will not do: ${verdict.reason}` };

    // Traits are the one field that cannot be repaired. A villager whose
    // traits we do not have is not a villager we can simulate.
    if (!table[ta as TraitId] || !table[tb as TraitId])
      return { ok: false, reason: 'That villager has traits this island has never heard of.' };
    if (ta === tb) return { ok: false, reason: 'That villager has the same trait twice.' };

    // Four six-digit colours, plus a hair name of at least one character.
    const hairLen = look!.length - 24;
    if (hairLen < 1 || hairLen > 8) return { ok: false, reason: 'That code is malformed.' };
    const hair = look!.slice(0, hairLen);
    const cols = look!.slice(hairLen);
    if (!/^[0-9a-f]{24}$/.test(cols)) return { ok: false, reason: 'That code is malformed.' };

    const warnings: string[] = [];
    if (verdict.warning) warnings.push(verdict.warning);

    const nums = lin!.split(',');
    const lineage = {
      islands: int(nums[0] ?? '1', MAX_LINEAGE) || 1,
      exiles: int(nums[1] ?? '0', MAX_LINEAGE),
      deathsCaused: int(nums[2] ?? '0', MAX_LINEAGE)
    };

    const parsed: CarriedGrievance[] = [];
    for (const g of (carried ?? '').split(';')) {
      if (!g || parsed.length >= MAX_GRUDGES) continue;
      const [kind, about, w] = g.split(':');
      if (!kind || !about) continue;
      const aboutName = normalizeName(about);
      if (!aboutName.ok) continue;
      parsed.push({
        kind: kind.slice(0, 16),
        about: aboutName.name,
        weight: -Math.min(60, int(w ?? '10', 60) || 10)
      });
    }
    if (parsed.length < (carried ?? '').split(';').filter(Boolean).length)
      warnings.push('Some of what they were carrying did not survive the trip.');

    return {
      ok: true,
      warnings,
      traveller: {
        name: verdict.name,
        traits: [ta as TraitId, tb as TraitId],
        look: {
          hair,
          hairCol: unhex(cols.slice(0, 6)),
          skin: unhex(cols.slice(6, 12)),
          shirt: unhex(cols.slice(12, 18)),
          dark: unhex(cols.slice(18, 24))
        },
        lineage,
        carried: parsed,
        origin: clean(origin ?? '').slice(0, MAX_ORIGIN) || 'somewhere'
      }
    };
  } catch {
    // A stranger's input must never be able to throw.
    return { ok: false, reason: 'That code could not be read.' };
  }
}

/** What a villager takes with them when they are exiled. */
export function packForTheVoid(
  v: Villager,
  carried: CarriedGrievance[],
  origin: string
): Traveller {
  return {
    name: v.name,
    traits: [v.traits[0], v.traits[1]],
    look: { ...v.look },
    lineage: { ...v.lineage, exiles: v.lineage.exiles + 1, islands: v.lineage.islands + 1 },
    carried: carried.slice(0, MAX_GRUDGES),
    origin: origin.slice(0, MAX_ORIGIN)
  };
}

export { MAX_NAME };
