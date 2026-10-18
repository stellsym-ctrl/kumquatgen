/* ------------------------------------------------------------------ *
 * The sculptor: one Figure in, one continuous skinned body out.
 *
 * The body is a signed distance field — ellipsoids and tapered capsules for
 * the anatomy (deltoids, ribcage, waist, glutes, calves, jaw, nose), each
 * hung off a bone and blended into its neighbours with a smooth minimum, so
 * there are no seams and no ball joints. Clothes are the same field pushed
 * out a few millimetres where the garment is, which gives real hems. The
 * field is meshed with surface nets, relaxed, coloured, and weighted to the
 * skeleton so every pose drives it.
 *
 * Pure, DOM-free and three.js-free: it runs in a worker (sculpt.worker.ts), in Node for
 * the tests, or on the main thread as a last resort. Same Figure, same
 * bytes — no randomness anywhere (CLAUDE.md, the 3D renderer).
 * ------------------------------------------------------------------ */

import type { Figure } from './figure.ts';
import { bindSpec, bindWorld, invRigid, apply, PARENT } from './bind.ts';

export interface Part { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: Uint32Array }
export interface Sculpted {
  body: Part & { skinI: Uint16Array; skinW: Float32Array; uv: Float32Array; face: Uint32Array };
  /** Rigid on the head bone, in the head's space. */
  hair: Part;
}

/* ------------------------------ the field ------------------------------ */

type Region = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // skin, shirt, bottoms, shoe, hair, lip, accent, gold
const THICK = [0, 0.005, 0.0045, 0.004, 0, 0, 0.006, 0];
type RegionFn = (x: number, y: number, z: number, wy: number) => Region;
interface Prim {
  bone: number; inv: Float32Array; // world → bone-local at bind
  kind: 0 | 1 | 2; // 0 ellipsoid, 1 round cone, 2 capped cone (vertical)
  c: number[]; // ellipsoid: cx,cy,cz,rx,ry,rz · cone: ax,ay,az,bx,by,bz,r1,r2 · capped: cx,cy,cz,h,r1,r2
  k: number; region: RegionFn;
  box: number[]; // world AABB
}

function sdEll(x: number, y: number, z: number, c: number[]): number {
  const px = x - c[0]!, py = y - c[1]!, pz = z - c[2]!;
  const ax = px / c[3]!, ay = py / c[4]!, az = pz / c[5]!;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / c[3]!, by = ay / c[4]!, bz = az / c[5]!;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -Math.min(c[3]!, c[4]!, c[5]!) : k0 * (k0 - 1) / k1;
}
function sdCone(x: number, y: number, z: number, c: number[]): number {
  const ax = c[0]!, ay = c[1]!, az = c[2]!, r1 = c[6]!, r2 = c[7]!;
  const bax = c[3]! - ax, bay = c[4]! - ay, baz = c[5]! - az;
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = x - ax, pay = y - ay, paz = z - az, yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
  const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
}
function sdCapCone(x: number, y: number, z: number, c: number[]): number {
  const qx = Math.hypot(x - c[0]!, z - c[2]!), qy = y - c[1]!, hh = c[3]!, r1 = c[4]!, r2 = c[5]!;
  const k2x = r2 - r1, k2y = 2 * hh, cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - hh;
  const t = Math.max(0, Math.min(1, ((r2 - qx) * k2x + (hh - qy) * k2y) / (k2x * k2x + k2y * k2y)));
  const cbx = qx - r2 + k2x * t, cby = qy - hh + k2y * t, s = cbx < 0 && cay < 0 ? -1 : 1;
  return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
}
const smin = (a: number, b: number, k: number): number => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const L3 = [0, 0, 0];
function local(p: Prim, x: number, y: number, z: number): void {
  const m = p.inv; L3[0] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!; L3[1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!; L3[2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
}
function primDist(p: Prim, x: number, y: number, z: number, cloth: boolean): number {
  local(p, x, y, z);
  const d = p.kind === 0 ? sdEll(L3[0]!, L3[1]!, L3[2]!, p.c) : p.kind === 1 ? sdCone(L3[0]!, L3[1]!, L3[2]!, p.c) : sdCapCone(L3[0]!, L3[1]!, L3[2]!, p.c);
  return cloth ? d - THICK[p.region(L3[0]!, L3[1]!, L3[2]!, y)]! : d;
}

/** Surface nets over a field sampled on a grid. Returns indexed positions. */
function surfaceNets(f: Float32Array, nx: number, ny: number, nz: number, o: number[], h: number): { pos: number[]; idx: number[] } {
  const pos: number[] = [], idx: number[] = [], cell = new Int32Array(nx * ny * nz).fill(-1);
  const I = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
  const cx = [0, 1, 0, 1, 0, 1, 0, 1], cy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1], v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { v[c] = f[I(i + cx[c]!, j + cy[c]!, k + cz[c]!)]!; if (v[c]! < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      const va = v[a]!, vb = v[b]!; if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb); sx += cx[a]! + (cx[b]! - cx[a]!) * t; sy += cy[a]! + (cy[b]! - cy[a]!) * t; sz += cz[a]! + (cz[b]! - cz[a]!) * t; n++;
    }
    cell[I(i, j, k)] = pos.length / 3;
    pos.push(o[0]! + (i + sx / n) * h, o[1]! + (j + sy / n) * h, o[2]! + (k + sz / n) * h);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (!flip) idx.push(a, d, c, a, c, b); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[I(i, j, k)]! < 0;
    if (s !== (f[I(i + 1, j, k)]! < 0)) quad(cell[I(i, j - 1, k - 1)]!, cell[I(i, j, k - 1)]!, cell[I(i, j, k)]!, cell[I(i, j - 1, k)]!, s);
    if (s !== (f[I(i, j + 1, k)]! < 0)) quad(cell[I(i - 1, j, k - 1)]!, cell[I(i - 1, j, k)]!, cell[I(i, j, k)]!, cell[I(i, j, k - 1)]!, s);
    if (s !== (f[I(i, j, k + 1)]! < 0)) quad(cell[I(i - 1, j - 1, k)]!, cell[I(i, j - 1, k)]!, cell[I(i, j, k)]!, cell[I(i - 1, j, k)]!, s);
  }
  return { pos, idx };
}

/** Taubin smoothing: takes the voxel stairs out without shrinking the body. */
function relax(pos: number[], idx: number[], iters: number): void {
  const n = pos.length / 3, nb: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e]!, b = idx[t + (e + 1) % 3]!; nb[a]!.push(b); nb[b]!.push(a); }
  const tmp = new Float64Array(pos.length);
  for (let it = 0; it < iters * 2; it++) {
    const lam = it % 2 ? -0.53 : 0.5;
    for (let v = 0; v < n; v++) {
      const N = nb[v]!;
      for (let a = 0; a < 3; a++) {
        if (!N.length) { tmp[v * 3 + a] = pos[v * 3 + a]!; continue; }
        let m = 0; for (const u of N) m += pos[u * 3 + a]!; m /= N.length;
        tmp[v * 3 + a] = pos[v * 3 + a]! + lam * (m - pos[v * 3 + a]!);
      }
    }
    for (let i = 0; i < pos.length; i++) pos[i] = tmp[i]!;
  }
}

/** Sample a set of primitives on a grid, each only inside its own box. */
function field(prims: Prim[], h: number, cloth: boolean, extra?: (x: number, y: number, z: number, d: number) => number): { pos: number[]; idx: number[] } {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, p.box[a]!); hi[a] = Math.max(hi[a]!, p.box[a + 3]!); }
  const o = lo.map(v => v - 2 * h), nx = Math.ceil((hi[0]! - lo[0]!) / h) + 5, ny = Math.ceil((hi[1]! - lo[1]!) / h) + 5, nz = Math.ceil((hi[2]! - lo[2]!) / h) + 5;
  const f = new Float32Array(nx * ny * nz).fill(1);
  for (const p of prims) {
    const i0 = Math.max(0, Math.floor((p.box[0]! - o[0]!) / h)), i1 = Math.min(nx - 1, Math.ceil((p.box[3]! - o[0]!) / h));
    const j0 = Math.max(0, Math.floor((p.box[1]! - o[1]!) / h)), j1 = Math.min(ny - 1, Math.ceil((p.box[4]! - o[1]!) / h));
    const k0 = Math.max(0, Math.floor((p.box[2]! - o[2]!) / h)), k1 = Math.min(nz - 1, Math.ceil((p.box[5]! - o[2]!) / h));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ix = i + nx * (j + ny * k);
      f[ix] = smin(f[ix]!, primDist(p, o[0]! + i * h, o[1]! + j * h, o[2]! + k * h, cloth), p.k);
    }
  }
  if (extra) for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const ix = i + nx * (j + ny * k); f[ix] = extra(o[0]! + i * h, o[1]! + j * h, o[2]! + k * h, f[ix]!); }
  return surfaceNets(f, nx, ny, nz, o, h);
}

/** Smooth vertex normals, area-weighted, as three.js computes them:
 *  (c - b) x (a - b) per triangle, summed at its corners. */
function normals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const n = new Float32Array(pos.length), P = (i: number): number => pos[i]!;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3;
    const cx = P(c) - P(b), cy = P(c + 1) - P(b + 1), cz = P(c + 2) - P(b + 2);
    const ax = P(a) - P(b), ay = P(a + 1) - P(b + 1), az = P(a + 2) - P(b + 2);
    const nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax;
    for (const k of [a, b, c]) { n[k] = n[k]! + nx; n[k + 1] = n[k + 1]! + ny; n[k + 2] = n[k + 2]! + nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1; n[i] = n[i]! / l; n[i + 1] = n[i + 1]! / l; n[i + 2] = n[i + 2]! / l; }
  return n;
}
/** Hex to linear RGB, the conversion three.js's Color makes. */
const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string): [number, number, number] => { const v = parseInt(hex.slice(1), 16); return [lin((v >> 16 & 255) / 255), lin((v >> 8 & 255) / 255), lin((v & 255) / 255)]; };
const darker = (c: [number, number, number], t: number): [number, number, number] => [c[0] * (1 - t), c[1] * (1 - t), c[2] * (1 - t)];

/* ------------------------------ the body ------------------------------ */

/** How finely to sample: 'stage' for the island camera, 'close' for
 *  cutscenes and model sheets. About 2.5x the triangles between them. */
export type Detail = 'stage' | 'close';
const VOXEL: Record<Detail, { adult: number; kid: number; hair: number }> = {
  stage: { adult: 0.013, kid: 0.0095, hair: 0.009 },
  close: { adult: 0.0085, kid: 0.0065, hair: 0.0048 }
};

export function sculpt(fig: Figure, detail: Detail = 'stage'): Sculpted {
  const vox = VOXEL[detail];
  const spec = bindSpec(fig), { T, B, HS, legLen, chestY, U, F, TH, SH, shY } = spec, world = bindWorld(spec);
  const sf = fig.soft, kid = fig.kid, parentOf = PARENT;
  const hips = 0, spine = 1, chest = 2, neck = 3, head = 4;
  const armL = { a: 5, b: 6, c: 7 }, armR = { a: 8, b: 9, c: 10 }, legL = { a: 11, b: 12, c: 13 }, legR = { a: 14, b: 15, c: 16 };
  const hemY = world[hips]![13]! + 0.05 * T, shoulderY = legLen + 0.08 * T + chestY + shY;
  const prims: Prim[] = [];
  const add = (bone: number, kind: 0 | 1 | 2, c: number[], region: RegionFn | Region, k = 0.03): void => {
    const W = world[bone]!, inv = new Float32Array(invRigid(W));
    const pad = k + 0.012, r = kind === 1 ? Math.max(c[6]!, c[7]!) : 0;
    let lo: number[], hi: number[];
    if (kind === 0) { lo = [c[0]! - c[3]!, c[1]! - c[4]!, c[2]! - c[5]!]; hi = [c[0]! + c[3]!, c[1]! + c[4]!, c[2]! + c[5]!]; }
    else if (kind === 1) { lo = [Math.min(c[0]!, c[3]!) - r, Math.min(c[1]!, c[4]!) - r, Math.min(c[2]!, c[5]!) - r]; hi = [Math.max(c[0]!, c[3]!) + r, Math.max(c[1]!, c[4]!) + r, Math.max(c[2]!, c[5]!) + r]; }
    else { const R = Math.max(c[4]!, c[5]!); lo = [c[0]! - R, c[1]! - c[3]!, c[2]! - R]; hi = [c[0]! + R, c[1]! + c[3]!, c[2]! + R]; }
    // World box from the local box's corners, padded for the blend and the cloth.
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let q = 0; q < 8; q++) {
      const [x, y, z] = apply(W, q & 1 ? hi[0]! : lo[0]!, q & 2 ? hi[1]! : lo[1]!, q & 4 ? hi[2]! : lo[2]!);
      box[0] = Math.min(box[0]!, x - pad); box[1] = Math.min(box[1]!, y - pad); box[2] = Math.min(box[2]!, z - pad);
      box[3] = Math.max(box[3]!, x + pad); box[4] = Math.max(box[4]!, y + pad); box[5] = Math.max(box[5]!, z + pad);
    }
    prims.push({ bone, inv, kind, c, k, region: typeof region === 'function' ? region : () => region, box });
  };
  const E = (bone: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, region: RegionFn | Region, k?: number): void => add(bone, 0, [cx, cy, cz, rx, ry, rz], region, k);
  const C = (bone: number, a: number[], b: number[], r1: number, r2: number, region: RegionFn | Region, k?: number): void => add(bone, 1, [...a, ...b, r1, r2], region, k);

  // Torso. A shirt above the hem, the bottoms below it; a tank leaves the shoulders bare.
  const top: RegionFn = (x, _y, z, wy) => {
    if (wy < hemY) return 2;
    const ax = Math.abs(x), dy = wy - shoulderY;
    if (fig.top === 'tank') { if (ax > 0.115 * B && dy > -0.1 * T) return 0; if (ax > 0.048 * B && ax < 0.08 * B) return 1; return dy > (z > 0 ? -0.085 * T : -0.05 * T) ? 0 : 1; }
    // A scooped neckline at the front, higher at the back.
    if (dy > (z > 0 ? -0.05 * T : -0.008 * T) + (ax / 0.075) ** 2 * 0.04 * T) return 0;
    return 1;
  };
  E(hips, 0, -0.005, -0.005, (0.135 + sf * 0.018) * B, 0.105 * T, 0.098, 2, 0.04);
  for (const s of [-1, 1]) E(hips, s * 0.058 * B, -0.045 * T, -0.045, (0.078 + sf * 0.01) * B, 0.088 * T, 0.072, 2, 0.04);
  E(spine, 0, 0.1 * T, 0.004, (0.122 - sf * 0.014) * B, 0.13 * T, 0.088, top, 0.05);
  E(chest, 0, 0.035 * T, 0, 0.148 * B, 0.15 * T, 0.098, top, 0.05);
  for (const s of [-1, 1]) E(chest, s * 0.058 * B, 0.06 * T, 0.05 + sf * 0.008, 0.07 * B, (0.058 + sf * 0.006) * T, 0.045 + sf * 0.01, top, 0.04);
  C(chest, [-0.115 * B, 0.115 * T, -0.025], [0.115 * B, 0.115 * T, -0.025], 0.042 * B, 0.042 * B, top, 0.05);
  C(chest, [0, 0.11 * T, -0.02], [0, 0.17 * T, -0.012], 0.07 * B, 0.05, top, 0.05);
  // Neck and head. Sculpted — cranium, jaw, cheekbones, brow, nose — and painted for eyes and mouth.
  C(neck, [0, -0.05 * T, -0.005], [0, 0.085 * T, 0.004], 0.047 * B, 0.042, 0, 0.04);
  if (fig.accessory === 'bandana') C(neck, [0, -0.045 * T, -0.004], [0, -0.005, 0.004], 0.062 * B, 0.055, 6, 0.012);
  const h = (v: number): number => v * HS;
  E(head, 0, h(0.018), h(-0.012), h(0.104), h(0.118), h(0.118), 0, 0.03);
  E(head, 0, h(-0.04), h(0.022), h(0.082), h(0.078), h(0.086), 0, 0.04);
  E(head, 0, h(-0.088), h(0.058), h(0.036), h(0.03), h(0.03), 0, 0.03);
  for (const s of [-1, 1]) { E(head, s * h(0.052), h(-0.008), h(0.068), h(0.034), h(0.026), h(0.03), 0, 0.025); E(head, s * h(0.104), h(-0.004), h(-0.006), h(0.014), h(0.03), h(0.022), 0, 0.012); }
  C(head, [-h(0.048), h(0.034), h(0.094)], [h(0.048), h(0.034), h(0.094)], h(0.016), h(0.016), 0, 0.02);
  C(head, [0, h(0.012), h(0.106)], [0, h(-0.022), h(0.122)], h(0.011), h(0.017), 0, 0.016);
  // Arms: deltoid, biceps, forearm, a mitten hand with a thumb.
  const sleeve = fig.top === 'long' ? 9 : fig.top === 'tee' ? 0.42 * U : -1;
  for (const [arm, s] of [[armL, -1], [armR, 1]] as const) {
    const upR: RegionFn = (_x, y) => (-y < sleeve ? 1 : 0), foreR: RegionFn = () => (fig.top === 'long' ? 1 : 0);
    E(arm.a, s * 0.004, -0.04, 0, 0.05 * B, 0.075, 0.056, (x, y, z) => (fig.top === 'tank' ? 0 : upR(x, y, z, 0)), 0.035);
    C(arm.a, [0, -0.02, 0], [0, -U, 0], 0.045 * B, 0.035 * B, upR, 0.03);
    E(arm.a, 0, -0.42 * U, 0.01, 0.043 * B, 0.09 * T, 0.045 * B, upR, 0.03);
    C(arm.b, [0, 0, 0], [0, -F, 0], 0.037 * B, 0.026 * B, foreR, 0.03);
    E(arm.b, 0, -0.3 * F, 0.004, 0.04 * B, 0.07 * T, 0.036 * B, foreR, 0.03);
    if (fig.accessory === 'wristband' && s > 0) C(arm.b, [0, -F + 0.03, 0], [0, -F + 0.005, 0], 0.03 * B, 0.028 * B, 6, 0.008);
    C(arm.c, [0, 0.01, 0], [0, -0.03, 0.004], 0.02, 0.022, 0, 0.012);
    E(arm.c, 0, -0.058, 0.006, 0.025, 0.054, 0.047, 0, 0.016);
    E(arm.c, 0, -0.118, 0.008, 0.021, 0.046, 0.042, 0, 0.016);
    C(arm.c, [0, -0.03, 0.032], [-s * 0.012, -0.07, 0.05], 0.012, 0.01, 0, 0.016);
  }
  // Legs: hip, thigh, knee, calf, foot. Shorts or trousers by length; a skirt over the top.
  const shorts = fig.bottom === 'shorts' ? 0.5 * TH : fig.bottom === 'trousers' ? 9 : -1;
  for (const leg of [legL, legR]) {
    const thR: RegionFn = (_x, y) => (-y < shorts ? 2 : 0), shR: RegionFn = () => (fig.bottom === 'trousers' ? 2 : 0);
    C(leg.a, [0, 0, 0], [0, -TH, 0], 0.082 * B, 0.054 * B, thR, 0.04);
    E(leg.a, 0, -0.32 * TH, 0.014, (0.074 + sf * 0.008) * B, 0.15 * T, 0.074 * B, thR, 0.04);
    E(leg.b, 0, 0.005, 0.03, 0.034, 0.036, 0.022, shR, 0.025);
    C(leg.b, [0, 0, 0], [0, -SH, 0], 0.052 * B, 0.033 * B, shR, 0.03);
    E(leg.b, 0, -0.27 * SH, -0.018, 0.05 * B, 0.11 * T, 0.054 * B, shR, 0.035);
    E(leg.c, 0, -0.028, 0.045, 0.043, 0.033, 0.105 * T + 0.01, 3, 0.03);
  }
  if (fig.bottom === 'skirt') add(hips, 2, [0, -0.12 * T, -0.01, 0.15 * T, 0.235 * B, 0.15 * B], 2, 0.02);

  // Mesh it, colour it, weight it.
  const m = field(prims, kid ? vox.kid : vox.adult, true);
  relax(m.pos, m.idx, 3);
  const pos = Float32Array.from(m.pos), idx = Uint32Array.from(m.idx);
  const nV = pos.length / 3, col = new Float32Array(nV * 3), skinI = new Uint16Array(nV * 4), skinW = new Float32Array(nV * 4);
  const pal = [fig.skin, fig.shirt, fig.dark, '#EDE3D0', fig.hairCol, '#B85A50', fig.accent, '#E8C547'].map(rgb);
  const dist = new Float32Array(prims.length), wt = new Float64Array(PARENT.length);
  for (let v = 0; v < nV; v++) {
    const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!;
    let best = 0, bd = 1e9;
    for (let p = 0; p < prims.length; p++) {
      const P = prims[p]!, b = P.box;
      if (x < b[0]! || y < b[1]! || z < b[2]! || x > b[3]! || y > b[4]! || z > b[5]!) { dist[p] = 1e9; continue; }
      const d = primDist(P, x, y, z, true); dist[p] = d; if (d < bd) { bd = d; best = p; }
    }
    const P = prims[best]!; local(P, x, y, z);
    const c = pal[P.region(L3[0]!, L3[1]!, L3[2]!, y)]!;
    col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
    // Weights only from this bone and its immediate family, so a thigh never follows the other thigh.
    const b0 = P.bone; wt.fill(0);
    for (let p = 0; p < prims.length; p++) {
      if (dist[p]! > 1e8) continue; const b = prims[p]!.bone;
      if (b !== b0 && parentOf[b] !== b0 && parentOf[b0] !== b) continue;
      wt[b] = Math.max(wt[b]!, Math.exp(-(dist[p]! - bd) / 0.018));
    }
    const top4 = [...wt].map((w, b) => [b, w] as const).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
    const sum = top4.reduce((n, e) => n + e[1], 0);
    top4.forEach(([b, k], q) => { skinI[v * 4 + q] = b; skinW[v * 4 + q] = k / sum; });
  }

  // The face: the front of the sculpted head, projected flat for painting.
  const headInv = invRigid(world[head]!), hb = head;
  const uv = new Float32Array(nV * 2), PX = 1270 / HS, onFace = new Uint8Array(nV);
  for (let v = 0; v < nV; v++) {
    const [qx, qy, qz] = apply(headInv, pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!);
    uv[v * 2] = (128 + qx * PX) / 256; uv[v * 2 + 1] = 1 - (136 - (qy - h(0.004)) * PX) / 256;
    onFace[v] = skinI[v * 4] === hb && skinW[v * 4]! >= 0.85 && qz > h(0.04) && Math.abs(qx) < h(0.1) && qy < h(0.075) && qy > h(-0.12) ? 1 : 0;
  }
  const faceIdx: number[] = [];
  for (let t = 0; t < idx.length; t += 3) if (onFace[idx[t]!] && onFace[idx[t + 1]!] && onFace[idx[t + 2]!]) faceIdx.push(idx[t]!, idx[t + 1]!, idx[t + 2]!);

  return {
    body: { pos, nor: normals(pos, idx), col, idx, skinI, skinW, uv, face: Uint32Array.from(faceIdx) },
    hair: hair(fig, HS, vox.hair)
  };
}

/* ------------------------------ the hair ------------------------------ */

/* Hair is its own field in the head's space: a shell over the cranium cut to
 * a hairline, plus whatever the style adds, plus head-worn accessories. */
function hair(fig: Figure, HS: number, voxel: number): Part {
  const st = fig.hair, h = (v: number): number => v * HS, inv = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const prims: Prim[] = [];
  const add = (kind: 0 | 1, c: number[], region: Region, k = 0.02): void => {
    const r = kind === 0 ? Math.max(c[3]!, c[4]!, c[5]!) : Math.max(c[6]!, c[7]!);
    const lo = kind === 0 ? [c[0]! - r, c[1]! - r, c[2]! - r] : [Math.min(c[0]!, c[3]!) - r, Math.min(c[1]!, c[4]!) - r, Math.min(c[2]!, c[5]!) - r];
    const hi = kind === 0 ? [c[0]! + r, c[1]! + r, c[2]! + r] : [Math.max(c[0]!, c[3]!) + r, Math.max(c[1]!, c[4]!) + r, Math.max(c[2]!, c[5]!) + r];
    prims.push({ bone: 0, inv, kind, c, k, region: () => region, box: [...lo.map(v => v - k - 0.01), ...hi.map(v => v + k + 0.01)] });
  };
  // The shell: the cranium grown outward, kept only above the hairline.
  const shell = (thick: number, front: number, side: number, back: number) => (x: number, y: number, z: number): number => {
    const s = sdEll(x, y, z, [0, h(0.018), h(-0.012), h(0.104) + thick, h(0.118) + thick, h(0.118) + thick]);
    const inner = -sdEll(x, y, z, [0, h(0.018), h(-0.012), h(0.102), h(0.116), h(0.116)]);
    const fz = Math.max(0, Math.min(1, (z + h(0.02)) / h(0.09))); // 0 at back/sides → 1 at front
    const line = side + (front - side) * fz + (z < 0 ? (back - side) * Math.min(1, -z / h(0.1)) : 0);
    return Math.max(s, inner, line - y);
  };
  let sh: (x: number, y: number, z: number) => number;
  if (st === 'crop') { sh = shell(h(0.012), h(0.068), h(0.02), h(-0.06)); for (let i = 0; i < 6; i++) add(1, [h(-0.05 + i * 0.02), h(0.1), h(0.05), h(-0.045 + i * 0.019), h(0.085), h(0.098), h(0.016), h(0.007)], 4, 0.012); }
  else if (st === 'long') { sh = shell(h(0.014), h(0.06), h(-0.02), h(-0.06)); add(0, [0, h(-0.08), h(-0.075), h(0.115), h(0.19), h(0.05)], 4, 0.03); for (const s of [-1, 1]) add(1, [s * h(0.1), h(0.03), h(0.03), s * h(0.088), h(-0.16), h(-0.02), h(0.03), h(0.024)], 4, 0.03); add(1, [h(-0.07), h(0.1), h(0.07), h(0.06), h(0.075), h(0.1), h(0.022), h(0.014)], 4, 0.02); }
  else if (st === 'bob') { sh = shell(h(0.022), h(0.055), h(-0.07), h(-0.07)); add(1, [h(-0.075), h(0.075), h(0.095), h(0.075), h(0.075), h(0.095), h(0.022), h(0.022)], 4, 0.02); }
  else if (st === 'bun') { sh = shell(h(0.01), h(0.07), h(0.0), h(-0.07)); add(0, [0, h(0.11), h(-0.1), h(0.052), h(0.048), h(0.05)], 4, 0.025); }
  else if (st === 'cap') { sh = shell(h(0.016), h(0.06), h(0.02), h(-0.03)); add(0, [0, h(0.048), h(0.115), h(0.095), h(0.01), h(0.065)], 1, 0.012); }
  else { // curls, and anything unknown: a crown of small spheres
    sh = shell(h(0.01), h(0.07), h(0.0), h(-0.05));
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i + 0.5) / 46 * 1.15, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, px = Math.cos(a) * r, pz = Math.sin(a) * r;
      if (pz > 0.55 && y < 0.55) continue;
      add(0, [px * h(0.11), h(0.02) + y * h(0.125), h(-0.012) + pz * h(0.12), h(0.036), h(0.034), h(0.036)], 4, 0.012);
    }
  }
  // Head-worn accessories ride on the same field.
  if (fig.accessory === 'headband') for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; add(0, [Math.sin(a) * h(0.112), h(0.058) - Math.cos(a) * h(0.012), h(-0.012) + Math.cos(a) * h(0.124), h(0.02), h(0.012), h(0.02)], 6, 0.012); }
  if (fig.accessory === 'goggles') { for (const s of [-1, 1]) add(1, [s * h(0.036), h(0.088), h(0.078), s * h(0.036), h(0.094), h(0.108), h(0.024), h(0.022)], 6, 0.006); add(1, [h(-0.112), h(0.075), h(0.0), h(0.112), h(0.075), h(0.0), h(0.012), h(0.012)], 6, 0.004); }
  if (fig.accessory === 'earrings') for (const s of [-1, 1]) add(0, [s * h(0.108), h(-0.04), h(-0.002), h(0.009), h(0.011), h(0.009)], 7, 0);
  const hb = [h(-0.16), h(-0.3), h(-0.18), h(0.16), h(0.2), h(0.2)];
  // The shell has no box of its own, so a dummy carries the head's.
  prims.push({ bone: 0, inv, kind: 0, c: [0, 0, 0, 0.001, 0.001, 0.001], k: 0, region: () => (st === 'cap' ? 1 : 4), box: hb });
  const m = field(prims, h(voxel), false, (x, y, z, d) => smin(d, sh(x, y, z), 0.008));
  relax(m.pos, m.idx, 2);
  const pos = Float32Array.from(m.pos), idx = Uint32Array.from(m.idx), nV = pos.length / 3, col = new Float32Array(nV * 3);
  const pal = [rgb(fig.skin), rgb(fig.shirt), rgb(fig.dark), rgb('#EDE3D0'), darker(rgb(fig.hairCol), 0.05), rgb('#B85A50'), rgb(fig.accent), rgb('#E8C547')];
  for (let v = 0; v < nV; v++) {
    const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!;
    let best: number = 4, bd = sh(x, y, z) - 0.002;
    for (const p of prims) { if (p.c[3] === 0.001) continue; const d = primDist(p, x, y, z, false); if (d < bd) { bd = d; best = p.region(0, 0, 0, 0); } }
    if (st === 'cap' && best === 4 && y > h(0.06)) best = 1;
    const c = pal[best]!; col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
  }
  return { pos, nor: normals(pos, idx), col, idx };
}
