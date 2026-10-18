/* ------------------------------------------------------------------ *
 * The 3D stage: the same island and the same blocking as the 2D stage,
 * played by sculpted bodies on a toon-shaded island.
 *
 * It implements StageLike, so the screens cannot tell which stage they
 * have. Where everybody stands comes from blocking.ts; this file only
 * decides how that looks: which way a body turns, which pose and face it
 * wears, where the camera sits. Presentation only — its clock is the
 * frame it is handed, its randomness is streamFor, and it never writes to
 * the Director (CLAUDE.md #6, the 3D renderer).
 * ------------------------------------------------------------------ */

import { PCFSoftShadowMap, PerspectiveCamera, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import type { Director } from '../sim/director.ts';
import type { Villager, VillagerId } from '../sim/villager.ts';
import type { Reaction } from '../ui/consequence.ts';
import type { StageLike } from '../render/stagelike.ts';
import { block, boatX, ambientPick, sectorMid, HEATED, HURT, AMBIENT_EVERY, WALK_SPEED, type Scene, type Stance } from '../render/blocking.ts';
import type { Pose } from '../render/people.ts';
import { drawEmote, drawLabel } from '../render/marks.ts';
import { island, along, standAt, type Island, type Light3 } from './island.ts';
import { figureOf, figureKey } from './figure.ts';
import { Sculptor } from './sculptor.ts';
import { assemble, faceTick, type Rig } from './rig.ts';
import { pose, POSE_OF } from './pose.ts';
import type { Expr } from './face.ts';

interface Actor {
  x: number; tx: number; t: number; rest: Pose; faceTo: number | null; seat: number;
  seen: boolean; stance: Stance | null; heading: number;
  rig: Rig | null; key: string; lane: number;
}

const idHash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** How far a body turns toward the camera while facing someone along the
 *  path: a stage cheat, so the audience sees faces rather than profiles. */
const CHEAT = 0.45;

export class Stage3D implements StageLike {
  private cv = document.createElement('canvas');
  private overlay = document.createElement('canvas');
  private og = this.overlay.getContext('2d')!;
  private renderer: WebGLRenderer;
  private world: Island;
  private cam = new PerspectiveCamera(34, 1, 0.1, 220);
  private sculptor = new Sculptor();
  private actors = new Map<VillagerId, Actor>();
  private scene: Scene = { mode: 'morning' };
  private camX = 0; private camTarget = 0; private camReady = false;
  private t = 0; private last = 0; private raf = 0;
  private d: Director;
  private reactions: (Reaction & { at: number })[] = [];
  private reactingTo = new Map<VillagerId, Reaction>();
  private ambient: (Reaction & { at: number }) | null = null;
  private ambientBeat = -1;
  private tag: { id: VillagerId; until: number } | null = null;
  private fixed: { w: number; h: number } | null = null;
  private density = Math.min(1.5, window.devicePixelRatio || 1);
  private slow = 0; private fast = 0;
  private light: Light3 = 'day';
  /** ?nowatch: keep 3D however slow (software-GL screenshots, debugging). */
  private noWatch = typeof location !== 'undefined' && location.search.includes('nowatch');
  /** Called once if the device cannot keep up even at the lowest density. */
  onTooSlow: (() => void) | null = null;

  constructor(host: HTMLElement | null, d: Director, fixed?: { w: number; h: number }) {
    this.d = d;
    this.renderer = new WebGLRenderer({ canvas: this.cv, antialias: true, preserveDrawingBuffer: !!fixed || location.search.includes('debug'), powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.world = island(d.seed, { grass: 9000 });
    // Sculpt everybody now, in the background, so nobody pops in later.
    for (const v of d.everyone) void this.sculptor.get(figureOf(v, d.children.includes(v.id)));
    if (fixed) { this.fixed = fixed; this.density = 1; this.resize(fixed.w, fixed.h); return; }
    if (!host) throw new Error('a live stage needs somewhere to live');
    const wrap = document.createElement('div'); wrap.className = 'stage3d';
    this.cv.className = 'stage-canvas'; this.cv.setAttribute('role', 'img');
    this.cv.setAttribute('aria-label', 'The island, with the villagers where they are working today. Tap a villager to see their name.');
    this.overlay.className = 'stage-overlay'; this.overlay.setAttribute('aria-hidden', 'true');
    wrap.append(this.cv, this.overlay); host.replaceChildren(wrap);
    this.cv.addEventListener('pointerdown', e => this.tap(e));
    if (location.search.includes('debug')) (window as unknown as { kq3: Stage3D }).kq3 = this;
    const frame = (now: number): void => {
      const dt = this.last ? Math.min(0.05, Math.max(0, (now - this.last) / 1000)) : 0;
      this.last = now; this.t += dt;
      this.watch(dt);
      this.step(dt); this.draw();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  set(scene: Scene): void {
    this.scene = scene;
    this.reactions = []; this.reactingTo.clear();
    // Anybody far from where the scene needs them is cut to just outside it.
    const b = block(this.d, scene, this.reactingTo, this.t);
    for (const [id, m] of b.marks) {
      const a = this.actors.get(id); if (!a) continue;
      const gap = m.x - a.x; if (Math.abs(gap) > 260) a.x = m.x - Math.sign(gap) * 180;
    }
    // A new scene is a cut, as on the 2D stage: the camera does not pan
    // the length of the island to get there.
    this.camTarget = b.camTarget; this.camX = b.camTarget;
  }
  stop(): void { cancelAnimationFrame(this.raf); }
  setDirector(d: Director): void { this.d = d; }
  react(rs: readonly Reaction[]): void {
    this.reactions = rs.map((r, i) => ({ ...r, at: this.t + i * 0.18 }));
    this.reactingTo = new Map(rs.map(r => [r.id, r]));
  }
  get canvas(): HTMLCanvasElement { return this.cv; }
  advance(dt: number): void { this.t += dt; this.step(dt); this.draw(); }
  settle(): void { this.step(0); this.camX = this.camTarget; }

  dispose(): void {
    this.stop(); this.sculptor.dispose(); this.world.dispose();
    for (const a of this.actors.values()) a.rig?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }

  /* --------------------------- frame rate --------------------------- */

  /** Lower the density first; if even that cannot hold 30 fps, hand over
   *  to the 2D stage (CLAUDE.md: the 2D stage is the fallback). */
  private watch(dt: number): void {
    if (this.t < 3 || !this.onTooSlow || this.noWatch) return;
    if (dt > 1 / 30) { this.slow++; this.fast = 0; } else { this.slow = Math.max(0, this.slow - 0.2); this.fast++; }
    if (this.slow > 40) {
      this.slow = 0;
      if (this.density > 1) { this.density = 1; this.renderer.shadowMap.enabled = false; }
      else if (this.density > 0.75) this.density = 0.75;
      else { const f = this.onTooSlow; this.onTooSlow = null; f(); }
    }
  }

  private get lightNow(): Light3 {
    const m = this.scene.mode;
    return m === 'morning' || m === 'rescue' ? 'dawn' : m === 'card' ? 'day' : m === 'evening' ? 'dusk' : 'night';
  }

  /* --------------------------- the actors --------------------------- */

  private step(dt: number): void {
    const b = block(this.d, this.scene, this.reactingTo, this.t), kids = new Set(this.d.children);
    this.camTarget = b.camTarget;
    for (const a of this.actors.values()) a.seen = false;
    for (const [id, m] of b.marks) {
      const v = this.d.everyone.find(q => q.id === id); if (!v) continue;
      let a = this.actors.get(id);
      if (!a) {
        const h = idHash(id);
        a = { x: m.x, tx: m.x, t: (h % 7) * 0.37, rest: m.rest, faceTo: m.faceTo, seat: m.seat, seen: true, stance: null, heading: 0, rig: null, key: '', lane: ((h >>> 4) % 5 - 2) * 0.22 };
        this.actors.set(id, a);
      }
      a.tx = m.x; a.rest = m.rest; a.faceTo = m.faceTo; a.seat = m.seat; a.stance = m.stance ?? null; a.seen = true; a.t += dt;
      this.ensureRig(v, a, kids.has(id));
      // Anybody with a long walk ahead who is off camera is cut in just
      // outside where they are going, as on the 2D stage.
      if (Math.abs(a.tx - a.x) > 260 && Math.abs(a.x - this.camX) > 520) a.x = a.tx - Math.sign(a.tx - a.x) * 180;
      const dx = a.tx - a.x, moving = Math.abs(dx) > 3;
      if (moving) a.x += Math.sign(dx) * Math.min(Math.abs(dx), WALK_SPEED * dt);
      // Which way they face: travel direction when walking; otherwise toward
      // (or away from) whoever the blocking says, cheated toward the camera.
      let want = 0;
      if (moving) want = Math.atan2(Math.sign(dx), 0.25);
      else if (a.faceTo !== null && Math.abs(a.faceTo - a.x) > 2) { const s = Math.sign(a.faceTo - a.x); want = a.stance === 'away' ? Math.atan2(-s, -0.3) : Math.atan2(s, CHEAT); }
      let dh = want - a.heading; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
      a.heading += dh * Math.min(1, dt * 7);
    }
    for (const [id, a] of this.actors) if (!a.seen && a.rig) { a.rig.root.visible = false; void id; }
    this.mingle();
    if (!this.camReady) { this.camX = this.camTarget; this.camReady = true; }
    this.camX += (this.camTarget - this.camX) * Math.min(1, dt * 1.6);
  }

  /** A body appears once the sculptor has it, and is rebuilt if the
   *  villager's figure changes (a child grows up). */
  private ensureRig(v: Villager, a: Actor, kid: boolean): void {
    const fig = figureOf(v, kid), key = figureKey(fig);
    if (a.key === key && a.rig) return;
    const sc = this.sculptor.peek(fig); if (!sc) return;
    if (a.rig) { this.world.scene.remove(a.rig.root); a.rig.dispose(); }
    a.rig = assemble(fig, sc, (idHash(v.id) % 1000) / 1000 * 3.6); a.key = key;
    this.world.scene.add(a.rig.root);
  }

  private mingle(): void {
    const beat = Math.floor(this.t / AMBIENT_EVERY);
    if (beat === this.ambientBeat) return;
    this.ambientBeat = beat;
    if (this.reactions.some(r => this.t - r.at < 3.4)) return;
    const near = [...this.actors.entries()].filter(([, a]) => a.seen && Math.abs(a.tx - a.x) < 3 && Math.abs(a.x - this.camX) < 420);
    this.ambient = ambientPick(this.d, near.map(([id, a]) => [id, a.x] as const), beat, this.t);
  }

  /** Their week on their face; a card's heat overrides it for the cast. */
  private exprOf(v: Villager, a: Actor): Expr {
    const r = this.reactions.find(q => q.id === v.id && this.t - q.at < 3.4 && this.t >= q.at);
    if (r) return r.kind === 'warm' ? (r.size > 0.35 ? 'love' : 'happy') : r.kind === 'cold' ? 'angry' : r.kind === 'up' ? 'smug' : 'hurt';
    if (a.stance && HEATED.has(a.stance)) return 'angry';
    if (a.stance && HURT.has(a.stance)) return a.stance === 'sulk' ? 'hurt' : 'worried';
    if (a.stance === 'hug' || a.stance === 'comfort') return 'happy';
    if (a.stance === 'air') return 'happy';
    if (this.d.children.includes(v.id)) return 'happy';
    const stress = Math.min(1, v.stress / 100), shame = Math.min(1, v.shame / 60), standing = this.d.standingOf(v.id);
    const mouth = standing / 36 - stress * 0.6 - shame * 0.5 + 0.2;
    if (stress > 0.7) return 'worried';
    if (shame > 0.6) return 'hurt';
    if (mouth > 0.75) return 'happy';
    if (this.light === 'night') return 'sleepy';
    return 'neutral';
  }

  /* --------------------------- drawing --------------------------- */

  private resize(w: number, h: number): void {
    const dpr = this.density;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
      this.overlay.width = Math.round(w * dpr); this.overlay.height = Math.round(h * dpr);
    }
    this.cam.aspect = w / h;
    // Portrait screens see less of the path, so pull back a little.
    this.cam.fov = w / h < 1.1 ? 40 : 32; this.cam.updateProjectionMatrix();
  }

  private draw(): void {
    const w = this.fixed?.w ?? (this.cv.clientWidth || 800), h = this.fixed?.h ?? (this.cv.clientHeight || 400);
    this.resize(w, h);
    const L = this.lightNow; if (L !== this.light) { this.light = L; this.world.setLight(L); }
    const p = along(this.camX), ground = standAt(p.x, p.z);
    // Portrait pulls back to fit the group; a card moves in on its cast.
    const back = (w / h < 1.1 ? 1.25 : 1) * (this.scene.mode === 'card' ? 0.78 : 1);
    // High enough to read a group, low enough to keep the horizon in frame.
    this.cam.position.set(p.x + 0.4, ground + 3.6 * back, p.z + 9.2 * back);
    this.cam.lookAt(p.x, ground + 1.0, p.z - 1.2);
    const sun = this.world.sun, off = (sun.userData.offset as Vector3 | undefined) ?? new Vector3(6, 16, 10);
    sun.position.set(p.x + off.x, ground + off.y, p.z + off.z); sun.target.position.set(p.x, ground, p.z); sun.target.updateMatrixWorld();

    // The boat on day 20.
    const boat = this.world.boat; boat.visible = this.scene.mode === 'rescue';
    if (boat.visible) { const bp = along(boatX(this.scene)); boat.position.x = bp.x + 1.2; boat.position.z = bp.z + 1.6; }

    const casting = this.scene.mode === 'card' ? new Set(this.scene.card.cast) : new Set<VillagerId>();
    const heads: { id: VillagerId; v: Villager; at: Vector3; a: Actor }[] = [];
    for (const [id, a] of this.actors) {
      const r = a.rig; if (!r) continue;
      r.root.visible = a.seen; if (!a.seen) continue;
      const v = this.d.everyone.find(q => q.id === id); if (!v) continue;
      const moving = Math.abs(a.tx - a.x) > 3, at = along(a.x), z = at.z + a.lane;
      const sitting = a.rest === 'sit' && !moving;
      r.root.position.set(at.x, sitting ? standAt(at.x, z - 0.28) : standAt(at.x, z), sitting ? z - 0.28 : z);
      r.root.rotation.y = a.heading;
      pose(r, moving ? (Math.abs(a.tx - a.x) > 600 ? 'run' : 'walk') : POSE_OF[a.rest], a.t);
      faceTick(r, a.t, this.exprOf(v, a));
      const selected = !!this.tag && this.tag.id === id && this.tag.until > this.t;
      r.mood.visible = selected; if (selected) { r.mood.position.y = 0.3 * r.HS + Math.sin(this.t * 2) * 0.03; r.mood.rotation.y = this.t * 1.5; }
      r.root.updateMatrixWorld(true);
      heads.push({ id, v, at: r.head.getWorldPosition(new Vector3()), a });
    }
    this.world.tick(this.t);
    this.renderer.render(this.world.scene, this.cam);

    // Emotes and name tags, in 2D over the top, anchored to each head.
    const g = this.og, dpr = this.density;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    for (const hd of heads) {
      const s = hd.at.clone().add(new Vector3(0, 0.28 * (hd.a.rig?.HS ?? 1), 0)).project(this.cam);
      if (s.z > 1) continue;
      const x = (s.x + 1) / 2 * w, y = (1 - s.y) / 2 * h;
      const emote = this.reactions.find(r => r.id === hd.id && this.t - r.at < 3.4) ?? (this.ambient?.id === hd.id ? this.ambient : undefined);
      if (emote) drawEmote(g, emote, this.t, x, y - (casting.has(hd.id) ? 30 : 4));
      if (casting.has(hd.id) || (this.tag && this.tag.id === hd.id && this.tag.until > this.t)) drawLabel(g, hd.v.name, x, y + 4);
    }
    void sectorMid;
  }

  private tap(e: PointerEvent): void {
    const r = this.cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: VillagerId | null = null, bd = 48;
    for (const [id, a] of this.actors) {
      if (!a.seen || !a.rig) continue;
      const s = a.rig.chest.getWorldPosition(new Vector3()).project(this.cam);
      const d = Math.hypot((s.x + 1) / 2 * r.width - mx, (1 - s.y) / 2 * r.height - my);
      if (d < bd) { bd = d; best = id; }
    }
    if (best) this.tag = { id: best, until: this.t + 2.6 };
  }
}
