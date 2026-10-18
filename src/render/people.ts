/* ------------------------------------------------------------------ *
 * People: villagers drawn from life-drawing anatomy, posed by key frames.
 *
 * Replaces the nine-shape rig. Still no sprites and no per-character
 * files: a villager is a hair style and three colours (CLAUDE.md #2), and
 * everything else here is shared by every villager on every island.
 *
 * - Limbs are a FRONT and a BACK contour along the bone, read off life
 *   drawing: the quad swells high at the front of the thigh, the calf high
 *   at the back of the shin, the knee and ankle pinch.
 * - Cycles are keyed from walk and run sheets (contact, down, passing, up)
 *   and interpolated with a looping Catmull-Rom; the body is placed so the
 *   lowest foot is on the ground, which gives the bob for free.
 * - Shoulders counter-rotate against the hips.
 * - Flat colour, one shadow tone laid by an offset copy of each shape so the
 *   shadow edge follows the form; far limbs take the shadow tone.
 *
 * Presentation only. Nothing here reads or advances the simulation's rng
 * (CLAUDE.md #6), and there is no Math.random: the same time gives the same
 * drawing, which the trailer capture depends on.
 * ------------------------------------------------------------------ */

import type { Villager } from '../sim/villager.ts';

export type Pose = 'idle' | 'walk' | 'work' | 'argue' | 'air' | 'run' | 'sit' | 'comfort' | 'crossed' | 'sulk' | 'hug' | 'handover';
export interface RigState { t: number; face: 1 | -1; pose: Pose; blink: number }
/** How a villager feels, drawn on the face: brow -1 angry .. +1 worried,
 *  mouth -1 frown .. +1 smile, down = how far the head hangs (degrees). */
export interface Mood { brow: number; mouth: number; down: number }
const CALM: Mood = { brow: 0, mouth: 0.2, down: 0 };

type Pt = { x: number; y: number };
type RGB = [number, number, number];
type PathFn = () => void;
type Leg3 = [number, number, number];
type Arm2 = [number, number];
export type HandShape = 'relaxed' | 'fist' | 'grip' | 'open' | 'flat' | 'point';

export interface PoseSpec {
  lean: number; chest: number; head: number; twist: number;
  arms: [Arm2, Arm2]; legs: [Leg3, Leg3]; hands: [HandShape, HandShape];
  lift?: number; seated?: boolean; tool?: number; strike?: boolean;
}

const D2R = Math.PI / 180;
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = (c: RGB, a?: number) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const SHADOW = hex('#4B3360'), INK = hex('#2B1A14');
const dark = (c: RGB) => mix(c, SHADOW, 0.3);
const along = (p: Pt, a: number, l: number): Pt => ({ x: p.x + Math.sin(a * D2R) * l, y: p.y + Math.cos(a * D2R) * l });

/* ---------------------------- anatomy ---------------------------- */

interface Seg { L: number; f: number[][]; b: number[][] }
const SEG: Record<'thigh' | 'shin' | 'upper' | 'fore', Seg> = {
  thigh: { L: 46, f: [[0, 9.2], [0.18, 10], [0.5, 8.8], [0.82, 6.6], [1, 5.6]], b: [[0, 10.4], [0.22, 9.6], [0.55, 8], [0.88, 5.8], [1, 5.2]] },
  shin: { L: 45, f: [[0, 5.4], [0.12, 5.2], [0.45, 4.4], [0.8, 3.2], [1, 2.9]], b: [[0, 5.4], [0.2, 7.4], [0.4, 6.6], [0.72, 3.8], [1, 2.9]] },
  upper: { L: 30, f: [[0, 5.2], [0.25, 5.4], [0.65, 4.2], [1, 3.4]], b: [[0, 5.6], [0.35, 5], [0.75, 4.2], [1, 3.4]] },
  fore: { L: 28, f: [[0, 3.4], [0.22, 4.2], [0.7, 2.8], [1, 2.2]], b: [[0, 3.4], [0.18, 4], [0.65, 2.7], [1, 2.2]] }
};
function widthAt(prof: number[][], u: number): number {
  for (let i = 1; i < prof.length; i++) {
    const b = prof[i]!;
    if (u <= b[0]!) {
      const a = prof[i - 1]!; let t = (u - a[0]!) / (b[0]! - a[0]!); t = t * t * (3 - 2 * t);
      return a[1]! + (b[1]! - a[1]!) * t;
    }
  }
  return prof[prof.length - 1]![1]!;
}

/* ---------------------------- builds ---------------------------- */

/** A body and an outfit, DERIVED from what a villager already is, so a
 *  stranger from The Void arrives looking the same with nothing new in
 *  the payload (CLAUDE.md #2).
 *
 *  Only stature and carriage come from personality, and only from
 *  intensity: the loud stand tall with the chest out, the restrained a
 *  little smaller and stooped — a stage convention, not a judgement.
 *  Girth and curve come from a hash of the trait pair and hair, on
 *  purpose: tying a heavier or softer body to effort or warmth would make
 *  the cast's bodies a verdict on them. */
export interface Build {
  /** Limb and torso length, ~0.91..1.09. */ tall: number;
  /** Limb and torso width, 0.9..1.24. */ broad: number;
  /** Curve at the chest and hip, 0..1. */ soft: number;
  /** Chest lean in degrees: negative is chest out. */ carry: number;
  top: 'tee' | 'tank' | 'long';
  bottom: 'shorts' | 'trousers' | 'skirt';
}
const fnv = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export function buildOf(v: Pick<Villager, 'traits' | 'look' | 'core'>): Build {
  const h = fnv(`${v.traits[0]}|${v.traits[1]}|${v.look.hair}`), loud = v.core.intensity;
  const pick = <T>(xs: readonly T[], salt: number): T => xs[((h >>> salt) & 0xff) % xs.length]!;
  return {
    tall: 1 + 0.07 * loud + (((h >>> 3) & 7) - 3.5) * 0.006,
    broad: pick([0.9, 0.96, 1, 1.06, 1.14, 1.24], 8),
    soft: pick([0, 0.2, 0.45, 0.7, 1], 16),
    carry: -3 * loud,
    // The loud bare their arms; the restrained cover up.
    top: loud > 0.3 ? 'tank' : loud < -0.3 ? 'long' : 'tee',
    bottom: pick(['shorts', 'shorts', 'trousers', 'skirt'] as const, 24)
  };
}
const PLAIN: Build = { tall: 1, broad: 1, soft: 0.3, carry: 0, top: 'tee', bottom: 'shorts' };

export class People {
  private g: CanvasRenderingContext2D;
  private lightX = 1;
  /** The build being drawn: lengths and widths scale every segment. */
  private b: Build = PLAIN;
  outlines = true;

  constructor(g: CanvasRenderingContext2D) { this.g = g; }

  private smooth(pts: Pt[]): void {
    const g = this.g;
    for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i]!.x, pts[i]!.y, (pts[i]!.x + pts[i + 1]!.x) / 2, (pts[i]!.y + pts[i + 1]!.y) / 2);
    const e = pts[pts.length - 1]!; g.lineTo(e.x, e.y);
  }

  /** One segment's outline from joint p at angle a (degrees from straight
   *  down, + forward), as a closed smooth path. */
  private seg(seg: Seg, p: Pt, a: number, k: number): PathFn {
    const d = { x: Math.sin(a * D2R), y: Math.cos(a * D2R) }, n = { x: d.y, y: -d.x }, F: Pt[] = [], B: Pt[] = [], N = 10;
    for (let i = 0; i <= N; i++) {
      const u = i / N, L = seg.L * this.b.tall, c = { x: p.x + d.x * L * u * k, y: p.y + d.y * L * u * k };
      const wf = widthAt(seg.f, u) * k * this.b.broad, wb = widthAt(seg.b, u) * k * this.b.broad;
      F.push({ x: c.x + n.x * wf, y: c.y + n.y * wf }); B.push({ x: c.x - n.x * wb, y: c.y - n.y * wb });
    }
    const end = { x: p.x + d.x * seg.L * this.b.tall * k, y: p.y + d.y * seg.L * this.b.tall * k };
    const wE = (widthAt(seg.f, 1) + widthAt(seg.b, 1)) / 2 * k * this.b.broad, wS = (widthAt(seg.f, 0) + widthAt(seg.b, 0)) / 2 * k * this.b.broad;
    return () => {
      const g = this.g;
      g.moveTo(F[0]!.x, F[0]!.y); this.smooth(F);
      g.quadraticCurveTo(end.x + d.x * wE * 1.3, end.y + d.y * wE * 1.3, B[N]!.x, B[N]!.y);
      this.smooth(B.slice().reverse());
      g.quadraticCurveTo(p.x - d.x * wS * 1.3, p.y - d.y * wS * 1.3, F[0]!.x, F[0]!.y);
      g.closePath();
    };
  }

  /** Ink for the whole group first, then fills, so a limb has no seam; then
   *  one shadow tone by an offset copy. Far parts are the shadow tone. */
  private group(parts: PathFn[], base: RGB, far: boolean): void {
    const g = this.g, col = far ? dark(base) : base;
    if (this.outlines) {
      g.strokeStyle = css(INK); g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = 2.1;
      for (const p of parts) { g.beginPath(); p(); g.stroke(); }
    }
    g.fillStyle = css(col); for (const p of parts) { g.beginPath(); p(); g.fill(); }
    if (far) return;
    g.save(); g.beginPath(); for (const p of parts) p(); g.clip();
    g.fillStyle = css(dark(base)); for (const p of parts) { g.beginPath(); p(); g.fill(); }
    g.translate(this.lightX * 2.6, -2.2); g.fillStyle = css(base); for (const p of parts) { g.beginPath(); p(); g.fill(); }
    g.restore();
  }

  /* ---------------------------- hands ---------------------------- */
  private hand(shape: HandShape): { path: PathFn; lines: PathFn } {
    const g = this.g, ln = (a: number, b: number, c: number, d: number) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
    const fist = () => { g.moveTo(-2.6, -0.4); g.quadraticCurveTo(-3.8, 4, -3.2, 8); g.quadraticCurveTo(-2.6, 10.4, 0.4, 10.2); g.quadraticCurveTo(3.8, 10, 4, 7); g.quadraticCurveTo(4.4, 4, 3, 1.6); g.quadraticCurveTo(2.2, -0.6, -2.6, -0.4); g.closePath(); };
    switch (shape) {
      case 'fist': return { path: fist, lines: () => { ln(1, 4.4, 3.4, 4.8); ln(1, 6.6, 3.6, 7); ln(0.4, 2.2, 2.4, 5.4); } };
      case 'grip': return { path: fist, lines: () => { ln(0.4, 2.2, 2.4, 5.4); ln(1, 6.6, 3.6, 7); } };
      case 'open': return { path: () => { g.moveTo(-2.6, -0.4); g.quadraticCurveTo(-3.4, 6, -2.8, 13); g.quadraticCurveTo(-2.4, 15.6, -0.4, 15.4); g.quadraticCurveTo(1.6, 15, 1.8, 12.4); g.lineTo(2.2, 7.4); g.lineTo(3, 5.4); g.quadraticCurveTo(6.6, 7.4, 7.4, 6); g.quadraticCurveTo(7.4, 4.4, 4.2, 2.4); g.quadraticCurveTo(3.2, 0, 2.6, -0.6); g.closePath(); },
        lines: () => { ln(-1, 8, -0.8, 14.4); ln(0.6, 8, 0.8, 14); } };
      case 'flat': return { path: () => { g.moveTo(-2.4, -0.4); g.quadraticCurveTo(-3, 6, -2.4, 13.6); g.quadraticCurveTo(-2, 15.8, 0, 15.6); g.quadraticCurveTo(2, 15.2, 2.2, 12.8); g.quadraticCurveTo(2.8, 6, 2.6, -0.6); g.closePath(); },
        lines: () => { ln(0, 8.4, 0.2, 14.6); ln(1.4, 3, 2.2, 7.6); } };
      case 'point': return { path: () => { fist(); g.moveTo(1.4, 6.6); g.quadraticCurveTo(2.6, 11, 2.4, 15.6); g.quadraticCurveTo(3.4, 16.8, 4, 15.4); g.quadraticCurveTo(4.4, 11, 3.8, 6.2); g.closePath(); },
        lines: () => { ln(0.4, 2.2, 2.4, 5.4); ln(-0.4, 8, 1.4, 8.6); } };
      default: return { path: () => { g.moveTo(-2.6, -0.4); g.quadraticCurveTo(-3.4, 4, -2.8, 7.4); g.quadraticCurveTo(-2.6, 10.2, -0.4, 11.6); g.quadraticCurveTo(1.8, 12.4, 2.6, 10.2); g.quadraticCurveTo(3, 8.2, 1.4, 7.2); g.lineTo(2.8, 5); g.quadraticCurveTo(5, 5.6, 5.2, 3.6); g.quadraticCurveTo(4.8, 1, 2.6, -0.6); g.closePath(); },
        lines: () => { ln(-2.2, 7.6, 0.8, 8.8); ln(1.6, 4.6, 2.8, 5.2); } };
    }
  }

  /* ---------------------------- the body ---------------------------- */

  /** Draw a villager in a pose, feet on the ground at (x, y). */
  draw(v: Villager, pose: PoseSpec, x: number, y: number, dir: 1 | -1, k: number, t: number, blink: boolean, mood: Mood = CALM): void {
    const g = this.g, L = v.look, B = this.b = 'core' in v && v.core ? buildOf(v) : PLAIN, T = B.tall;
    const C = { skin: hex(L.skin), top: hex(L.shirt), shorts: hex(L.dark), hair: hex(L.hairCol), shoe: hex('#EDE3D0'), sole: hex('#5B4A60') };
    const tw = pose.twist * D2R, lean = pose.lean, chestA = lean + pose.chest + B.carry;
    pose = { ...pose, head: pose.head + mood.down };
    const hip = { x: 0, y: 0 }, waist = along(hip, 180 - lean, 20 * k * T), shoulder = along(waist, 180 - chestA, 32 * k * T);
    const neck = along(shoulder, 180 - (chestA * 0.6 + pose.head * 0.3), 7 * k);
    const headA = pose.head + chestA * 0.4, headC = along(neck, 180 - headA, 12 * k);
    const legs = pose.legs.map((Lg, i) => {
      const side = i === 0 ? 1 : -1, th = Lg[0], sh = th - Lg[1];
      const hp = { x: side * (1.5 - Math.sin(tw) * 3.6) * k, y: 0 }, knee = along(hp, th, SEG.thigh.L * k * T), ankle = along(knee, sh, SEG.shin.L * k * T);
      return { hip: hp, knee, ankle, t: th, s: sh, foot: sh + 90 + Lg[2] };
    });
    const arms = pose.arms.map((A, i) => {
      const side = i === 0 ? 1 : -1;
      const sp = { x: shoulder.x + side * (2 + Math.sin(tw) * 7) * k * B.broad, y: shoulder.y + (2 - side * Math.sin(tw) * 1.2) * k };
      const elbow = along(sp, A[0], SEG.upper.L * k * T), f = A[0] + A[1], wrist = along(elbow, f, SEG.fore.L * k * T);
      return { sh: sp, elbow, wrist, u: A[0], f, shape: pose.hands[i]! };
    });
    // Ground: the lowest thing that can bear weight touches it.
    let low = -1e9;
    for (const l of legs) low = Math.max(low, l.ankle.y + 6 * k, l.knee.y + 5 * k);
    if (pose.seated) low = Math.max(low, 10 * k);

    this.lightX = dir;
    g.fillStyle = 'rgba(58,40,98,.26)'; g.beginPath(); g.ellipse(x, y + 2, 20 * k, 6 * k, 0, 0, Math.PI * 2); g.fill();
    g.save(); g.translate(x, y - low - (pose.lift ?? 0) * k); g.scale(dir, 1);
    this.leg(legs[1]!, C, true, k); this.arm(arms[1]!, C, true, k);
    this.torso(hip, waist, shoulder, headC, lean, chestA, tw, C, k);
    this.leg(legs[0]!, C, false, k);
    if (B.bottom === 'skirt') this.skirt(hip, lean, legs, C, k);
    this.head(L.hair, C, headC, headA, k, t, blink, mood);
    if (pose.tool !== undefined) this.tool(arms[0]!, pose, k);
    this.arm(arms[0]!, C, false, k);
    g.restore();
  }

  private leg(l: { hip: Pt; knee: Pt; ankle: Pt; t: number; s: number; foot: number }, C: Record<string, RGB>, far: boolean, k: number): void {
    const g = this.g;
    const foot: PathFn = () => {
      g.save(); g.translate(l.ankle.x, l.ankle.y); g.rotate(-(l.foot - 90) * D2R); g.scale(k, k);
      g.moveTo(-4, -3.4); g.quadraticCurveTo(-7.2, 1, -6, 5.6); g.lineTo(13, 6); g.quadraticCurveTo(17.6, 5.2, 15.6, 1.4);
      g.quadraticCurveTo(9, -0.4, 3.2, -3.4); g.closePath(); g.restore();
    };
    const trousers = this.b.bottom === 'trousers';
    // Trousers are the leg in cloth, a touch fuller than the leg inside it.
    if (trousers) { const bw = this.b.broad; this.b = { ...this.b, broad: bw * 1.12 }; this.group([this.seg(SEG.thigh, l.hip, l.t, k), this.seg(SEG.shin, l.knee, l.s, k)], C.shorts!, far); this.b = { ...this.b, broad: bw }; }
    else this.group([this.seg(SEG.thigh, l.hip, l.t, k), this.seg(SEG.shin, l.knee, l.s, k)], C.skin!, far);
    // Shorts: the top of the thigh, cut straight at the hem. Under a skirt
    // they are the lining, and nobody sees the hem.
    if (!trousers) {
      const shorts = this.seg({ L: 46, f: [[0, 10.6], [0.3, 10.4], [0.34, 10.2]], b: [[0, 11.4], [0.3, 10.6], [0.34, 10.4]] }, l.hip, l.t, k);
      this.cut(l.hip, l.t, 14 * k * this.b.tall, k, () => this.group([shorts], C.shorts!, far), shorts);
    }
    this.group([foot], C.shoe!, far);
    g.fillStyle = css(far ? dark(C.sole!) : C.sole!);
    g.save(); g.translate(l.ankle.x, l.ankle.y); g.rotate(-(l.foot - 90) * D2R); g.scale(k, k);
    g.beginPath(); g.moveTo(-5.6, 4); g.lineTo(13.6, 4.2); g.quadraticCurveTo(15.4, 5, 12, 5.8); g.lineTo(-5.4, 5.4); g.closePath(); g.fill(); g.restore();
    if (!far) {
      const kc = along(l.knee, l.t, 1.5 * k), n = { x: Math.cos(l.t * D2R), y: -Math.sin(l.t * D2R) };
      g.strokeStyle = css(INK, 0.55); g.lineWidth = 1.1; g.beginPath();
      g.moveTo(kc.x + n.x * 1.5 * k, kc.y + n.y * 1.5 * k);
      g.quadraticCurveTo(kc.x + n.x * 4.4 * k, kc.y + n.y * 4.4 * k + 2 * k, kc.x + n.x * 3 * k, kc.y + n.y * 3 * k + 3.6 * k); g.stroke();
    }
  }

  /** Clothing over a limb: draw only above a hem line `at` along the bone. */
  private cut(root: Pt, a: number, at: number, k: number, draw: () => void, path: PathFn): void {
    const g = this.g, c = along(root, a, at), n = { x: Math.cos(a * D2R), y: -Math.sin(a * D2R) }, d = { x: Math.sin(a * D2R), y: Math.cos(a * D2R) };
    g.save(); g.beginPath();
    g.moveTo(c.x + n.x * 30 * k, c.y + n.y * 30 * k); g.lineTo(c.x - n.x * 30 * k, c.y - n.y * 30 * k);
    g.lineTo(c.x - n.x * 30 * k - d.x * 60 * k, c.y - n.y * 30 * k - d.y * 60 * k); g.lineTo(c.x + n.x * 30 * k - d.x * 60 * k, c.y + n.y * 30 * k - d.y * 60 * k);
    g.closePath(); g.clip(); draw(); g.restore();
    if (this.outlines) {
      g.save(); g.beginPath(); path(); g.clip(); g.strokeStyle = css(INK); g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(c.x + n.x * 14 * k, c.y + n.y * 14 * k); g.lineTo(c.x - n.x * 14 * k, c.y - n.y * 14 * k); g.stroke(); g.restore();
    }
  }

  private arm(a: { sh: Pt; elbow: Pt; wrist: Pt; u: number; f: number; shape: HandShape }, C: Record<string, RGB>, far: boolean, k: number): void {
    const g = this.g, H = this.hand(a.shape);
    const hand: PathFn = () => { g.save(); g.translate(a.wrist.x, a.wrist.y); g.rotate(-a.f * D2R); g.scale(k, k); H.path(); g.restore(); };
    if (this.b.top === 'long') {
      this.group([hand], C.skin!, far);
      const bw = this.b.broad; this.b = { ...this.b, broad: bw * 1.1 };
      this.group([this.seg(SEG.upper, a.sh, a.u, k), this.seg(SEG.fore, a.elbow, a.f, k)], C.top!, far);
      this.b = { ...this.b, broad: bw };
    } else this.group([this.seg(SEG.upper, a.sh, a.u, k), this.seg(SEG.fore, a.elbow, a.f, k), hand], C.skin!, far);
    if (!far) { g.save(); g.translate(a.wrist.x, a.wrist.y); g.rotate(-a.f * D2R); g.scale(k, k); g.strokeStyle = css(INK, 0.7); g.lineWidth = 0.7; g.lineCap = 'round'; H.lines(); g.restore(); }
    if (this.b.top !== 'tee') return;
    const sleeve = this.seg({ L: 30, f: [[0, 6.6], [0.3, 6.8], [0.42, 6.4]], b: [[0, 7], [0.3, 6.6], [0.42, 6.2]] }, a.sh, a.u, k);
    this.cut(a.sh, a.u, 12 * k * this.b.tall, k, () => this.group([sleeve], C.top!, false || far), sleeve);
  }

  private torso(hip: Pt, waist: Pt, shoulder: Pt, headC: Pt, hipN: number, cN: number, tw: number, C: Record<string, RGB>, k: number): void {
    const g = this.g;
    const st = (p: Pt, a: number, f: number, b: number) => { const n = { x: Math.cos(a * D2R), y: Math.sin(a * D2R) }; return { f: { x: p.x + n.x * f * k, y: p.y + n.y * f * k }, b: { x: p.x - n.x * b * k, y: p.y - n.y * b * k } }; };
    const chest = along(waist, 180 - cN, 18 * k * this.b.tall), turn = Math.abs(Math.sin(tw));
    const W = this.b.broad, sf = this.b.soft;
    const S = [st(along(hip, 180 - hipN, -6 * k), hipN, 8.5 * W, (9.4 + sf * 0.8) * W), st(hip, hipN, 9.6 * W, (11.2 + sf * 1.6) * W), st(waist, (hipN + cN) / 2, (7.6 - sf * 0.4) * W, (6.8 - sf * 0.6) * W), st(chest, cN, (10.2 + turn * 2.4 + sf * 1.8) * W, 8.4 * W), st(shoulder, cN, (7 + turn * 1.6) * W, (8.4 - sf * 0.6) * W)];
    const torso: PathFn = () => {
      const F = S.map(s => s.f), Bk = S.map(s => s.b).reverse();
      g.moveTo(F[0]!.x, F[0]!.y); this.smooth(F);
      const top = along(shoulder, 180 - cN, (this.b.top === 'tank' ? 1 : 4) * k); g.quadraticCurveTo(top.x, top.y, Bk[0]!.x, Bk[0]!.y); this.smooth(Bk);
      const bot = along(hip, 180 - hipN, -11 * k); g.quadraticCurveTo(bot.x, bot.y, F[0]!.x, F[0]!.y); g.closePath();
    };
    const neck: PathFn = () => {
      const a = cN * 0.6, n = { x: Math.cos(a * D2R), y: Math.sin(a * D2R) };
      g.moveTo(shoulder.x + n.x * 4.6 * k, shoulder.y + n.y * 4.6 * k); g.lineTo(headC.x + n.x * 3.4 * k, headC.y + n.y * 3.4 * k + 6 * k);
      g.lineTo(headC.x - n.x * 4 * k, headC.y - n.y * 4 * k + 6 * k); g.lineTo(shoulder.x - n.x * 5 * k, shoulder.y - n.y * 5 * k); g.closePath();
    };
    this.group([neck], C.skin!, false);
    this.group([torso], C.shorts!, false);
    // Tee above a low waistband, shorts below it.
    const mid = (hipN + cN) / 2, n = { x: Math.cos(mid * D2R), y: Math.sin(mid * D2R) }, up = { x: n.y, y: -n.x };
    const wl = along(hip, 180 - hipN, 9 * k);
    g.save(); g.beginPath();
    g.moveTo(wl.x + n.x * 30 * k, wl.y + n.y * 30 * k); g.lineTo(wl.x - n.x * 30 * k, wl.y - n.y * 30 * k);
    g.lineTo(wl.x - n.x * 30 * k + up.x * 80 * k, wl.y - n.y * 30 * k + up.y * 80 * k); g.lineTo(wl.x + n.x * 30 * k + up.x * 80 * k, wl.y + n.y * 30 * k + up.y * 80 * k);
    g.closePath(); g.clip(); this.group([torso], C.top!, false);
    if (this.outlines) { g.strokeStyle = css(INK); g.lineWidth = 2.2; g.beginPath(); g.moveTo(wl.x + n.x * 14 * k, wl.y + n.y * 14 * k); g.lineTo(wl.x - n.x * 14 * k, wl.y - n.y * 14 * k); g.stroke(); }
    const c2 = along(waist, 180 - cN, 8 * k);
    g.strokeStyle = css(dark(C.top!)); g.lineWidth = 1.2; g.beginPath(); g.moveTo(c2.x - n.x * 4 * k, c2.y - n.y * 4 * k);
    g.quadraticCurveTo(c2.x + up.x * 3 * k, c2.y + up.y * 3 * k, c2.x + n.x * 5 * k, c2.y + n.y * 5 * k - 2 * k); g.stroke();
    g.restore();
  }

  /** A skirt: one flared panel from the waistband to mid-thigh, over both
   *  legs, swinging with whichever thigh is further forward. */
  private skirt(hip: Pt, lean: number, legs: { t: number }[], C: Record<string, RGB>, k: number): void {
    const g = this.g, W = this.b.broad, a0 = Math.max(...legs.map(l => l.t)), a1 = Math.min(...legs.map(l => l.t));
    const top = along(hip, 180 - lean, 9 * k), len = 30 * k * this.b.tall;
    const front = along(hip, Math.max(8, a0 + 6), len), back = along(hip, Math.min(-8, a1 - 6), len);
    const n = { x: Math.cos(lean * D2R), y: Math.sin(lean * D2R) };
    this.group([() => {
      g.moveTo(top.x + n.x * 9.4 * W * k, top.y + n.y * 9.4 * W * k);
      g.quadraticCurveTo(front.x + 10 * W * k, (top.y + front.y) / 2, front.x + 8 * W * k, front.y);
      g.quadraticCurveTo((front.x + back.x) / 2, Math.max(front.y, back.y) + 3 * k, back.x - 10 * W * k, back.y);
      g.quadraticCurveTo(back.x - 12 * W * k, (top.y + back.y) / 2, top.x - n.x * 11 * W * k, top.y - n.y * 11 * W * k);
      g.closePath();
    }], C.shorts!, false);
  }

  private head(style: string, C: Record<string, RGB>, c: Pt, a: number, k: number, t: number, blink: boolean, mood: Mood): void {
    const g = this.g, hair = C.hair!, skin = C.skin!, sway = Math.sin(t * 2.2) * 1.2;
    g.save(); g.translate(c.x, c.y); g.rotate(a * D2R * 0.9); g.scale(k, k);
    if (style === 'long') this.group([() => { g.moveTo(-9.4, -6); g.bezierCurveTo(-13.4, 4, -12.6 + sway, 16, -9.4 + sway, 24); g.quadraticCurveTo(-5, 25, -2.6, 20 + sway * 0.4); g.quadraticCurveTo(-4.4, 10, -3, 2); g.closePath(); }], hair, false);
    if (style === 'bob') this.group([() => { g.moveTo(-10, -6); g.bezierCurveTo(-12.8, 2, -11.6, 8, -8, 10.4); g.quadraticCurveTo(-3, 11.4, -1.4, 9.4); g.lineTo(-2, 0); g.closePath(); }], hair, false);
    this.group([() => {
      g.moveTo(-2.4, 8.8); g.bezierCurveTo(-9.6, 8.2, -10.8, -4.2, -9.2, -7.4); g.bezierCurveTo(-7, -12.4, 3.2, -12.8, 6.4, -8.6);
      g.bezierCurveTo(7.4, -7, 7.6, -5, 7.1, -3.6); g.quadraticCurveTo(7.3, -2.4, 8, -1.2); g.quadraticCurveTo(9.6, 0.4, 8.4, 1.3);
      g.quadraticCurveTo(7.8, 1.6, 7.6, 2.2); g.quadraticCurveTo(8.4, 2.9, 7.9, 3.6); g.quadraticCurveTo(7.3, 4.1, 7.7, 4.7);
      g.quadraticCurveTo(8, 5.6, 7.2, 6.1); g.bezierCurveTo(7, 7.8, 5.6, 9.2, 3, 9.2); g.quadraticCurveTo(0.4, 9.2, -2.4, 8.8); g.closePath();
    }], skin, false);
    this.group([() => { g.moveTo(-1, -2.4); g.bezierCurveTo(-4.6, -3.6, -5, 3.2, -1.6, 3.6); g.quadraticCurveTo(-0.6, 0.6, -1, -2.4); g.closePath(); }], skin, false);
    g.strokeStyle = css(INK); g.lineCap = 'round';
    if (blink) { g.lineWidth = 0.9; g.beginPath(); g.moveTo(2.6, -2.4); g.quadraticCurveTo(4.2, -1.6, 5.6, -2.4); g.stroke(); }
    else {
      g.fillStyle = '#FBF6EE'; g.beginPath(); g.moveTo(2.8, -2.6); g.quadraticCurveTo(4.6, -4.2, 6, -2.8); g.quadraticCurveTo(4.6, -1.6, 2.8, -2.6); g.fill();
      g.fillStyle = css([62, 40, 30]); g.beginPath(); g.ellipse(4.9, -2.8, 0.9, 1.2, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = css(INK); g.beginPath(); g.ellipse(5.1, -2.8, 0.5, 0.8, 0, 0, Math.PI * 2); g.fill();
      g.lineWidth = 0.9; g.beginPath(); g.moveTo(2.6, -2.7); g.quadraticCurveTo(4.6, -4.5, 6.3, -2.9); g.stroke();
    }
    // The brow carries most of a feeling at this size: angry pulls the inner
    // end down toward the nose, worried lifts it.
    const bIn = -5.4 + (mood.brow < 0 ? -mood.brow * 1.6 : -mood.brow * 1.4), bOut = -5.4 + (mood.brow > 0 ? mood.brow * 0.6 : 0);
    g.lineWidth = 1.1; g.strokeStyle = css(mix(hair, INK, 0.4)); g.beginPath(); g.moveTo(2, bOut); g.quadraticCurveTo(4.4, Math.min(bIn, bOut) - 1, 6.6, bIn); g.stroke();
    if (mood.brow < -0.4 && !blink) { g.fillStyle = css(skin); g.beginPath(); g.moveTo(2.6, -3.6); g.quadraticCurveTo(4.6, -4.8, 6.4, -3.2); g.lineTo(6.4, -4.6); g.lineTo(2.6, -4.6); g.closePath(); g.fill(); }
    // The mouth corner: up for a smile, down for a frown.
    g.strokeStyle = css(mix(skin, INK, 0.55)); g.lineWidth = 0.7; g.beginPath();
    g.moveTo(7.6, 4.6); g.quadraticCurveTo(6.6, 4.6 - mood.mouth * 0.4, 5.6, 4.6 - mood.mouth * 1.1); g.stroke();
    g.fillStyle = css([230, 110, 100], 0.22); g.beginPath(); g.ellipse(3.6, 1.6, 2.6, 1.6, 0, 0, Math.PI * 2); g.fill();
    const H: Record<string, PathFn> = {
      bun: () => { g.moveTo(-9.6, 3); g.bezierCurveTo(-12, -6, -8, -13, -1, -13.4); g.bezierCurveTo(5, -13.6, 8.4, -10, 7.4, -7); g.quadraticCurveTo(3, -9.4, -0.6, -7.4); g.quadraticCurveTo(-3.6, -5, -4.6, 1); g.quadraticCurveTo(-6.6, 2.4, -9.6, 3); g.closePath(); g.moveTo(-5.8, -12.6); g.arc(-9, -12.4, 4.2, 0, Math.PI * 2); },
      crop: () => { g.moveTo(-9.8, 0.6); g.bezierCurveTo(-12, -7, -7.4, -13.6, -0.6, -13.4); g.bezierCurveTo(5.6, -13.4, 8.6, -10.4, 7.6, -7.4); g.lineTo(5.8, -8.4); g.lineTo(5, -6.8); g.lineTo(3.2, -8.2); g.lineTo(1.4, -7); g.quadraticCurveTo(-1.6, -6.2, -3.4, -3.4); g.lineTo(-5.2, -1.4); g.lineTo(-6.2, 1.2); g.lineTo(-7.8, -0.2); g.closePath(); },
      curls: () => { for (const q of [[-8.4, -6.6, 4.6], [-6.4, -11, 4.6], [-1.4, -13, 4.8], [3.6, -11.4, 4.4], [6.6, -8, 3.4], [-9.6, -1.4, 3.6], [-6.4, 1.6, 3]]) { g.moveTo(q[0]! + q[2]!, q[1]!); g.arc(q[0]!, q[1]!, q[2]!, 0, Math.PI * 2); } },
      long: () => { g.moveTo(-9.8, 3); g.bezierCurveTo(-12, -6, -8, -13.4, -1, -13.6); g.bezierCurveTo(5.6, -13.6, 8.8, -9.6, 7.6, -6.2); g.quadraticCurveTo(6, -8.6, 2.4, -8.8); g.quadraticCurveTo(-1.6, -7.6, -3.2, -2.6); g.quadraticCurveTo(-5, 1.6, -9.8, 3); g.closePath(); },
      bob: () => { g.moveTo(-10, 2); g.bezierCurveTo(-12.4, -7, -7.6, -13.8, -0.4, -13.8); g.bezierCurveTo(6, -13.6, 9.2, -9.4, 8.2, -5.2); g.lineTo(6.6, -5.6); g.quadraticCurveTo(5, -8.6, 1.6, -8.4); g.quadraticCurveTo(-2.2, -7, -3, -1); g.quadraticCurveTo(-5.6, 2.6, -10, 2); g.closePath(); },
      cap: () => { g.moveTo(-10, -3); g.bezierCurveTo(-11, -11, -5, -14.6, 0.4, -14.4); g.bezierCurveTo(5.4, -14.2, 8.2, -11, 8, -7.4); g.lineTo(13.6, -6.6); g.quadraticCurveTo(14, -5.2, 12.6, -5); g.lineTo(-10, -4.2); g.closePath(); }
    };
    const hp = H[style] ?? H.crop!;
    if (style === 'cap') {
      this.group([hp], C.top!, false);
      this.group([() => { g.moveTo(-9.8, -4); g.quadraticCurveTo(-11, 2, -8.4, 3.4); g.lineTo(-4.4, -3.6); g.closePath(); }], hair, false);
    } else {
      this.group([hp], hair, false);
      g.save(); g.beginPath(); hp(); g.clip(); g.strokeStyle = css(mix(hair, [255, 240, 220], 0.28)); g.lineWidth = 0.6;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-7 + i * 3, -12.6); g.quadraticCurveTo(-6 + i * 3.2, -8, -8.4 + i * 2.6, -1); g.stroke(); }
      g.restore();
    }
    g.restore();
  }

  private tool(a: { wrist: Pt; f: number }, p: PoseSpec, k: number): void {
    const g = this.g, aa = a.f + 8, ta = aa + ((p.tool ?? 90) - 90), dir = { x: Math.sin(ta * D2R), y: Math.cos(ta * D2R) };
    const grip = along(a.wrist, aa, 6 * k), top = { x: grip.x - dir.x * 14 * k, y: grip.y - dir.y * 14 * k }, hd = { x: grip.x + dir.x * 40 * k, y: grip.y + dir.y * 40 * k };
    g.lineCap = 'round';
    if (this.outlines) { g.strokeStyle = css(INK); g.lineWidth = 4.6 * k; g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(hd.x, hd.y); g.stroke(); }
    g.strokeStyle = '#9A7450'; g.lineWidth = 2.6 * k; g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(hd.x, hd.y); g.stroke();
    const n = { x: dir.y, y: -dir.x };
    this.group([() => { g.moveTo(hd.x - n.x * 2 * k, hd.y - n.y * 2 * k); g.lineTo(hd.x + n.x * 10 * k, hd.y + n.y * 10 * k); g.lineTo(hd.x + n.x * 10 * k + dir.x * 5 * k, hd.y + n.y * 10 * k + dir.y * 5 * k); g.lineTo(hd.x - n.x * 2 * k + dir.x * 3 * k, hd.y - n.y * 2 * k + dir.y * 3 * k); g.closePath(); }], hex('#A6AEB6'), false);
  }
}

/* ---------------------------- motion ---------------------------- */

const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
/** A looping keyframe channel set, sampled with Catmull-Rom so it has no corners. */
function cycle(keys: number[][], ph: number): Leg3 {
  ph = ((ph % 1) + 1) % 1;
  const n = keys.length; let i = 0; while (i < n - 1 && keys[i + 1]![0]! <= ph) i++;
  const a = keys[i]!, b = keys[(i + 1) % n]!, span = ((b[0]! - a[0]!) + 1) % 1 || 1, t = (ph - a[0]!) / span;
  const p0 = keys[(i - 1 + n) % n]!, p3 = keys[(i + 2) % n]!;
  return [cr(p0[1]!, a[1]!, b[1]!, p3[1]!, t), cr(p0[2]!, a[2]!, b[2]!, p3[2]!, t), cr(p0[3]!, a[3]!, b[3]!, p3[3]!, t)];
}
/** [phase, thigh, knee, ankle] for one leg; the other runs half a cycle behind.
 *  Contact, down, passing, up — from the walk and run sheets. */
const WALK = [[0, 26, 3, -14], [0.1, 20, 17, 0], [0.25, 2, 6, 0], [0.38, -14, 4, 12], [0.5, -24, 16, 26], [0.6, -16, 42, 18], [0.75, 6, 58, 8], [0.88, 24, 24, -6]];
const RUN = [[0, 24, 22, 0], [0.1, 8, 40, 4], [0.25, -30, 12, 30], [0.4, -26, 80, 26], [0.6, 20, 112, 8], [0.8, 46, 56, -2]];

export function walkPose(ph: number): PoseSpec {
  const L0 = cycle(WALK, ph), L1 = cycle(WALK, ph + 0.5), arm = (th: number): Arm2 => { const s = -th * 0.8; return [s, 14 + Math.max(0, s) * 0.5]; };
  return { lean: 3, chest: -1, head: -2, twist: -L0[0] * 0.42, legs: [L0, L1], arms: [arm(L0[0]), arm(L1[0])], hands: ['relaxed', 'relaxed'] };
}
export function runPose(ph: number): PoseSpec {
  const L0 = cycle(RUN, ph), L1 = cycle(RUN, ph + 0.5), arm = (th: number): Arm2 => { const s = -th * 1.05; return [s, 92 + s * 0.15]; };
  return { lean: 14, chest: -4, head: -10, twist: -L0[0] * 0.5, legs: [L0, L1], arms: [arm(L0[0]), arm(L1[0])], hands: ['fist', 'fist'],
    lift: Math.max(0, Math.sin((ph * 2 - 0.3) * Math.PI * 2)) * 7 };
}

type Key = Omit<PoseSpec, 'hands'> & { at: number };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function blendPose(A: Key, B: Key, t: number, hands: [HandShape, HandShape]): PoseSpec {
  const la = <T extends number[]>(x: T, y: T) => x.map((v, i) => lerp(v, y[i]!, t)) as T;
  const out: PoseSpec = { lean: lerp(A.lean, B.lean, t), chest: lerp(A.chest, B.chest, t), head: lerp(A.head, B.head, t), twist: lerp(A.twist, B.twist, t),
    arms: [la(A.arms[0], B.arms[0]), la(A.arms[1], B.arms[1])], legs: [la(A.legs[0], B.legs[0]), la(A.legs[1], B.legs[1])], hands };
  if (A.tool !== undefined && B.tool !== undefined) out.tool = lerp(A.tool, B.tool, t);
  return out;
}
const easeIO = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function keyed(keys: Key[], u: number, hands: [HandShape, HandShape], accel = -1): PoseSpec {
  let i = 0; while (i < keys.length - 2 && keys[i + 1]!.at <= u) i++;
  const A = keys[i]!, B = keys[i + 1]!, m = (u - A.at) / (B.at - A.at);
  const p = blendPose(A, B, i === accel ? m * m : easeIO(m), hands);
  if (i === accel) p.strike = true;
  return p;
}

/** Hoeing: ready, a slow wind-up overhead, a strike that accelerates,
 *  the follow-through bent over the ground, and back. */
const HOE: Key[] = [
  { at: 0.00, lean: 12, chest: 2, head: 6, twist: 6, arms: [[44, 34], [36, 40]], tool: 72, legs: [[22, 16, 0], [-22, 8, 12]] },
  { at: 0.38, lean: -10, chest: -16, head: -16, twist: -14, arms: [[196, 18], [186, 24]], tool: 120, legs: [[20, 8, 0], [-24, 4, 14]] },
  { at: 0.47, lean: -12, chest: -18, head: -18, twist: -16, arms: [[200, 16], [190, 22]], tool: 124, legs: [[20, 8, 0], [-24, 4, 14]] },
  { at: 0.53, lean: 36, chest: 14, head: 10, twist: 14, arms: [[64, 10], [56, 14]], tool: 92, legs: [[26, 34, 0], [-20, 16, 10]] },
  { at: 0.72, lean: 40, chest: 16, head: 14, twist: 12, arms: [[52, 14], [46, 18]], tool: 86, legs: [[26, 36, 0], [-20, 16, 10]] },
  { at: 1.00, lean: 12, chest: 2, head: 6, twist: 6, arms: [[44, 34], [36, 40]], tool: 72, legs: [[22, 16, 0], [-22, 8, 12]] }
];
/** Arguing: weight back, then leaning in with an arm out, and back. */
const ARGUE: Key[] = [
  { at: 0, lean: -4, chest: -6, head: -6, twist: -10, arms: [[-12, 90], [18, 20]], legs: [[16, 6, 0], [-8, 2, 0]] },
  { at: 0.45, lean: 10, chest: 6, head: 4, twist: 16, arms: [[78, 12], [-24, 30]], legs: [[22, 14, 0], [-14, 4, 8]] },
  { at: 1, lean: -4, chest: -6, head: -6, twist: -10, arms: [[-12, 90], [18, 20]], legs: [[16, 6, 0], [-8, 2, 0]] }
];

/** The pose for a rig state at time t. */
export function poseFor(s: RigState): PoseSpec {
  const t = s.t;
  switch (s.pose) {
    case 'walk': return walkPose(t / 1.05);
    case 'run': return runPose(t / 0.66);
    case 'work': return keyed(HOE, (t % 2.6) / 2.6, ['grip', 'grip'], 2);
    case 'argue': return keyed(ARGUE, (t % 1.6) / 1.6, ['point', 'fist']);
    case 'air': return { lean: -4, chest: -8, head: -10, twist: 0, arms: [[150, 20], [140, 26]], legs: [[30, 60, 10], [-10, 40, 20]], hands: ['open', 'open'] };
    case 'sit': { const b = Math.sin(t * 1.5); return { lean: 24 + b * 1.5, chest: 6 + b, head: -18 + Math.sin(t * 0.45) * 8, twist: 4, seated: true, arms: [[34, 34], [28, 40]], legs: [[84, 92, 4], [78, 84, 10]], hands: ['relaxed', 'relaxed'] }; }
    case 'comfort': { const b = Math.sin(t * 1.4); return { lean: 10, chest: 6, head: 12, twist: 14, arms: [[60 + b * 3, 24], [8, 14]], legs: [[14, 6, 0], [-8, 2, 0]], hands: ['open', 'relaxed'] }; }
    case 'crossed': { const b = Math.sin(t * 1.6); return { lean: -6, chest: -4 + b * 0.6, head: -6, twist: -4, arms: [[-30, 70], [-24, 66]], legs: [[8, 2, 0], [-12, 0, 0]], hands: ['fist', 'fist'] }; }
    case 'sulk': { const b = Math.sin(t * 1.2); return { lean: 26 + b, chest: 10, head: 24, twist: 0, seated: true, arms: [[38, 34], [32, 40]], legs: [[112, 162, 50], [106, 156, 50]], hands: ['relaxed', 'relaxed'] }; }
    case 'hug': { const b = Math.sin(t * 1.3); return { lean: 12 + b, chest: 6, head: 16, twist: 6, arms: [[60, 40], [54, 48]], legs: [[10, 4, 0], [-8, 2, 0]], hands: ['open', 'open'] }; }
    case 'handover': { const b = Math.sin(t * 1.5); return { lean: 6, chest: 2, head: 6, twist: 16, arms: [[72 + b * 2, 14], [-8, 16]], legs: [[16, 6, 0], [-10, 2, 0]], hands: ['open', 'relaxed'] }; }
    default: {
      // Standing: weight on one hip, breathing, a slow look round.
      const b = Math.sin(t * 1.6);
      return { lean: -2 + b * 0.6, chest: 4 + b * 0.8, head: Math.sin(t * 0.5) * 6, twist: -8, arms: [[-6, 12], [10, 16]], legs: [[12, 4, 0], [-6, 0, 0]], hands: ['relaxed', 'relaxed'] };
    }
  }
}

/** Drop-in for the old rig's entry point: same arguments, new figure.
 *  `scale` 2 was the old rig's size; the new figure is about 190 units
 *  tall, so 0.4 of it keeps villagers the same height on screen. */
const drawers = new WeakMap<CanvasRenderingContext2D, People>();
export function drawVillager(g: CanvasRenderingContext2D, v: Villager, s: RigState, x: number, y: number, scale = 2): void {
  let p = drawers.get(g);
  if (!p) { p = new People(g); drawers.set(g, p); }
  p.draw(v, poseFor(s), x, y, s.face, scale * 0.4, s.t, s.blink > 0 && s.blink < 0.11);
}

/** A head-and-shoulders portrait for the UI (D61): the same villager the
 *  stage draws, cropped, so a face in the relationship monitor is the face
 *  on the island. `mood` lets a portrait frown. */
export function drawBust(g: CanvasRenderingContext2D, v: Villager, size: number, mood?: Mood): void {
  let p = drawers.get(g);
  if (!p) { p = new People(g); drawers.set(g, p); }
  const k = size / 40;
  g.save(); g.beginPath(); g.rect(0, 0, size, size); g.clip();
  p.draw(v, poseFor({ t: 0, face: 1, pose: 'idle', blink: 1 }), size * 0.42, size * 0.22 + 176 * k * (v.core ? buildOf(v).tall : 1), 1, k, 0, false, mood);
  g.restore();
}
