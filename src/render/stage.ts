/* ------------------------------------------------------------------ *
 * The stage: the island at the top of every screen (D53).
 *
 * The cards are the decisions; this is what makes a screenshot worth
 * sending. It reads the Director live every frame — who is in camp, where
 * the morning put them, who is a child — so an assignment, an absence or
 * a birth shows up the moment it happens, and the screens only say WHICH
 * scene to show.
 *
 * The player is an unseen force, not a seventh villager walking about
 * (closes the D-Open question): the camera frames the island, and tapping
 * a villager names them.
 *
 * Presentation only: its own clock, no randomness, never the sim's rng.
 * ------------------------------------------------------------------ */

import type { Director } from '../sim/director.ts';
import type { Card, CardKind } from '../sim/cards.ts';
import type { Villager, VillagerId } from '../sim/villager.ts';
import type { Assignment } from '../sim/sectors.ts';
import { People, poseFor, type Pose, type RigState, type Mood } from './people.ts';
import type { Reaction } from '../ui/consequence.ts';
import { Meadow, VIEW_W, VIEW_H, VIEW_TOP, type Hour } from './meadow.ts';
import { groundY, LOCATIONS, WORLD_W, midOf } from './terrain.ts';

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

interface Actor { x: number; tx: number; face: 1 | -1; t: number; rest: Pose; faceTo: number | null; seat: number; seen: boolean; away: boolean; stance: Stance | null }

/** How each part on a card is played. A role is the same kind of person
 *  whatever card it is on — the one holding a grudge argues, the one it is
 *  about turns away — so the table is by role, with a few cards overriding.
 *  'away' is standing with arms crossed, facing out of the scene. */
type Stance = Pose | 'away';
const BY_ROLE: Record<string, Stance> = {
  slacker: 'sulk', worker: 'crossed', diva: 'argue', quiet: 'crossed', a: 'argue', b: 'argue', mediator: 'comfort',
  holder: 'argue', about: 'away', sick: 'sulk', goer: 'comfort', refuser: 'away', show: 'air', teller: 'argue', subject: 'sulk',
  leaver: 'away', closest: 'comfort', anchor: 'crossed', warm: 'handover', back: 'idle', against: 'crossed', forThem: 'comfort',
  finder: 'idle', target: 'away', witness: 'crossed', parentA: 'hug', parentB: 'hug', taker: 'comfort',
  debtor: 'crossed', creditor: 'argue', friend: 'away', partner: 'crossed', third: 'idle', walker: 'idle', lost: 'idle'
};
const BY_CARD: Partial<Record<CardKind, Record<string, Stance>>> = {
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
const HEATED = new Set(['argue']), HURT = new Set(['sulk', 'away']);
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
const K = 0.62;
/** Seconds between ambient reactions (D64). */
const AMBIENT_EVERY = 4.5;             // villager scale in world units: about 118 tall
const WALK_SPEED = 64;      // world units a second, matched to the walk cycle

const sectorMid = (id: string | undefined): number => {
  const l = LOCATIONS.find(q => q.id === id) ?? LOCATIONS.find(q => q.id === 'camp')!;
  return midOf(l);
};

/** Order a group so neighbours like each other: start with whoever is most
 *  liked by the group, then repeatedly add the person the last one placed
 *  likes most. Deterministic: ties keep the original order. */
function chain(vs: Villager[], score: (a: Villager, b: Villager) => number): Villager[] {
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
const spacing = (w: number): number => (w >= 60 ? 44 : w >= 30 ? 56 : w <= -45 ? 112 : w < -15 ? 86 : 70);

export class Stage {
  private cv = document.createElement('canvas');
  private g = this.cv.getContext('2d')!;
  private meadow: Meadow;
  private people: People;
  private actors = new Map<VillagerId, Actor>();
  private scene: Scene = { mode: 'morning' };
  private cam = 0;
  private camTarget = 0;
  private t = 0;
  private last = 0;
  private raf = 0;
  private tag: { id: VillagerId; until: number } | null = null;
  private d: Director;
  /** Pixel density, capped, and lowered for good if a device cannot keep up:
   *  fill rate is the cost here, and a sharper island that stutters is worse
   *  than a softer one that does not. */
  private density = Math.min(1.5, window.devicePixelRatio || 1);
  private slow = 0;

  /** What a choice just did, acted out (D60): an emote over each head that
   *  felt something, and a body that turns toward or away. Cleared by the
   *  next scene. */
  private reactions: (Reaction & { at: number })[] = [];
  private reactingTo: Map<VillagerId, Reaction> = new Map();
  /** Between choices, neighbours react to each other now and then (D64):
   *  a small heart between friends, a small storm cloud across a feud. */
  private ambient: (Reaction & { at: number }) | null = null;
  private ambientBeat = -1;

  /** Fixed size and no clock of its own: the clip recorder drives it. */
  private fixed: { w: number; h: number } | null = null;

  constructor(host: HTMLElement | null, d: Director, fixed?: { w: number; h: number }) {
    this.d = d;
    this.meadow = new Meadow(this.g);
    this.people = new People(this.g);
    if (fixed) {
      this.fixed = fixed; this.density = 1;
      this.cv.width = fixed.w; this.cv.height = fixed.h;
      return;
    }
    if (!host) throw new Error('a live stage needs somewhere to live');
    this.cv.className = 'stage-canvas';
    this.cv.setAttribute('role', 'img');
    this.cv.setAttribute('aria-label', 'The island, with the villagers where they are working today. Tap a villager to see their name.');
    host.replaceChildren(this.cv);
    this.cv.addEventListener('pointerdown', e => this.tap(e));
    const frame = (now: number) => {
      const dt = this.last ? Math.min(0.05, Math.max(0, (now - this.last) / 1000)) : 0;
      this.last = now; this.t += dt;
      if (dt > 1 / 40 && this.t > 2) this.slow++; else this.slow = Math.max(0, this.slow - 0.25);
      if (this.slow > 45 && this.density > 1) { this.density = 1; this.slow = 0; }
      this.step(dt); this.draw();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  /** A new scene. Anybody far from where it needs them is cut to just
   *  outside it and walks the last stretch in: the island is five thousand
   *  units long and nobody wants to watch Otto cross it. */
  set(scene: Scene): void {
    this.scene = scene;
    this.reactions = []; this.reactingTo.clear();
    for (const [id, p] of this.plan()) {
      const a = this.actors.get(id); if (!a) continue;
      const gap = p.x - a.x;
      if (Math.abs(gap) > 260) a.x = p.x - Math.sign(gap) * 180;
    }
    this.cam = Math.max(0, Math.min(WORLD_W - VIEW_W, this.camTarget - VIEW_W / 2));
  }
  stop(): void { cancelAnimationFrame(this.raf); }

  /** Swap in a rebuilt island (a redone day). Everyone keeps where they
   *  are standing and walks to wherever the new state puts them. */
  setDirector(d: Director): void { this.d = d; }

  /** Act out a choice's consequences in the current scene. */
  react(rs: readonly Reaction[]): void {
    this.reactions = rs.map((r, i) => ({ ...r, at: this.t + i * 0.18 }));
    this.reactingTo = new Map(rs.map(r => [r.id, r]));
  }

  /** The canvas, for a recorder to read. */
  get canvas(): HTMLCanvasElement { return this.cv; }

  /** Advance and draw one frame by hand (fixed-size stages only). */
  advance(dt: number): void { this.t += dt; this.step(dt); this.draw(); }

  /** Put the camera where the scene wants it now, rather than easing over. */
  settle(): void { this.step(0); this.cam = Math.max(0, Math.min(WORLD_W - VIEW_W, this.camTarget - VIEW_W / 2)); }

  private get hour(): Hour {
    return this.scene.mode === 'morning' || this.scene.mode === 'rescue' ? 'dawn' : this.scene.mode === 'card' ? 'day' : this.scene.mode === 'evening' ? 'dusk' : 'night';
  }

  /* --------------------------- where everyone goes --------------------------- */

  /** Targets for this instant, from the scene and the Director's state. */
  private plan(): Map<VillagerId, { x: number; rest: Pose; faceTo: number | null; seat: number; stance?: Stance }> {
    const d = this.d, out = new Map<VillagerId, { x: number; rest: Pose; faceTo: number | null; seat: number; stance?: Stance }>();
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

    const sc = this.scene;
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
      this.camTarget = meet;
      // After a choice, bodies say what changed: warmth turns toward and
      // reaches out, a grudge turns its back, a fall in standing sits down.
      for (const [id, r] of this.reactingTo) {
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
      this.camTarget = (left + this.boatX()) / 2;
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
      this.camTarget = camp;
    } else {
      // Morning: drift between the places people are working.
      const used = [...bySector.keys()].map(sectorMid).sort((a, b) => a - b);
      this.camTarget = used.length ? used[Math.floor(this.t / 4) % used.length]! : camp;
    }
    return out;
  }

  private step(dt: number): void {
    const plan = this.plan(), present = new Set(plan.keys());
    for (const [id, p] of plan) {
      let a = this.actors.get(id);
      if (!a) { a = { x: p.x, tx: p.x, face: 1, t: (id.charCodeAt(id.length - 1) % 7) * 0.37, rest: p.rest, faceTo: p.faceTo, seat: p.seat, seen: true, away: false, stance: null }; this.actors.set(id, a); }
      a.tx = p.x; a.rest = p.rest; a.faceTo = p.faceTo; a.seat = p.seat; a.seen = true; a.stance = p.stance ?? null; a.away = p.stance === 'away';
      a.t += dt;
      // Anybody with a long walk ahead who is off camera is cut in just
      // outside where they are going — targets change after a scene is set
      // (the morning assignment), and nobody wants to watch Otto cross the
      // island to get to the dock.
      const offCam = a.x < this.cam - 60 || a.x > this.cam + VIEW_W + 60;
      if (Math.abs(a.tx - a.x) > 260 && offCam) a.x = a.tx - Math.sign(a.tx - a.x) * 180;
      const dx = a.tx - a.x;
      if (Math.abs(dx) > 3) { a.x += Math.sign(dx) * Math.min(Math.abs(dx), WALK_SPEED * dt); a.face = dx > 0 ? 1 : -1; }
      else if (a.faceTo !== null && Math.abs(a.faceTo - a.x) > 2) a.face = (a.faceTo > a.x ? 1 : -1) * (a.away ? -1 : 1) as 1 | -1;
    }
    for (const [id, a] of this.actors) if (!present.has(id)) a.seen = false;
    this.mingle();
    const want = Math.max(0, Math.min(WORLD_W - VIEW_W, this.camTarget - VIEW_W / 2));
    this.cam += (want - this.cam) * Math.min(1, dt * 1.6);
  }

  /* --------------------------- drawing --------------------------- */

  private draw(): void {
    const cv = this.cv, w = this.fixed?.w ?? (cv.clientWidth || VIEW_W), h = this.fixed?.h ?? (cv.clientHeight || VIEW_H), dpr = this.density;
    if (!this.fixed && cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = this.g, s = Math.max(w / VIEW_W, h / VIEW_H);
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * (w - VIEW_W * s) / 2, dpr * (h - VIEW_H * s));
    this.meadow.setHour(this.hour);
    this.meadow.drawBack(this.cam, this.t);
    if (this.scene.mode === 'rescue') this.boat();
    const kids = new Set(this.d.children);
    const everyone = this.d.everyone;
    const live = [...this.actors.entries()].filter(([, a]) => a.seen).sort((p, q) => p[1].x - q[1].x);
    const casting = this.scene.mode === 'card' ? new Set(this.scene.card.cast) : new Set<VillagerId>();
    for (const [id, a] of live) {
      const v = everyone.find(q => q.id === id); if (!v) continue;
      const x = a.x - this.cam; if (x < -80 || x > VIEW_W + 80) continue;
      const moving = Math.abs(a.tx - a.x) > 3;
      const state: RigState = { t: a.t, face: a.face, pose: moving ? 'walk' : a.rest, blink: (a.t % 3.9) };
      const y = groundY(a.x) - VIEW_TOP - a.seat;
      // On twos, like hand-drawn keys: the pose updates 12 times a second.
      const stepped: RigState = { ...state, t: Math.floor(state.t * 12) / 12 };
      this.people.draw(v, poseFor(stepped), x, y, a.face, kids.has(id) ? K * 0.6 : K, stepped.t, state.blink < 0.11, this.mood(v, a));
      const emote = this.reactions.find(r => r.id === id && this.t - r.at < 3.4) ?? (this.ambient?.id === id ? this.ambient : undefined);
      if (emote) this.emote(emote, x, y - 108 * (kids.has(id) ? 0.6 : 1) * K * 2 - (casting.has(id) ? 34 : 6));
      if (casting.has(id) || (this.tag && this.tag.id === id && this.tag.until > this.t)) this.label(v.name, x, y - 108 * (kids.has(id) ? 0.6 : 1) * (a.rest === 'sulk' || a.rest === 'sit' ? 0.7 : 1) * K * 2);
    }
    this.meadow.drawFront(this.cam, this.t);
  }

  /** Their week, on their face: what the island thinks of them lifts the
   *  mouth, stress worries the brow, shame hangs the head. A card's own
   *  heat overrides it for the people in it. */
  private mood(v: Villager, a: Actor): Mood {
    const stress = Math.min(1, v.stress / 100), shame = Math.min(1, v.shame / 60);
    const standing = this.d.children.includes(v.id) ? 20 : this.d.standingOf(v.id);
    const m: Mood = {
      brow: stress > 0.55 ? (stress - 0.55) * 2 : 0,
      mouth: Math.max(-1, Math.min(1, standing / 36 - stress * 0.6 - shame * 0.5 + 0.2)),
      down: shame * 16
    };
    if (a.stance && HEATED.has(a.stance)) { m.brow = -1; m.mouth = -0.8; }
    if (a.stance && HURT.has(a.stance)) { m.brow = 0.8; m.mouth = -0.6; m.down += 8; }
    if (a.stance === 'hug' || a.stance === 'comfort') { m.brow = 0.3; m.mouth = 0.7; }
    return m;
  }

  /** Every few seconds, the strongest feeling between two people standing
   *  near each other gets a small emote, taking turns through the pairs in
   *  view. Driven by the stage clock, so no randomness (CLAUDE.md #6). */
  private mingle(): void {
    const beat = Math.floor(this.t / AMBIENT_EVERY);
    if (beat === this.ambientBeat) return;
    this.ambientBeat = beat;
    if (this.reactions.some(r => this.t - r.at < 3.4)) return;
    const near = [...this.actors.entries()].filter(([, a]) => a.seen && Math.abs(a.tx - a.x) < 3 && a.x - this.cam > 20 && a.x - this.cam < VIEW_W - 20);
    const pairs: { a: VillagerId; b: VillagerId; w: number }[] = [];
    for (const [ia, a] of near) for (const [ib, b] of near)
      if (ia < ib && Math.abs(a.x - b.x) < 140 && !this.d.children.includes(ia) && !this.d.children.includes(ib)) {
        const w = this.d.between(ia, ib);
        if (w >= 30 || w <= -45) pairs.push({ a: ia, b: ib, w });
      }
    if (!pairs.length) { this.ambient = null; return; }
    pairs.sort((p, q) => Math.abs(q.w) - Math.abs(p.w) || (p.a < q.a ? -1 : 1));
    const p = pairs[beat % pairs.length]!, who = beat % 2 ? p.a : p.b, other = who === p.a ? p.b : p.a;
    this.ambient = { id: who, toward: other, kind: p.w > 0 ? 'warm' : 'cold', size: 0.15, at: this.t };
  }

  /** A heart for warmth, a storm cloud for a grudge, a rising or sinking
   *  chevron for standing. Pops in, floats up, fades after about three
   *  seconds; bigger for a bigger move. */
  private emote(r: Reaction & { at: number }, x: number, y: number): void {
    const age = this.t - r.at; if (age < 0 || age > 3.4) return;
    const g = this.g, pop = Math.min(1, age / 0.22), fade = age > 2.6 ? 1 - (age - 2.6) / 0.8 : 1;
    const s = (0.75 + r.size * 0.6) * (0.6 + 0.4 * pop) * (age < 0.22 ? 1 + 0.25 * Math.sin(pop * Math.PI) : 1);
    g.save(); g.globalAlpha = Math.max(0, fade); g.translate(x, y - Math.min(age, 2) * 9); g.scale(s, s);
    g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = 'rgba(27,20,38,.8)';
    if (r.kind === 'warm') {
      g.fillStyle = '#F2667A'; g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-14, -2, -8, -14, 0, -6); g.bezierCurveTo(8, -14, 14, -2, 0, 8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-4.5, -5, 2.4, 1.6, -0.6, 0, Math.PI * 2); g.fill();
    } else if (r.kind === 'cold') {
      g.fillStyle = '#6E7686'; g.beginPath(); g.arc(-7, 0, 6, Math.PI * 0.5, Math.PI * 1.5); g.arc(-1, -6, 7, Math.PI, Math.PI * 1.9); g.arc(8, -1, 6, Math.PI * 1.4, Math.PI * 0.5); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#FFD24A'; g.beginPath(); g.moveTo(1, 5); g.lineTo(-3, 12); g.lineTo(1, 12); g.lineTo(-2, 19); g.lineTo(5, 9); g.lineTo(1, 9); g.lineTo(4, 5); g.closePath(); g.fill(); g.lineWidth = 1.2; g.stroke();
    } else {
      const up = r.kind === 'up';
      g.fillStyle = up ? '#F5C243' : '#6B9BD8'; g.beginPath();
      if (up) { g.moveTo(0, -11); g.lineTo(10, 1); g.lineTo(4, 1); g.lineTo(4, 9); g.lineTo(-4, 9); g.lineTo(-4, 1); g.lineTo(-10, 1); }
      else { g.moveTo(0, 11); g.lineTo(10, -1); g.lineTo(4, -1); g.lineTo(4, -9); g.lineTo(-4, -9); g.lineTo(-4, -1); g.lineTo(-10, -1); }
      g.closePath(); g.fill(); g.stroke();
    }
    g.restore();
  }

  private boatX(): number {
    return sectorMid('dock') - 40 + Math.max(0, (this.scene.mode === 'rescue' ? this.scene.leaving.length : 0) - 1) * 30 + 90;
  }

  /** Day 20: the boat, at the end of the jetty, bobbing on its own clock. */
  private boat(): void {
    if (this.scene.mode !== 'rescue') return;
    const g = this.g, wx = this.boatX();
    const x = wx - this.cam, y = groundY(wx) - VIEW_TOP + 4 + Math.sin(this.t * 1.6) * 2;
    if (x < -160 || x > VIEW_W + 160) return;
    g.save(); g.translate(x, y); g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#2B1A14';
    g.fillStyle = '#E9E2D2'; g.beginPath(); g.roundRect(-34, -58, 50, 30, 4); g.fill(); g.stroke();
    g.fillStyle = '#7FB6D6'; g.fillRect(-26, -50, 12, 10); g.fillRect(-8, -50, 12, 10);
    g.fillStyle = '#C8553D'; g.beginPath(); g.moveTo(-70, -28); g.lineTo(62, -28); g.lineTo(46, 0); g.lineTo(-58, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#F4EEE2'; g.fillRect(-62, -20, 118, 4);
    g.restore();
  }

  private label(name: string, x: number, y: number): void {
    const g = this.g;
    g.font = '700 12px Figtree, system-ui, sans-serif';
    const w = g.measureText(name).width + 14;
    g.fillStyle = 'rgba(27,20,38,.68)'; g.beginPath(); g.roundRect(x - w / 2, y - 10, w, 20, 10); g.fill();
    g.fillStyle = '#FFF8E6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x, y + 0.5);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }

  private tap(e: PointerEvent): void {
    const r = this.cv.getBoundingClientRect(), s = Math.max(r.width / VIEW_W, r.height / VIEW_H);
    const wx = (e.clientX - r.left - (r.width - VIEW_W * s) / 2) / s + this.cam;
    let best: VillagerId | null = null, bd = 40;
    for (const [id, a] of this.actors) if (a.seen && Math.abs(a.x - wx) < bd) { bd = Math.abs(a.x - wx); best = id; }
    if (best) this.tag = { id: best, until: this.t + 2.6 };
  }
}
