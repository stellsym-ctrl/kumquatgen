/* ------------------------------------------------------------------ *
 * World state.
 *
 * The Burn Book remembers grievances. This remembers facts: what has
 * been built, what is currently in effect. Without it the same cabana
 * gets built three times and a "three-day cleanse" is announced on
 * five separate days, which is the fastest way to make a systemic game
 * read as cheap.
 *
 * Arrays rather than Set/Map: this has to serialize for saves and for
 * villagers travelling through The Void.
 * ------------------------------------------------------------------ */

import type { VillagerId } from './villager.ts';

/** `favour`, `ultimatum` and `storm` are not things anybody built: they are
 *  the record that an arc has already been played, so it is not played
 *  twice. The world remembers facts, and "this was already asked" is one. */
export type StructureKind = 'cabana' | 'arrival' | 'knife' | 'favour' | 'ultimatum' | 'storm' | 'saidno' | 'promise' | 'basket' | 'credit' | 'campaign' | 'blanket';
export type ConditionKind = 'cleanse' | 'refused';

export interface Structure { kind: StructureKind; owner: VillagerId; day: number }
export interface Condition { kind: ConditionKind; who: VillagerId; until: number }

export type WorldOp =
  | { op: 'build'; kind: StructureKind; owner: VillagerId }
  | { op: 'begin'; kind: ConditionKind; who: VillagerId; days: number };

export class World {
  structures: Structure[] = [];
  conditions: Condition[] = [];

  owners(kind: StructureKind): VillagerId[] {
    return this.structures.filter(s => s.kind === kind).map(s => s.owner);
  }
  has(kind: StructureKind, owner: VillagerId): boolean {
    return this.structures.some(s => s.kind === kind && s.owner === owner);
  }
  /** Who is currently under a condition — excluded from re-announcing it. */
  under(kind: ConditionKind): VillagerId[] {
    return this.conditions.filter(c => c.kind === kind).map(c => c.who);
  }
  active(kind: ConditionKind, who: VillagerId): boolean {
    return this.conditions.some(c => c.kind === kind && c.who === who);
  }

  apply(ops: readonly WorldOp[], day: number): void {
    for (const o of ops) {
      if (o.op === 'build') {
        if (!this.has(o.kind, o.owner)) this.structures.push({ kind: o.kind, owner: o.owner, day });
      } else {
        this.conditions = this.conditions.filter(c => !(c.kind === o.kind && c.who === o.who));
        this.conditions.push({ kind: o.kind, who: o.who, until: day + o.days });
      }
    }
  }

  /** Called at dusk. A cleanse declared on day 4 for 3 days ends after day 7. */
  tick(day: number): void {
    this.conditions = this.conditions.filter(c => c.until > day);
  }

  toJSON() { return { structures: this.structures, conditions: this.conditions }; }
}
