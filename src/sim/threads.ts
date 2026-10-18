/* ------------------------------------------------------------------ *
 * Story threads: the arcs that do not resolve in one tap.
 *
 * Every card in this game so far is self-contained. It fires, the player
 * chooses, the result applies, it is gone. `World` remembers facts and
 * the Burn Book remembers grievances, but nothing held an UNFINISHED
 * story — and a villager who has gone missing, or hidden a knife, or
 * walked out of camp is exactly that: a situation with a subject, a
 * clock, and a resolution the player has not reached yet.
 *
 * This lives in the deterministic state rather than in the UI. A story
 * that cannot be replayed from the seed cannot be captured for a trailer
 * and cannot be the same story for two people playing the same daily
 * island, which is most of what the daily island is for.
 *
 * Arrays and plain data only, same discipline as World: it has to
 * serialize for saves and for villagers travelling through The Void.
 * ------------------------------------------------------------------ */

import type { VillagerId } from './villager.ts';

export type ThreadKind = 'knife' | 'missing' | 'seclusion' | 'ultimatum' | 'cove' | 'secret' | 'promise';

/** Kinds that take a villager out of the camp entirely. */
const ABSENT: ThreadKind[] = ['missing', 'seclusion', 'cove'];

export interface Thread {
  id: string;
  kind: ThreadKind;
  subject: VillagerId;
  /** Day it opened. */
  since: number;
  /** Arc-specific, and plain data because it is serialised. */
  state: Record<string, number | string | boolean>;
  /** Day on which it forces a resolution. Omitted for arcs with no clock. */
  deadline?: number;
}

export type ThreadOp =
  | { op: 'open'; kind: ThreadKind; subject: VillagerId; state?: Thread['state']; days?: number }
  | { op: 'close'; kind: ThreadKind; subject: VillagerId }
  | { op: 'set'; kind: ThreadKind; subject: VillagerId; key: string; value: number | string | boolean };

export class Threads {
  private live: Thread[] = [];
  /** Threads whose deadline passed on the most recent tick. */
  expired: Thread[] = [];
  private seq = 0;

  apply(ops: readonly ThreadOp[], day: number): void {
    for (const o of ops) {
      if (o.op === 'open') {
        if (this.find(o.kind, o.subject)) continue;
        this.live.push({
          id: `${o.kind}-${o.subject}-${this.seq++}`,
          kind: o.kind, subject: o.subject, since: day,
          state: { ...(o.state ?? {}) },
          ...(o.days === undefined ? {} : { deadline: day + o.days })
        });
      } else if (o.op === 'close') {
        this.live = this.live.filter(t => !(t.kind === o.kind && t.subject === o.subject));
      } else {
        const t = this.find(o.kind, o.subject);
        if (t) t.state[o.key] = o.value;
      }
    }
  }

  /** Pure. Safe to call from a generator's weight(). */
  find(kind: ThreadKind, subject: VillagerId): Thread | undefined {
    return this.live.find(t => t.kind === kind && t.subject === subject);
  }
  active(kind?: ThreadKind): Thread[] {
    return kind ? this.live.filter(t => t.kind === kind) : [...this.live];
  }
  has(kind: ThreadKind): boolean { return this.live.some(t => t.kind === kind); }
  age(t: Thread, day: number): number { return day - t.since; }

  /** Villagers who are not in camp. Derived, never stored — a villager is
   *  away because a thread says so, and there is no second source of truth
   *  to fall out of step with it. */
  awayNow(): VillagerId[] {
    return this.live.filter(t => ABSENT.includes(t.kind)).map(t => t.subject);
  }

  /** Called at the end of each day. Returns the arcs that just ran out of
   *  time; the director decides what that costs. They stay open — running
   *  out of time is a beat, not a resolution. */
  tick(day: number): Thread[] {
    this.expired = this.live.filter(t => t.deadline !== undefined && day >= t.deadline);
    return this.expired;
  }

  toJSON() { return { live: this.live, seq: this.seq }; }
  load(data: { live: Thread[]; seq: number }): void {
    this.live = data.live.map(t => ({ ...t, state: { ...t.state } }));
    this.seq = data.seq;
  }
}
