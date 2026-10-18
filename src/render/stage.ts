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
import type { VillagerId, Villager } from '../sim/villager.ts';
import { People, poseFor, type Pose, type RigState, type Mood } from './people.ts';
import type { Reaction } from '../ui/consequence.ts';
import { Meadow, VIEW_W, VIEW_H, VIEW_TOP, type Hour } from './meadow.ts';
import { groundY, WORLD_W } from './terrain.ts';
import { drawEmote, drawLabel } from './marks.ts';
import type { StageLike } from './stagelike.ts';
import { block, boatX, ambientPick, HEATED, HURT, AMBIENT_EVERY, WALK_SPEED, type Scene, type Mark, type Stance } from './blocking.ts';
export { heatOf, type Scene, type Staged } from './blocking.ts';

interface Actor { x: number; tx: number; face: 1 | -1; t: number; rest: Pose; faceTo: number | null; seat: number; seen: boolean; away: boolean; stance: Stance | null }
const K = 0.62;

export class Stage implements StageLike {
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

  private plan(): Map<VillagerId, Mark> {
    const b = block(this.d, this.scene, this.reactingTo, this.t);
    this.camTarget = b.camTarget;
    return b.marks;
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
      if (emote) drawEmote(this.g, emote, this.t, x, y - 108 * (kids.has(id) ? 0.6 : 1) * K * 2 - (casting.has(id) ? 34 : 6));
      if (casting.has(id) || (this.tag && this.tag.id === id && this.tag.until > this.t)) drawLabel(this.g, v.name, x, y - 108 * (kids.has(id) ? 0.6 : 1) * (a.rest === 'sulk' || a.rest === 'sit' ? 0.7 : 1) * K * 2);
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
    this.ambient = ambientPick(this.d, near.map(([id, a]) => [id, a.x]), beat, this.t);
  }

  private boatX(): number { return boatX(this.scene); }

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

  private tap(e: PointerEvent): void {
    const r = this.cv.getBoundingClientRect(), s = Math.max(r.width / VIEW_W, r.height / VIEW_H);
    const wx = (e.clientX - r.left - (r.width - VIEW_W * s) / 2) / s + this.cam;
    let best: VillagerId | null = null, bd = 40;
    for (const [id, a] of this.actors) if (a.seen && Math.abs(a.x - wx) < bd) { bd = Math.abs(a.x - wx); best = id; }
    if (best) this.tag = { id: best, until: this.t + 2.6 };
  }
}
