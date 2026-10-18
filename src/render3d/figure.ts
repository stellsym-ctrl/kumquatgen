/* ------------------------------------------------------------------ *
 * A Figure: everything the sculptor needs to build one body.
 *
 * Derived entirely from what a villager already carries — the look (hair
 * and three colours) and the build the 2D renderer already reads from the
 * traits — so a traveller from The Void needs nothing extra to arrive
 * with a body (CLAUDE.md #2). Iris colour and accessories come from a hash
 * of that payload: free, stable, and the same on every device.
 * ------------------------------------------------------------------ */

import type { Villager } from '../sim/villager.ts';
import { buildOf } from '../render/people.ts';

export type Accessory = 'none' | 'headband' | 'goggles' | 'earrings' | 'bandana' | 'wristband';
export interface Figure {
  hair: string; hairCol: string; skin: string; shirt: string; dark: string;
  /** ~0.9..1.1, the 2D build's height. */ tall: number;
  /** 0.9..1.24. */ broad: number;
  /** 0..1. */ soft: number;
  top: 'tee' | 'tank' | 'long'; bottom: 'shorts' | 'trousers' | 'skirt';
  kid: boolean;
  iris: string; accessory: Accessory;
  /** The accessory's colour. */ accent: string;
}

const fnv = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const IRIS = ['#5A3A22', '#3E2A1A', '#6B4A2A', '#3F6B8A', '#4E7A4A', '#7A6A3A', '#2F2A28', '#56708A'];
const ACCENTS = ['#E8574A', '#F2C14E', '#3FA7D6', '#F7F1E3', '#7BC67E', '#E27BB1'];
const ACCESSORIES: Accessory[] = ['none', 'none', 'headband', 'goggles', 'earrings', 'bandana', 'wristband', 'none'];

export function figureOf(v: Pick<Villager, 'traits' | 'look' | 'core'>, kid: boolean): Figure {
  const b = buildOf(v), L = v.look, h = fnv(`${L.hair}|${L.hairCol}|${L.skin}|${L.shirt}|${L.dark}`);
  return {
    hair: L.hair, hairCol: L.hairCol, skin: L.skin, shirt: L.shirt, dark: L.dark,
    tall: b.tall, broad: b.broad, soft: b.soft, top: b.top, bottom: b.bottom, kid,
    iris: IRIS[h % IRIS.length]!,
    // A cap already says it all; the rest draw from the hash.
    accessory: L.hair === 'cap' ? 'none' : ACCESSORIES[(h >>> 8) % ACCESSORIES.length]!,
    accent: ACCENTS[(h >>> 16) % ACCENTS.length]!
  };
}

/** Same key, same body: the cache and the worker both go by it. */
export const figureKey = (f: Figure): string =>
  [f.hair, f.hairCol, f.skin, f.shirt, f.dark, f.tall.toFixed(3), f.broad, f.soft, f.top, f.bottom, f.kid ? 'k' : 'a', f.accessory, f.accent, f.iris].join('|');
