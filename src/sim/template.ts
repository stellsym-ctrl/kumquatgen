/* ------------------------------------------------------------------ *
 * Slot resolution.
 *
 * Templates are the product. 400 hand-curated lines with deep slots beat
 * 5,000 generated ones, because the line that gets screenshotted is the
 * one that references THIS island — "the kumquats on day 4", not
 * "is annoyed with you".
 *
 * Syntax:  {A}  {A|poss}  {A|lower}  {MEM}  {DAY}  {N}
 * ------------------------------------------------------------------ */

import { possessive } from './names.ts';

export type Slots = Record<string, string>;

/** Content authors should never have to write "1 days". Templates take a
 *  pre-formatted {DAYS} slot rather than a bare count. */
export const plural = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? '' : 's'}`;

const FILTERS: Record<string, (s: string) => string> = {
  poss: possessive,
  lower: s => s.toLowerCase(),
  upper: s => s.toUpperCase()
};

export class UnresolvedSlot extends Error {
  readonly key: string;
  readonly template: string;
  constructor(key: string, template: string) {
    super(`unresolved slot {${key}} in: ${template}`);
    this.key = key;
    this.template = template;
  }
}

export function fill(template: string, slots: Slots, strict = true): string {
  return template.replace(/\{([A-Z_]+)(?:\|([a-z]+))?\}/g, (_m, key: string, filter?: string) => {
    const value = slots[key];
    if (value === undefined) {
      if (strict) throw new UnresolvedSlot(key, template);
      return `{${key}}`;
    }
    const f = filter ? FILTERS[filter] : undefined;
    if (filter && !f) throw new Error(`unknown filter |${filter}`);
    return f ? f(value) : value;
  });
}

/** Every slot a template needs, for validating content at build time. */
export const slotsUsed = (template: string): string[] =>
  [...template.matchAll(/\{([A-Z_]+)(?:\|[a-z]+)?\}/g)].map(m => m[1]!);
