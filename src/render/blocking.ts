/* ------------------------------------------------------------------ *
 * Blocking: where everybody stands, and why (D53, D64).
 *
 * Shared by the 2D stage and the 3D one, so the story's staging is decided
 * once. Positions are in island units along the path (0..WORLD_W); each
 * renderer maps them into its own space. Presentation only: no randomness,
 * and it never writes to the Director.
 * ------------------------------------------------------------------ */

import type { Director } from '../sim/director.ts';
import type { Card, CardKind } from '../sim/cards.ts';
import type { Villager, VillagerId } from '../sim/villager.ts';
import type { Assignment } from '../sim/sectors.ts';
import type { Pose } from './people.ts';
import type { Reaction } from '../ui/consequence.ts';
import { LOCATIONS, midOf } from './terrain.ts';

/** All a card scene needs: who, as what, in which kind of situation. A
 *  DayEvent carries the same three, which is how a clip replays one. */
export type Staged = Pick<Card, 'kind' | 'cast' | 'roles'>;
export type Scene =
  | { mode: 'morning' }
  | { mode: 'card'; card: Staged }
  | { mode: 'evening' }
  | { mode: 'recap' }
  /** Day 20 (D70): who walks down to the boat and who stays on the beach. */
  | { mode: 'rescue'; leaving: readonly VillagerId[]; staying: readonly VillagerId[] };


/** How each part on a card is played. A role is the same kind of person
 *  whatever card it is on — the one holding a grudge argues, the one it is
 *  about turns away — so the table is by role, with a few cards overriding.
 *  'away' is standing with arms crossed, facing out of the scene. */
export type Stance = Pose | 'away';
export const BY_ROLE: Record<string, Stance> = {
  slacker: 'sulk', worker: 'crossed', diva: 'argue', quiet: 'crossed', a: 'argue', b: 'argue', mediator: 'comfort',
  holder: 'argue', about: 'away', sick: 'sulk', goer: 'comfort', refuser: 'away', show: 'air', teller: 'argue', subject: 'sulk',
  leaver: 'away', closest: 'comfort', anchor: 'crossed', warm: 'handover', back: 'idle', against: 'crossed', forThem: 'comfort',
  finder: 'idle', target: 'away', witness: 'crossed', parentA: 'hug', parentB: 'hug', taker: 'comfort',
  debtor: 'crossed', creditor: 'argue', friend: 'away', partner: 'crossed', third: 'idle', walker: 'idle', lost: 'idle'
};
export const BY_CARD: Partial<Record<CardKind, Record<string, Stance>>> = {
  confession: { goer: 'sulk', partner: 'crossed', third: 'away' },
  payback: { worker: 'sulk', slacker: 'crossed' },
  yes: { helper: 'sulk', asker: 'crossed', taker: 'idle' },
  promise: { asker: 'comfort', promiser: 'hug', other: 'idle' },
  basket: { accuser: 'argue', giver: 'away', thanked: 'idle' },
  dinner: { giver: 'handover', thanked: 'comfort', accuser: 'crossed' },
  credit: { show: 'air', worker: 'crossed' },
  campaign: { holder: 'argue', target: 'argue', neutral: 'crossed', swing: 'idle' },
  blanket: { a: 'comfort', b: 'comfort', friend: 'away' },
  foundout: { goer: 'sulk', partner: 'argue', third: 'away' },
  reckoning: { holder: 'argue', target: 'away', witness: 'comfort' },
  ultimatum: { holder: 'argue', target: 'away', witness: 'crossed' }
};
/** Roles whose people are upset in the moment, whatever their week has been. */
export const HEATED = new Set(['argue']), HURT = new Set(['sulk', 'away']);
/** How much a card is worth watching, for picking the day's clip: the
 *  heated and the hurt count most, and the arcs are the big moments by
 *  construction. Presentation only — it ranks, it never changes anything. */
const STANCE_HEAT: Partial<Record<Stance, number>> = { argue: 3, away: 2, sulk: 2, hug: 2, comfort: 1, air: 1, crossed: 1 };
const BIG_MOMENTS: CardKind[] = ['ultimatum', 'reckoning', 'foundout', 'confession', 'storm', 'procreate', 'exposure'];
export function heatOf(card: Staged): number {
  let h = BIG_MOMENTS.includes(card.kind) ? 3 : 0;
  for (const [role] of Object.entries(card.roles)) {
    const stance = BY_CARD[card.kind]?.[role] ?? BY_ROLE[role];
    if (stance) h += STANCE_HEAT[stance] ?? 0;
  }
  return h;
}
/** Seconds between ambient reactions (D64). */
export const AMBIENT_EVERY = 4.5;             // villager scale in world units: about 118 tall
export const WALK_SPEED = 64;      // world units a second, matched to the walk cycle

export const sectorMid = (id: string | undefined): number => {
  const l = LOCATIONS.find(q => q.id === id) ?? LOCATIONS.find(q => q.id === 'camp')!;
  return midOf(l);
};

/** Order a group so neighbours like each other: start with whoever is most
 *  liked by the group, then repeatedly add the person the last one placed
 *  likes most. Deterministic: ties keep the original order. */
export function chain(vs: Villager[], score: (a: Villager, b: Villager) => number): Villager[] {
  if (vs.length < 3) return vs;
  const left = [...vs], out: Villager[] = [];
  let cur = left.sort((a, b) => vs.reduce((n, o) => n + score(o, b), 0) - vs.reduce((n, o) => n + score(o, a), 0))[0]!;
  left.splice(left.indexOf(cur), 1); out.push(cur);
  while (left.length) {
    const next = left.reduce((p, q) => (score(cur, q) > score(cur, p) ? q : p));
    left.splice(left.indexOf(next), 1); out.push(next); cur = next;
  }
  return out;
}
/** Friends stand close, a feud stands well apart. */
export const spacing = (w: number): number => (w >= 60 ? 44 : w >= 30 ? 56 : w <= -45 ? 112 : w < -15 ? 86 : 70);


/** Where one person should be, doing what. */
export interface Mark { x: number; rest: Pose; faceTo: number | null; seat: number; stance?: Stance }
export interface Blocking { marks: Map<VillagerId, Mark>; camTarget: number }

/** Day 20: the boat sits just past whoever is leaving. */
export function boatX(sc: Scene): number {
  return sectorMid('dock') - 40 + Math.max(0, (sc.mode === 'rescue' ? sc.leaving.length : 0) - 1) * 30 + 90;
}

/** Targets for this instant, from the scene and the Director's state. */
export function block(d: Director, sc: Scene, reactingTo: ReadonlyMap<VillagerId, Reaction>, t: number): Blocking {
const out = new Map<VillagerId, Mark>();
let camTarget = 0;
  // The dead are not at the fire.
  const gone = new Set([d.killed, d.diedOfIllness].filter((x): x is VillagerId => !!x));
  const here = d.inCamp.filter(v => !gone.has(v.id)), kids = new Set(d.children), A: Assignment = d.assignment;
  const camp = sectorMid('camp');
  // Everyone's default: their sector, spread so nobody stands in anybody.
  const bySector = new Map<string, Villager[]>();
  for (const v of here) {
    const s = kids.has(v.id) ? 'camp' : (A[v.id] ?? 'camp');
    (bySector.get(s) ?? bySector.set(s, []).get(s)!).push(v);
  }
  // Within a place, people stand by who they get on with (D64): a chain
  // that puts each person next to whoever they like most of those left,
  // closer for friends and well apart for a feud, and turned toward a
  // friend or away from an enemy. Read the island's mood from a distance.
  for (const [s, vs] of bySector) {
    const order = chain(vs, (a, b) => d.between(a.id, b.id));
    const gaps = order.slice(1).map((v, i) => spacing(d.between(order[i]!.id, v.id)));
    const span = gaps.reduce((n, g) => n + g, 0);
    const xs: number[] = [];
    order.forEach((_, i) => xs.push(i === 0 ? sectorMid(s) - span / 2 + (s === 'camp' ? 120 : 0) : xs[i - 1]! + gaps[i - 1]!));
    order.forEach((v, i) => {
      const work = s === 'fields' && !kids.has(v.id);
      const others = order.map((o, k) => ({ k, w: d.between(v.id, o.id) })).filter(o => o.k !== i);
      const fond = [...others].sort((p, q) => q.w - p.w)[0], sour = [...others].sort((p, q) => p.w - q.w)[0];
      if (!work && fond && fond.w >= 30) out.set(v.id, { x: xs[i]!, rest: 'idle', faceTo: xs[fond.k]!, seat: 0 });
      else if (!work && sour && sour.w <= -45) out.set(v.id, { x: xs[i]!, rest: 'crossed', faceTo: xs[sour.k]!, seat: 0, stance: 'away' });
      else out.set(v.id, { x: xs[i]!, rest: work ? 'work' : 'idle', faceTo: null, seat: 0 });
    });
  }

  if (sc.mode === 'card') {
    const cast = sc.card.cast.filter(id => here.some(v => v.id === id));
    const meet = sectorMid(A[cast[0] ?? ''] ?? 'camp');
    const roleOf = new Map<VillagerId, string>();
    for (const [role, id] of Object.entries(sc.card.roles)) if (!roleOf.has(id) && role !== 'other') roleOf.set(id, role);
    cast.forEach((id, i) => {
      const side = i % 2 === 0 ? -1 : 1, ring = Math.floor(i / 2);
      const x = meet + side * (sc.card.kind === 'procreate' ? 16 : 34 + ring * 64);
      const role = roleOf.get(id) ?? '';
      const stance: Stance = BY_CARD[sc.card.kind]?.[role] ?? BY_ROLE[role] ?? 'idle';
      if (sc.card.kind === 'storm' && i < 2) { out.set(id, { x: sectorMid('dock') + 120 + i * 40, rest: 'idle', faceTo: null, seat: 0, stance: 'idle' }); return; }
      out.set(id, { x, rest: stance === 'away' ? 'crossed' : stance, faceTo: meet, seat: 0, stance });
    });
    camTarget = meet;
    // After a choice, bodies say what changed: warmth turns toward and
    // reaches out, a grudge turns its back, a fall in standing sits down.
    for (const [id, r] of reactingTo) {
      const p = out.get(id); if (!p) continue;
      const other = r.toward ? out.get(r.toward) : undefined;
      const at = other ? other.x : meet;
      const stance: Stance = r.kind === 'warm' ? (r.size > 0.35 ? 'comfort' : 'idle')
        : r.kind === 'cold' ? (r.size > 0.35 ? 'away' : 'crossed')
        : r.kind === 'up' ? 'air' : 'sulk';
      out.set(id, { ...p, faceTo: at, rest: stance === 'away' ? 'crossed' : stance, stance });
    }
  } else if (sc.mode === 'rescue') {
    // Everyone leaving lines up on the jetty; anyone staying watches
    // from the sand. The camera stands between them.
    const dock = sectorMid('dock'), beach = sectorMid('beach');
    sc.leaving.forEach((id, i) => out.has(id) && out.set(id, { x: dock - 40 + i * 30, rest: 'idle', faceTo: dock + 400, seat: 0 }));
    sc.staying.forEach((id, i) => out.has(id) && out.set(id, { x: dock - 130 - i * 44, rest: sc.leaving.length ? 'crossed' : 'idle', faceTo: dock, seat: 0 }));
    void beach;
    const left = sc.staying.length ? dock - 130 - (sc.staying.length - 1) * 44 : dock - 40;
    camTarget = (left + boatX(sc)) / 2;
  } else if (sc.mode === 'evening' || sc.mode === 'recap') {
    // Round the fire (D64): the closest pair on the island shares the
    // log nearest it — a couple sits together — and everyone else stands
    // on the side of the fire where they like the company more, so a
    // feud ends up on opposite sides of the flames.
    const adults = here.filter(v => !kids.has(v.id));
    let best: [Villager, Villager] | null = null, bw = 40;
    for (const a of adults) for (const b of adults) if (a.id < b.id && d.between(a.id, b.id) > bw) { bw = d.between(a.id, b.id); best = [a, b]; }
    const seated: Villager[] = best ? [...best] : [];
    seated.forEach((v, i) => out.set(v.id, { x: camp - 76 + i * 30, rest: 'sit', faceTo: camp, seat: 9 }));
    const sides: [Villager[], Villager[]] = [[...seated], []];
    for (const v of here.filter(v => !seated.includes(v))) {
      const like = (g: Villager[]) => g.length ? g.reduce((n, o) => n + d.between(v.id, o.id), 0) / g.length : 0;
      const side = sides[0].length - seated.length > sides[1].length ? 1 : like(sides[1]) > like(sides[0]) ? 1 : 0;
      sides[side].push(v);
      const k = sides[side].length - (side === 0 ? seated.length : 0);
      out.set(v.id, { x: side === 0 ? camp - 110 - k * 46 : camp + 70 + k * 46, rest: 'idle', faceTo: camp, seat: 0 });
    }
    camTarget = camp;
  } else {
    // Morning: drift between the places people are working.
    const used = [...bySector.keys()].map(sectorMid).sort((a, b) => a - b);
    camTarget = used.length ? used[Math.floor(t / 4) % used.length]! : camp;
  }
  return { marks: out, camTarget };
}


/** Between choices, the strongest feeling between two people standing near
 *  each other gets a small emote, taking turns through the pairs in view
 *  (D64). `near` is who is standing still in view, with their island x. */
export function ambientPick(d: Director, near: readonly (readonly [VillagerId, number])[], beat: number, t: number): (Reaction & { at: number }) | null {
  const pairs: { a: VillagerId; b: VillagerId; w: number }[] = [];
  for (const [ia, xa] of near) for (const [ib, xb] of near)
    if (ia < ib && Math.abs(xa - xb) < 140 && !d.children.includes(ia) && !d.children.includes(ib)) {
      const w = d.between(ia, ib);
      if (w >= 30 || w <= -45) pairs.push({ a: ia, b: ib, w });
    }
  if (!pairs.length) return null;
  pairs.sort((p, q) => Math.abs(q.w) - Math.abs(p.w) || (p.a < q.a ? -1 : 1));
  const p = pairs[beat % pairs.length]!, who = beat % 2 ? p.a : p.b, other = who === p.a ? p.b : p.a;
  return { id: who, toward: other, kind: p.w > 0 ? 'warm' : 'cold', size: 0.15, at: t };
}
