/* ------------------------------------------------------------------ *
 * The run log, and replaying it (D56).
 *
 * The simulation is deterministic, so a daily island is fully described
 * by its date and the player's decisions: each morning's assignment and
 * each card's chosen option. That log is what the client posts, and the
 * server replays it with this same code to get the score. The leaderboard
 * therefore cannot hold a number the game did not produce — a forged 999
 * at the top would make every percentile a lie.
 *
 * `replayDaily` is the second input from a stranger, after the Void code,
 * and is held to the same rule: it never throws, it never guesses, and an
 * option id it does not recognise fails the run rather than falling back
 * to the first option the way `Director.choose` does for the UI.
 * ------------------------------------------------------------------ */

import { makeRng } from '../core/rng.ts';
import { Director, CARDS_PER_DAY, ISLAND_DAYS } from './director.ts';
import { defaultSlots, buildCast, initialRelations } from './setup.ts';
import { SECTORS, type Assignment, type SectorId } from './sectors.ts';
import { recapFrom } from './recap.ts';
import type { Villager } from './villager.ts';
import type { Relations } from './relations.ts';

export const LOG_VERSION = 1;

export interface DayLog {
  /** Villager id -> sector, as it stood when the first card was dealt. */
  a: Record<string, string>;
  /** The option id chosen on each card, in order. */
  c: string[];
}
export interface RunLog { v: number; days: DayLog[] }

/** The daily island for a seed, exactly as the client builds it. One
 *  function so the client and the server cannot build two islands. */
export function dailyIsland(seed: number): { d: Director; cast: Villager[]; rel: Relations } {
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = initialRelations(cast, rng);
  return { d: new Director(cast, rel, rng, seed), cast, rel };
}

/** Writes the log as the game is played. */
export class Recorder {
  readonly log: RunLog = { v: LOG_VERSION, days: [] };
  morning(a: Assignment): void { this.log.days.push({ a: { ...a } as Record<string, string>, c: [] }); }
  chose(optionId: string): void { this.log.days[this.log.days.length - 1]?.c.push(optionId); }
}

/** The island at the START of day `days.length + 1`: every logged day
 *  played through. For redoing a day on the client, where the log came
 *  from this same session and is trusted. */
export function replayDays(seed: number, days: readonly DayLog[]): { d: Director; cast: Villager[]; rel: Relations } {
  const island = dailyIsland(seed), d = island.d;
  for (const day of days) {
    d.assignment = { ...day.a } as Assignment;
    for (const choice of day.c) d.choose(d.nextCard(), choice);
    d.endDay();
  }
  return island;
}

export type Replayed =
  | { ok: true; score: number; label: string; days: number; ended: string; sent: string[] }
  | { ok: false; reason: string };

const SECTOR_IDS = new Set<string>(SECTORS.map(s => s.id));
const MAX_ID = 40;

/** Replay a posted run. Never throws. */
export function replayDaily(raw: unknown, seed: number): Replayed {
  try {
    if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not a run' };
    const log = raw as Partial<RunLog>;
    if (log.v !== LOG_VERSION) return { ok: false, reason: 'unknown log version' };
    if (!Array.isArray(log.days) || !log.days.length || log.days.length > ISLAND_DAYS)
      return { ok: false, reason: 'wrong number of days' };

    const { d } = dailyIsland(seed);
    for (const [i, day] of log.days.entries()) {
      // Re-read every morning: a child born on day 9 is on the roster by 11.
      const ids = new Set(d.everyone.map(v => v.id));
      if (!day || typeof day !== 'object' || !day.a || typeof day.a !== 'object' || !Array.isArray(day.c))
        return { ok: false, reason: `day ${i + 1} is malformed` };
      const entries = Object.entries(day.a);
      if (entries.length > ids.size) return { ok: false, reason: `day ${i + 1}: too many placements` };
      const a: Assignment = {};
      for (const [id, sector] of entries) {
        if (!ids.has(id) || typeof sector !== 'string' || !SECTOR_IDS.has(sector))
          return { ok: false, reason: `day ${i + 1}: bad placement` };
        a[id] = sector as SectorId;
      }
      d.assignment = a;
      if (day.c.length !== CARDS_PER_DAY) return { ok: false, reason: `day ${i + 1}: wrong number of choices` };
      for (const choice of day.c) {
        if (typeof choice !== 'string' || choice.length > MAX_ID) return { ok: false, reason: `day ${i + 1}: bad choice` };
        if (d.dayComplete) return { ok: false, reason: `day ${i + 1}: too many choices` };
        const card = d.nextCard();
        if (!card.options.some(o => o.id === choice)) return { ok: false, reason: `day ${i + 1}: "${choice}" is not an option on ${card.kind}` };
        d.choose(card, choice);
      }
      const summary = d.endDay();
      const last = i === log.days.length - 1;
      if (summary.final !== last) return { ok: false, reason: summary.final ? 'the run continues past its end' : 'the run is not finished' };
      if (last) {
        const r = recapFrom(d, summary);
        return { ok: true, score: r.score, label: r.label, days: summary.day, ended: summary.gameOver ?? 'lasted', sent: [...d.sent] };
      }
    }
    return { ok: false, reason: 'the run is not finished' };
  } catch {
    return { ok: false, reason: 'the run could not be replayed' };
  }
}
