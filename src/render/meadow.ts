/* ------------------------------------------------------------------ *
 * The island, drawn: a side-scrolling strip with the five sectors laid out
 * as places (D53). Painterly cel shading from the mockup — two or three
 * flat bands per shape, shadows tinted toward violet rather than grey,
 * canopies lit as one volume, distance falling into haze, cel foam where
 * the sea shoals — over the ground that terrain.ts already defines.
 *
 * Presentation only. Seeded from a constant, never from the simulation's
 * stream (CLAUDE.md #6); the same time draws the same frame.
 * ------------------------------------------------------------------ */

import { groundY, WORLD_W, SEA_Y, LOCATIONS, type Location } from './terrain.ts';

export type RGB = [number, number, number];
export type Hour = 'dawn' | 'day' | 'dusk' | 'night';

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const css = (c: RGB, a?: number) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: RGB, b: RGB): RGB => [a[0] * b[0] / 255, a[1] * b[1] / 255, a[2] * b[2] / 255];
const lift = (a: RGB, k: number) => mix(a, [255, 255, 255], k);

interface Pal {
  skyTop: RGB; skyMid: RGB; skyLow: RGB; sun: RGB; sunX: number; sunY: number; fog: RGB; gold: RGB;
  shadow: RGB; rim: RGB; key: RGB; grass: RGB; leaf: RGB; rock: RGB; sand: RGB; shallow: RGB; deep: RGB; mtn: RGB; night: number;
}
const P_SRC: Record<Hour, Record<string, string | number>> = {
  dawn: { skyTop: '#5B6FA8', skyMid: '#C79BB0', skyLow: '#F6CDA0', sun: '#FFE2B8', sunX: 0.2, sunY: 0.36, fog: '#E9C3B4', gold: '#F7D9A8', shadow: '#4A4778', rim: '#FFE0C0', key: '#FFE6CC', grass: '#7FAE5E', leaf: '#5B9152', rock: '#8E8A84', sand: '#D9C3A0', shallow: '#6CC9C4', deep: '#2C5E8E', mtn: '#7E86A8', night: 0 },
  day: { skyTop: '#5E9FD8', skyMid: '#A9D2EA', skyLow: '#EEF2E2', sun: '#FFF8DC', sunX: 0.74, sunY: 0.16, fog: '#CFE6E6', gold: '#F4E6B8', shadow: '#3B4870', rim: '#FFFBEA', key: '#FFF8E6', grass: '#8CBF55', leaf: '#5E9C49', rock: '#8E8A84', sand: '#E6D7B4', shallow: '#5FD4C8', deep: '#1F5F8C', mtn: '#7E9AB4', night: 0 },
  dusk: { skyTop: '#2C3570', skyMid: '#8B5A86', skyLow: '#F2A066', sun: '#FFC27A', sunX: 0.16, sunY: 0.33, fog: '#D7907A', gold: '#F5B87A', shadow: '#3A2F62', rim: '#FFC890', key: '#FFC18C', grass: '#6F9150', leaf: '#4D7646', rock: '#7D7072', sand: '#B8977A', shallow: '#3F8C99', deep: '#1B3460', mtn: '#5E5C88', night: 0.15 },
  night: { skyTop: '#0A1326', skyMid: '#16264A', skyLow: '#2C3F66', sun: '#DCE6F5', sunX: 0.8, sunY: 0.14, fog: '#2A3A5C', gold: '#6A6F94', shadow: '#1A1A3A', rim: '#9FC0E8', key: '#8FA8D8', grass: '#2F4A3A', leaf: '#24402F', rock: '#4A4C58', sand: '#5A5446', shallow: '#22506A', deep: '#0E2440', mtn: '#2A3450', night: 1 }
};
function palette(h: Hour): Pal {
  const src = P_SRC[h], out: Record<string, RGB | number> = {};
  for (const k of Object.keys(src)) { const v = src[k]!; out[k] = typeof v === 'string' ? hex(v) : v; }
  return out as unknown as Pal;
}

/** Seeded, so props land in the same places for every player. */
function seeded(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

export const VIEW_W = 640, VIEW_H = 400;
/** World y shown at the top of the stage. Ground sits ~70% of the way down. */
export const VIEW_TOP = 128;

interface Tree { x: number; s: number; puffs: number[][]; fruit: boolean; ph: number }
interface Blade { x: number; dy: number; h: number; w: number; ph: number; tone: number; grass: boolean }

export class Meadow {
  private g: CanvasRenderingContext2D;
  private P: Pal = palette('day');
  private hour: Hour = 'day';
  private trees: Tree[] = [];
  private blades: Blade[] = [];
  private peaks: Array<Array<{ x: number; h: number }>> = [];
  private clouds: Array<{ x: number; y: number; s: number; sp: number }> = [];
  private water = document.createElement('canvas');
  private wimg: ImageData;
  private paper = document.createElement('canvas');

  constructor(g: CanvasRenderingContext2D) {
    this.g = g;
    const r = seeded(20261013);
    const rr = (a: number, b: number) => a + r() * (b - a);
    for (const loc of LOCATIONS) {
      if (loc.terrain !== 'grass') continue;
      const n = loc.id === 'fields' ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const puffs: number[][] = [];
        for (let j = 0; j < 6; j++) puffs.push([rr(-38, 38), rr(-34, 12), rr(24, 40)]);
        puffs.push([0, -40, 34]);
        this.trees.push({ x: rr(loc.a + 60, loc.b - 60), s: rr(0.45, 0.8), puffs, fruit: loc.id === 'fields' && r() < 0.6, ph: rr(0, 6) });
      }
    }
    this.trees.sort((a, b) => a.s - b.s);
    for (let i = 0; i < 2600; i++) {
      const x = rr(0, WORLD_W), loc = LOCATIONS.find(l => x >= l.a && x < l.b);
      this.blades.push({ x, dy: rr(-4, 60), h: rr(10, 22), w: rr(2.4, 4.4), ph: rr(0, 6.28), tone: r(), grass: loc?.terrain === 'grass' });
    }
    this.blades.sort((a, b) => a.dy - b.dy);
    for (let l = 0; l < 3; l++) {
      const row: Array<{ x: number; h: number }> = []; let x = -300;
      while (x < WORLD_W * (0.1 + l * 0.08) + 1200) { row.push({ x, h: rr(70, 150) * (1 - l * 0.25) }); x += rr(140, 240); }
      this.peaks.push(row);
    }
    for (let i = 0; i < 6; i++) this.clouds.push({ x: rr(0, 1600), y: rr(18, 110), s: rr(0.45, 0.9), sp: rr(3, 7) });
    this.water.width = 200; this.water.height = 28;
    this.wimg = this.water.getContext('2d')!.createImageData(200, 28);
    this.paper.width = this.paper.height = 256;
    const pg = this.paper.getContext('2d')!; pg.lineCap = 'round';
    for (let i = 0; i < 500; i++) {
      const x = rr(0, 256), y = rr(0, 256), a = rr(-0.5, 0.5) + (r() < 0.5 ? 0 : Math.PI / 2), l = rr(5, 18);
      pg.strokeStyle = r() < 0.5 ? `rgba(255,255,255,${rr(0.05, 0.16)})` : `rgba(0,0,30,${rr(0.04, 0.1)})`;
      pg.lineWidth = rr(1, 3.5); pg.beginPath(); pg.moveTo(x, y); pg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); pg.stroke();
    }
  }

  setHour(h: Hour): void { if (h !== this.hour) { this.hour = h; this.P = palette(h); } }
  get shadow(): RGB { return this.P.shadow; }
  get key(): RGB { return this.P.key; }

  /** Bands for one material: lit, mid, and a shadow tinted toward violet. */
  private bands(base: RGB) {
    const P = this.P;
    return { light: mix(lift(base, 0.12), P.key, 0.28), mid: base, dark: mix(mul(base, lift(P.shadow, 0.35)), P.shadow, 0.18) };
  }

  /** A cluster lit as ONE sphere — a dome's normals on every leaf. */
  private volume(cx: number, cy: number, puffs: number[][], s: number, base: RGB, outline: boolean, R: number): void {
    const g = this.g, B = this.bands(base), sx = this.P.sunX > 0.5 ? 1 : -1;
    const path = (grow: number) => { g.beginPath(); for (const p of puffs) { g.moveTo(cx + p[0]! * s + p[2]! * s + grow, cy + p[1]! * s); g.arc(cx + p[0]! * s, cy + p[1]! * s, p[2]! * s + grow, 0, Math.PI * 2); } };
    if (outline) { g.fillStyle = 'rgb(34,30,52)'; path(1.6); g.fill(); }
    g.save(); path(0); g.clip();
    g.fillStyle = css(B.dark); g.fillRect(cx - R * 3, cy - R * 3, R * 6, R * 6);
    g.fillStyle = css(B.mid); g.beginPath(); g.arc(cx + sx * R * 0.28, cy - R * 0.36, R * 1.08, 0, Math.PI * 2); g.fill();
    g.fillStyle = css(B.light); g.beginPath(); g.arc(cx + sx * R * 0.5, cy - R * 0.62, R * 0.62, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  /** Everything behind the villagers. `camX` is the world x at the left edge. */
  drawBack(camX: number, t: number): void {
    const g = this.g, P = this.P, W = VIEW_W, H = VIEW_H;
    const sy = (wy: number) => wy - VIEW_TOP;
    // Sky, sun, stars.
    const sky = g.createLinearGradient(0, 0, 0, sy(SEA_Y) + 20);
    sky.addColorStop(0, css(P.skyTop)); sky.addColorStop(0.62, css(P.skyMid)); sky.addColorStop(1, css(P.skyLow));
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    if (P.night > 0.5) { const r = seeded(7); for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + 0.4 * Math.abs(Math.sin(t + i))})`; g.fillRect(r() * W, r() * sy(SEA_Y) * 0.8, 1.4, 1.4); } }
    const sunX = P.sunX * W, sunY = P.sunY * H;
    const glow = g.createRadialGradient(sunX, sunY, 4, sunX, sunY, 260);
    glow.addColorStop(0, css(P.sun, 0.9)); glow.addColorStop(0.14, css(P.sun, 0.45)); glow.addColorStop(1, css(P.sun, 0));
    g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = glow; g.fillRect(0, 0, W, H); g.restore();
    g.fillStyle = css(lift(P.sun, 0.4)); g.beginPath(); g.arc(sunX, sunY, P.night > 0.5 ? 12 : 20, 0, Math.PI * 2); g.fill();
    // Clouds: cel volumes, slow.
    for (const c of this.clouds) {
      const span = W + 400, x = ((c.x - camX * 0.04 - t * c.sp) % span + span) % span - 200;
      const cb = mix(lift(P.skyLow, 0.45), P.key, 0.35);
      g.save(); g.globalAlpha = 0.9;
      this.volume(x, c.y, [[0, 0, 46], [-50, 12, 32], [48, 10, 36], [-18, -24, 34], [22, -18, 30]], c.s, cb, false, 56 * c.s);
      g.restore();
    }
    // Mountains: three layers fading into haze, shadow faces away from the sun.
    this.peaks.forEach((row, li) => {
      const fogT = 0.7 - li * 0.2, base = sy(SEA_Y) + 4 + li * 6, par = 0.05 + li * 0.05;
      const col = mix(P.mtn, P.fog, fogT), darkC = mix(mix(P.mtn, P.shadow, 0.35), P.fog, fogT * 0.9), d = P.sunX > 0.5 ? 1 : -1;
      g.fillStyle = css(col); g.beginPath(); g.moveTo(-20, base + 40);
      for (const p of row) { const x = p.x - camX * par; g.lineTo(x, base - p.h); g.lineTo(x + 80, base - p.h * 0.45); }
      g.lineTo(W + 20, base + 40); g.closePath(); g.fill();
      g.fillStyle = css(darkC);
      for (const p of row) {
        const x = p.x - camX * par; if (x < -150 || x > W + 150) continue;
        g.beginPath(); g.moveTo(x, base - p.h); g.lineTo(x - d * 16, base + 40); g.lineTo(x - d * 100, base + 40); g.lineTo(x - d * 66, base - p.h * 0.48); g.closePath(); g.fill();
      }
    });
    const hz = g.createLinearGradient(0, sy(SEA_Y) - 110, 0, sy(SEA_Y) + 30);
    hz.addColorStop(0, css(P.fog, 0)); hz.addColorStop(0.7, css(P.fog, 0.5)); hz.addColorStop(1, css(P.gold, 0.55));
    g.fillStyle = hz; g.fillRect(0, sy(SEA_Y) - 110, W, 140);
    this.sea(camX, t);
    // Far hills, fogged.
    g.fillStyle = css(mix(P.grass, P.fog, 0.45)); g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, sy(SEA_Y) + 50 - Math.sin((x + camX * 0.3) * 0.006) * 14);
    g.lineTo(W, H); g.closePath(); g.fill();
    // Trees behind the ground line.
    for (const tr of this.trees) {
      const x = tr.x - camX; if (x < -120 || x > W + 120) continue;
      const gy = sy(groundY(tr.x)) - 4, s = tr.s, sway = Math.sin(t * 0.8 + tr.ph) * 1.6 * s;
      g.fillStyle = 'rgb(34,30,52)'; g.fillRect(x - 6 * s, gy - 62 * s, 12 * s, 62 * s);
      g.fillStyle = css(this.bands(hex('#7A5A44')).mid); g.fillRect(x - 4.4 * s, gy - 60 * s, 8.8 * s, 60 * s);
      this.volume(x + sway, gy - 80 * s, tr.puffs, s, P.leaf, true, 52 * s);
      if (tr.fruit) for (const f of [[-22, -88], [18, -102], [30, -72], [-6, -64], [-32, -104]]) {
        const fx = x + sway + f[0]! * s, fy = gy + f[1]! * s;
        g.fillStyle = 'rgb(34,30,52)'; g.beginPath(); g.arc(fx, fy, 6.2 * s, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#F28A1E'; g.beginPath(); g.arc(fx, fy, 4.8 * s, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(fx + 1.4 * s, fy - 1.8 * s, 1.2 * s, 0, Math.PI * 2); g.fill();
      }
    }
    this.ground(camX, t);
  }

  /** Deep blue out, turquoise in the shallows, cel foam where it shoals. */
  private seaAt = -1;
  private sea(camX: number, t: number): void {
    const g = this.g, P = this.P, top = SEA_Y - VIEW_TOP, h = 44;
    // The water is the one per-pixel thing on the island, so it animates on
    // twos like everything else: recomputed 12 times a second, not 60.
    const tick = Math.floor(t * 12) + Math.round(camX / 8) * 1000;
    if (tick === this.seaAt) { g.drawImage(this.water, 0, top, VIEW_W, h); g.fillStyle = css(mix(P.fog, P.sun, 0.5), 0.8); g.fillRect(0, top, VIEW_W, 1.5); return; }
    this.seaAt = tick;
    const d = this.wimg.data;
    const foam = mix([250, 253, 252], P.key, 0.25), tt = t * 0.22;
    const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
    for (let y = 0; y < 28; y++) {
      const depth = y / 27, persp = 0.35 + depth * 1.1;
      for (let x = 0; x < 200; x++) {
        const u = ((x - 100) / persp + camX * 0.12) * 0.05 + tt, v = y * 0.55 / persp - tt * 0.5;
        const iu = Math.floor(u), iv = Math.floor(v); let f1 = 9, f2 = 9;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const cx = iu + a + hash(iu + a, iv + b), cy = iv + b + hash(iv + b, iu + a + 7), dd = (cx - u) ** 2 + (cy - v) ** 2;
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
        const edge = Math.sqrt(f2) - Math.sqrt(f1);
        let c = depth < 0.35 ? mix(P.deep, P.shallow, 0.12) : depth < 0.72 ? mix(P.deep, P.shallow, 0.5) : mix(P.deep, P.shallow, 0.95);
        if (depth < 0.4 && edge < 0.035 && Math.abs(x / 200 - P.sunX) < 0.18) c = mix(c, P.sun, 0.8);
        else if (depth > 0.6 && edge < 0.03 + (depth - 0.6) * 0.12) c = mix(c, foam, depth > 0.86 ? 1 : 0.7);
        const k = (y * 200 + x) * 4; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    this.water.getContext('2d')!.putImageData(this.wimg, 0, 0);
    g.drawImage(this.water, 0, top, VIEW_W, h);
    g.fillStyle = css(mix(P.fog, P.sun, 0.5), 0.8); g.fillRect(0, top, VIEW_W, 1.5);
  }

  /** The ground itself: each location's terrain, a lit edge, the landmarks. */
  private ground(camX: number, t: number): void {
    const g = this.g, P = this.P, H = VIEW_H;
    const terrainCol = (l: Location) => l.terrain === 'sand' ? P.sand : l.terrain === 'rock' ? P.rock : P.grass;
    for (const loc of LOCATIONS) {
      const a = Math.max(loc.a, camX - 10), b = Math.min(loc.b, camX + VIEW_W + 10);
      if (a >= b) continue;
      const col = terrainCol(loc), B = this.bands(col);
      g.fillStyle = css(B.mid); g.beginPath(); g.moveTo(a - camX, H);
      for (let x = a; x <= b; x += 6) g.lineTo(x - camX, groundY(x) - VIEW_TOP);
      g.lineTo(b - camX, H); g.closePath(); g.fill();
      // Lit top edge, and the ground darkening toward the viewer: one dome.
      g.strokeStyle = css(B.light); g.lineWidth = 4; g.beginPath();
      for (let x = a; x <= b; x += 6) g.lineTo(x - camX, groundY(x) - VIEW_TOP + 2);
      g.stroke();
      const gy = groundY((a + b) / 2) - VIEW_TOP;
      const shade = g.createLinearGradient(0, gy, 0, H);
      shade.addColorStop(0, css(B.dark, 0)); shade.addColorStop(1, css(B.dark, 0.6));
      g.fillStyle = shade; g.fillRect(a - camX, gy, b - a, H - gy);
      this.landmark(loc, camX, t);
    }
    // Grass behind the villagers.
    this.grass(camX, t, false);
  }

  /** One thing per place that says which place it is. */
  private landmark(loc: Location, camX: number, t: number): void {
    const g = this.g, mid = (loc.a + loc.b) / 2, x = mid - camX, y = groundY(mid) - VIEW_TOP;
    if (x < -260 || x > VIEW_W + 260) return;
    const ink = 'rgb(34,30,52)', wood = this.bands(hex('#8E6A4C')), stone = this.bands(this.P.rock);
    const box = (bx: number, by: number, w: number, h: number, c: RGB) => { g.fillStyle = ink; g.fillRect(bx - 1.5, by - 1.5, w + 3, h + 3); g.fillStyle = css(c); g.fillRect(bx, by, w, h); };
    if (loc.id === 'camp') {
      // Two lean-tos and the firepit.
      for (const [ox, w] of [[-150, 90], [110, 80]] as const) {
        g.fillStyle = ink; g.beginPath(); g.moveTo(x + ox - 4, y + 2); g.lineTo(x + ox + w / 2, y - 66); g.lineTo(x + ox + w + 4, y + 2); g.closePath(); g.fill();
        g.fillStyle = css(wood.mid); g.beginPath(); g.moveTo(x + ox, y); g.lineTo(x + ox + w / 2, y - 60); g.lineTo(x + ox + w, y); g.closePath(); g.fill();
        g.fillStyle = css(wood.dark); g.beginPath(); g.moveTo(x + ox + w / 2, y - 60); g.lineTo(x + ox + w, y); g.lineTo(x + ox + w * 0.62, y); g.closePath(); g.fill();
      }
      g.fillStyle = css(stone.dark); g.beginPath(); g.ellipse(x, y + 2, 22, 7, 0, 0, Math.PI * 2); g.fill();
      const fl = 0.8 + Math.sin(t * 9) * 0.2;
      g.fillStyle = `rgba(255,${120 + fl * 60},40,.9)`; g.beginPath(); g.moveTo(x - 10, y); g.quadraticCurveTo(x, y - 34 * fl, x + 10, y); g.fill();
      g.fillStyle = 'rgba(255,230,150,.95)'; g.beginPath(); g.moveTo(x - 4, y); g.quadraticCurveTo(x, y - 18 * fl, x + 4, y); g.fill();
      const glow = g.createRadialGradient(x, y - 14, 2, x, y - 14, 130 + this.P.night * 60);
      glow.addColorStop(0, `rgba(255,170,70,${0.15 + this.P.night * 0.3})`); glow.addColorStop(1, 'rgba(255,170,70,0)');
      g.fillStyle = glow; g.fillRect(x - 200, y - 200, 400, 300);
      // Log seats round the fire.
      for (const lx of [-64, 56]) box(x + lx - 18, y - 9, 36, 9, wood.mid);
    } else if (loc.id === 'fields') {
      for (let i = 0; i < 9; i++) {
        const rx = x - 180 + i * 42, sw = Math.sin(t * 1.6 + i) * 2;
        g.strokeStyle = css(this.bands(this.P.leaf).light); g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(rx, y + 6); g.quadraticCurveTo(rx + sw, y - 8, rx + sw * 1.6, y - 20); g.stroke();
      }
    } else if (loc.id === 'dock') {
      // Planks out over the water on posts.
      for (let i = 0; i < 4; i++) box(x - 20 + i * 4, y - 6 + i * 2, 6, 34, wood.dark);
      box(x - 40, y - 12, 220, 8, wood.mid);
      box(x + 150, y - 34, 22, 22, wood.light); box(x + 120, y - 26, 18, 14, wood.mid);
    } else if (loc.id === 'beach') {
      g.save(); g.translate(x - 60, y - 6); g.rotate(-0.12); box(-40, -6, 80, 10, wood.mid); g.restore();
      g.fillStyle = ink; g.beginPath(); g.moveTo(x + 60, y); g.quadraticCurveTo(x + 110, y + 14, x + 160, y); g.quadraticCurveTo(x + 110, y - 10, x + 60, y); g.fill();
      g.fillStyle = css(wood.light); g.beginPath(); g.moveTo(x + 64, y - 1); g.quadraticCurveTo(x + 110, y + 10, x + 156, y - 1); g.quadraticCurveTo(x + 110, y - 6, x + 64, y - 1); g.fill();
    } else if (loc.id === 'ridge') {
      for (const [ox, w, h] of [[-60, 40, 26], [-20, 30, 40], [12, 24, 18]] as const) {
        g.fillStyle = ink; g.beginPath(); g.moveTo(x + ox - 2, y + 2); g.lineTo(x + ox + w * 0.3, y - h - 2); g.lineTo(x + ox + w + 2, y + 2); g.closePath(); g.fill();
        g.fillStyle = css(stone.mid); g.beginPath(); g.moveTo(x + ox, y); g.lineTo(x + ox + w * 0.3, y - h); g.lineTo(x + ox + w, y); g.closePath(); g.fill();
        g.fillStyle = css(stone.dark); g.beginPath(); g.moveTo(x + ox + w * 0.3, y - h); g.lineTo(x + ox + w, y); g.lineTo(x + ox + w * 0.55, y); g.closePath(); g.fill();
      }
    }
  }

  /** Blades lit as one dome per clump; lighter where the wind bends them. */
  private grass(camX: number, t: number, front: boolean): void {
    const g = this.g, B = this.bands(this.P.grass);
    for (const b of this.blades) {
      if (front !== b.dy > 44) continue;
      const x = b.x - camX; if (x < -10 || x > VIEW_W + 10) continue;
      if (!b.grass) continue;
      const y = groundY(b.x) - VIEW_TOP + b.dy, wave = Math.sin(t * 1.6 + b.x * 0.012 + b.ph * 0.3), bend = wave * 4 * (b.h / 20);
      const tone = b.tone * 0.6 + 0.2 + Math.max(0, wave) * 0.15;
      g.fillStyle = css(tone > 0.62 ? B.light : tone > 0.3 ? B.mid : mix(B.mid, B.dark, 0.6));
      g.beginPath(); g.moveTo(x - b.w, y); g.quadraticCurveTo(x + bend * 0.4, y - b.h * 0.6, x + bend, y - b.h); g.lineTo(x + b.w, y); g.closePath(); g.fill();
    }
  }

  /** Everything in front of the villagers: near grass, the grade, the paper. */
  drawFront(camX: number, t: number): void {
    const g = this.g, P = this.P;
    this.grass(camX, t, true);
    g.save();
    g.globalCompositeOperation = 'soft-light'; g.fillStyle = css(P.key, 0.35); g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = css(lift(P.shadow, 0.72), 0.22 + P.night * 0.3); g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.45;
    for (let x = 0; x < VIEW_W; x += 256) for (let y = 0; y < VIEW_H; y += 256) g.drawImage(this.paper, x, y);
    g.restore();
    const vg = g.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_H * 1.05);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, css(P.shadow, 0.34));
    g.fillStyle = vg; g.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
