/* ------------------------------------------------------------------ *
 * The skeleton every body hangs on: seventeen bones, in the bind pose.
 *
 * The spec lives in bind.ts as plain numbers (the sculptor's worker reads
 * it without three.js); this turns it into real bones for the rig.
 * ------------------------------------------------------------------ */

import { Bone, Group } from 'three';
import type { Figure } from './figure.ts';
import { bindSpec, PARENT, type Spec } from './bind.ts';
export { heightOf } from './bind.ts';

export interface Limb { a: Bone; b: Bone; c: Bone }
export interface Skel {
  root: Group; bones: Bone[]; spec: Spec;
  hips: Bone; spine: Bone; chest: Bone; neck: Bone; head: Bone;
  armL: Limb; armR: Limb; legL: Limb; legR: Limb;
}

export function skeleton(f: Figure): Skel {
  const spec = bindSpec(f), root = new Group();
  const bones = spec.pos.map((p, i) => { const b = new Bone(); b.position.set(...p); b.rotation.set(...spec.rot[i]!); return b; });
  bones.forEach((b, i) => (PARENT[i]! < 0 ? root : bones[PARENT[i]!]!).add(b));
  root.updateMatrixWorld(true);
  const B = (i: number): Bone => bones[i]!;
  return {
    root, bones, spec, hips: B(0), spine: B(1), chest: B(2), neck: B(3), head: B(4),
    armL: { a: B(5), b: B(6), c: B(7) }, armR: { a: B(8), b: B(9), c: B(10) },
    legL: { a: B(11), b: B(12), c: B(13) }, legR: { a: B(14), b: B(15), c: B(16) }
  };
}

