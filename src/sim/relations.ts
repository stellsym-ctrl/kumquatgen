import type { VillagerId } from './villager.ts';

/** Two axes, not one slider. Affinity = do I like you. Respect = are you any use.
 *  Directional: A toward B is not B toward A. */
export interface Edge { affinity: number; respect: number }

const key = (a: VillagerId, b: VillagerId) => `${a}>${b}`;

export class Relations {
  private m = new Map<string, Edge>();

  get(a: VillagerId, b: VillagerId): Edge {
    return this.m.get(key(a, b)) ?? { affinity: 0, respect: 0 };
  }
  set(a: VillagerId, b: VillagerId, e: Edge): void {
    this.m.set(key(a, b), {
      affinity: clamp(e.affinity), respect: clamp(e.respect)
    });
  }
  nudge(a: VillagerId, b: VillagerId, dAff: number, dRes: number): void {
    const e = this.get(a, b);
    this.set(a, b, { affinity: e.affinity + dAff, respect: e.respect + dRes });
  }
  /** Mutual floor — used for "will not share a sector" and trek refusal. */
  worst(a: VillagerId, b: VillagerId): number {
    return Math.min(this.get(a, b).affinity, this.get(b, a).affinity);
  }
  entries(): Array<[string, Edge]> { return [...this.m.entries()]; }
  toJSON() { return Object.fromEntries(this.m); }
}

const clamp = (n: number) => Math.max(-100, Math.min(100, Math.round(n)));

export const HOSTILE = -45;
export const BONDED = 60;
export const SOULMATE = 90;
