/* ------------------------------------------------------------------ *
 * The bind pose as plain numbers: bone order, parents, local positions
 * and rotations, and their world matrices. No three.js here, so the
 * sculptor's worker stays small; skeleton.ts builds real bones from it.
 * Bone order is part of the mesh's skin indices: never reorder BONES
 * without re-sculpting.
 * ------------------------------------------------------------------ */

import type { Figure } from './figure.ts';

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL.a', 'armL.b', 'armL.c', 'armR.a', 'armR.b', 'armR.c', 'legL.a', 'legL.b', 'legL.c', 'legR.a', 'legR.b', 'legR.c'] as const;
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];

export interface Spec {
  /** Per bone: local position and Euler XYZ rotation at bind. */
  pos: [number, number, number][]; rot: [number, number, number][];
  T: number; B: number; HS: number; legLen: number; chestY: number; U: number; F: number; TH: number; SH: number; shY: number;
}

/** Height scale: a child is about two-thirds the size, with a bigger head. */
export const heightOf = (f: Figure): number => f.tall * (f.kid ? 0.62 : 1);

export function bindSpec(f: Figure): Spec {
  const kid = f.kid, T = heightOf(f), B = f.broad, HS = kid ? 1.32 : 1;
  const legLen = 0.86 * T, chestY = 0.22 * T, shY = 0.135 * T, shX = 0.168 * B * (kid ? 0.9 : 1);
  const U = 0.27 * T, F = 0.235 * T, TH = 0.39 * T, SH = 0.37 * T;
  const pos: [number, number, number][] = [
    [0, legLen, 0], [0, 0.08 * T, 0], [0, chestY, 0], [0, 0.15 * T, -0.012], [0, 0.155 * T * (kid ? 1.2 : 1), 0.018],
    [-shX, shY, -0.01], [0, -U, 0], [0, -F, 0],
    [shX, shY, -0.01], [0, -U, 0], [0, -F, 0],
    [-0.088 * B, -0.05 * T, 0], [0, -TH, 0], [0, -SH, 0],
    [0.088 * B, -0.05 * T, 0], [0, -TH, 0], [0, -SH, 0]
  ];
  const rot: [number, number, number][] = pos.map(() => [0, 0, 0]);
  // Bind pose: arms out in an A so they do not melt into the ribs.
  rot[5] = [0, 0, -0.62]; rot[8] = [0, 0, 0.62]; rot[6] = [-0.12, 0, 0]; rot[9] = [-0.12, 0, 0];
  rot[11] = [0, 0, -0.07]; rot[14] = [0, 0, 0.07];
  return { pos, rot, T, B, HS, legLen, chestY, U, F, TH, SH, shY };
}

/* ---- the same bind pose as plain matrices, for the sculptor ---- */

/** Column-major 4x4, as three.js stores them. */
export type M4 = Float64Array;
function compose(p: readonly number[], r: readonly number[]): M4 {
  // Euler XYZ, as three.js applies it.
  const [x, y, z] = r as [number, number, number], a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const ae = a * e, af = a * f, be = b * e, bf = b * f, m = new Float64Array(16);
  m[0] = c * e; m[4] = -c * f; m[8] = d;
  m[1] = af + be * d; m[5] = ae - bf * d; m[9] = -b * c;
  m[2] = bf - ae * d; m[6] = be + af * d; m[10] = a * c;
  m[12] = p[0]!; m[13] = p[1]!; m[14] = p[2]!; m[15] = 1;
  return m;
}
function mul(A: M4, B: M4): M4 {
  const m = new Float64Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + i]! * B[j * 4 + k]!; m[j * 4 + i] = s; }
  return m;
}
/** Inverse of a rigid transform: transpose the rotation, rotate back the translation. */
export function invRigid(m: M4): M4 {
  const r = new Float64Array(16);
  r[0] = m[0]!; r[1] = m[4]!; r[2] = m[8]!; r[4] = m[1]!; r[5] = m[5]!; r[6] = m[9]!; r[8] = m[2]!; r[9] = m[6]!; r[10] = m[10]!;
  r[12] = -(r[0]! * m[12]! + r[4]! * m[13]! + r[8]! * m[14]!);
  r[13] = -(r[1]! * m[12]! + r[5]! * m[13]! + r[9]! * m[14]!);
  r[14] = -(r[2]! * m[12]! + r[6]! * m[13]! + r[10]! * m[14]!);
  r[15] = 1;
  return r;
}
export function apply(m: M4, x: number, y: number, z: number): [number, number, number] {
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}
/** World matrix of every bone at bind. */
export function bindWorld(s: Spec): M4[] {
  const out: M4[] = [];
  s.pos.forEach((p, i) => { const l = compose(p, s.rot[i]!); out.push(PARENT[i]! < 0 ? l : mul(out[PARENT[i]!]!, l)); });
  return out;
}
