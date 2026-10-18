/* ------------------------------------------------------------------ *
 * Poses: procedural, a pure function of the rig and the time. The
 * character faces +Z. Every rotation is reset first, so a pose never
 * inherits the last one (zero()).
 * ------------------------------------------------------------------ */

import type { Rig } from './rig.ts';
import type { Pose } from '../render/people.ts';

export type Pose3 = 'idle' | 'walk' | 'run' | 'work' | 'argue' | 'crossed' | 'sit' | 'hug' | 'cheer' | 'sulk' | 'comfort' | 'point' | 'shrug' | 'cry' | 'laugh' | 'offer';
const S = Math.sin;
function zero(r: Rig): void {
  for (const g of [r.hips, r.spine, r.chest, r.neck, r.head, r.armL.a, r.armL.b, r.armL.c, r.armR.a, r.armR.b, r.armR.c, r.legL.a, r.legL.b, r.legL.c, r.legR.a, r.legR.b, r.legR.c]) g.rotation.set(0, 0, 0);
}
/** Pose a rig at time t. Character faces +Z. */
export function pose(r: Rig, p: Pose3, t: number): void {
  zero(r);
  const T = r.T, legLen = r.legLen, br = S(t * 2.2) * 0.02;
  r.hips.position.y = legLen; r.hips.position.z = 0; r.chest.position.y = r.chestY;
  r.chest.scale.setScalar(1 + br * 0.5);
  const armsDown = () => { r.armL.a.rotation.z = -0.12; r.armR.a.rotation.z = 0.12; r.armL.b.rotation.x = -0.15; r.armR.b.rotation.x = -0.15; };
  switch (p) {
    case 'walk': {
      const ph = t * 6.2, sw = S(ph);
      r.legL.a.rotation.x = sw * 0.55; r.legR.a.rotation.x = -sw * 0.55;
      r.legL.b.rotation.x = Math.max(0, -S(ph - 0.9)) * 0.9; r.legR.b.rotation.x = Math.max(0, S(ph - 0.9)) * 0.9;
      r.armL.a.rotation.x = -sw * 0.5; r.armR.a.rotation.x = sw * 0.5; r.armL.a.rotation.z = -0.1; r.armR.a.rotation.z = 0.1;
      r.armL.b.rotation.x = -0.4; r.armR.b.rotation.x = -0.4;
      r.hips.position.y = legLen - Math.abs(S(ph)) * 0.03 + 0.01; r.hips.rotation.y = sw * 0.12; r.chest.rotation.y = -sw * 0.18; r.spine.rotation.x = 0.06;
      break;
    }
    case 'run': {
      const ph = t * 9.5, sw = S(ph);
      r.spine.rotation.x = 0.28; r.head.rotation.x = -0.18;
      r.legL.a.rotation.x = sw * 0.95 - 0.15; r.legR.a.rotation.x = -sw * 0.95 - 0.15;
      r.legL.b.rotation.x = 0.35 + Math.max(0, -S(ph - 1.1)) * 1.5; r.legR.b.rotation.x = 0.35 + Math.max(0, S(ph - 1.1)) * 1.5;
      r.armL.a.rotation.set(-sw * 0.9, 0, -0.12); r.armR.a.rotation.set(sw * 0.9, 0, 0.12); r.armL.b.rotation.x = -1.4; r.armR.b.rotation.x = -1.4;
      r.hips.position.y = legLen - 0.04 + Math.abs(S(ph)) * 0.06; r.hips.rotation.y = sw * 0.15; r.chest.rotation.y = -sw * 0.25;
      break;
    }
    case 'work': {
      // A hoe: lift, swing down, pull back. Weight in the knees.
      const k = (t % 1.6) / 1.6, lift = k < 0.45 ? k / 0.45 : k < 0.6 ? 1 - (k - 0.45) / 0.15 : 0;
      r.spine.rotation.x = 0.35 - lift * 0.3; r.head.rotation.x = 0.2 - lift * 0.15;
      r.armL.a.rotation.set(-0.9 - lift * 1.3, 0, -0.1); r.armR.a.rotation.set(-0.8 - lift * 1.3, 0, 0.1);
      r.armL.b.rotation.x = -0.5; r.armR.b.rotation.x = -0.4;
      r.legL.a.rotation.x = -0.3; r.legL.b.rotation.x = 0.35; r.legR.a.rotation.x = 0.15; r.legR.b.rotation.x = 0.2;
      r.hips.position.y = legLen - 0.04;
      break;
    }
    case 'offer': {
      // Holding something out: palm up, a small step in.
      armsDown(); const b = S(t * 1.5) * 0.04;
      r.spine.rotation.x = 0.08; r.head.rotation.x = 0.12;
      r.armR.a.rotation.set(-1.0 + b, 0, 0.15); r.armR.b.rotation.set(-0.5, 0, 0); r.armR.c.rotation.y = 1.2;
      r.legR.a.rotation.x = -0.15;
      break;
    }
    case 'argue': {
      const jab = Math.max(0, S(t * 5)) ** 2;
      r.spine.rotation.x = 0.18 + jab * 0.1; r.head.rotation.x = -0.1; r.head.rotation.z = S(t * 3) * 0.08;
      r.armR.a.rotation.x = -1.35 - jab * 0.2; r.armR.a.rotation.z = 0.1; r.armR.b.rotation.x = -0.15 + jab * 0.1;
      r.armL.a.rotation.z = -0.55; r.armL.a.rotation.x = 0.2; r.armL.b.rotation.x = -1.9; r.armL.b.rotation.y = 0.4; // fist on hip
      r.legL.a.rotation.x = -0.15; r.legR.a.rotation.x = 0.2; r.legR.b.rotation.x = 0.15;
      break;
    }
    case 'point': { r.spine.rotation.x = 0.05; r.armR.a.rotation.x = -1.5; r.armR.a.rotation.z = 0.15; armsDown(); r.armR.a.rotation.z = 0.15; r.head.rotation.y = 0.2; break; }
    case 'crossed': {
      r.spine.rotation.x = -0.06 + br; r.head.rotation.x = 0.06; r.head.rotation.y = 0.25;
      r.armL.a.rotation.set(-0.55, 0, -0.2); r.armL.b.rotation.set(-1.95, 0.9, 0);
      r.armR.a.rotation.set(-0.5, 0, 0.2); r.armR.b.rotation.set(-1.9, -0.9, 0);
      r.legL.a.rotation.z = -0.04; r.legR.a.rotation.z = 0.08; r.hips.rotation.z = 0.04;
      break;
    }
    case 'sit': {
      r.hips.position.y = 0.42 * T; r.legL.a.rotation.x = -1.45; r.legR.a.rotation.x = -1.5; r.legL.b.rotation.x = 1.45; r.legR.b.rotation.x = 1.5;
      r.legL.a.rotation.z = -0.08; r.legR.a.rotation.z = 0.08;
      r.spine.rotation.x = 0.15 + br; r.armL.a.rotation.x = -0.7; r.armR.a.rotation.x = -0.7; r.armL.b.rotation.x = -0.4; r.armR.b.rotation.x = -0.4;
      break;
    }
    case 'laugh': {
      pose(r, 'sit', t); const k = S(t * 9) * 0.06; r.spine.rotation.x = -0.25 + k; r.head.rotation.x = -0.3 + k; r.armR.a.rotation.x = -1.1; r.armR.b.rotation.x = -1.4; return;
    }
    case 'sulk': {
      r.hips.position.y = 0.16 * T; r.legL.a.rotation.x = -2.2; r.legR.a.rotation.x = -2.1; r.legL.b.rotation.x = 2.5; r.legR.b.rotation.x = 2.4;
      r.spine.rotation.x = 0.55 + br; r.head.rotation.x = 0.45;
      r.armL.a.rotation.set(-1.1, 0, -0.2); r.armR.a.rotation.set(-1.1, 0, 0.2); r.armL.b.rotation.x = -0.9; r.armR.b.rotation.x = -0.9;
      break;
    }
    case 'cry': { pose(r, 'idle', t); r.spine.rotation.x = 0.25; r.head.rotation.x = 0.35; r.armL.a.rotation.set(-1.6, 0, -0.15); r.armR.a.rotation.set(-1.6, 0, 0.15); r.armL.b.rotation.x = -2.2; r.armR.b.rotation.x = -2.2; r.chest.position.y = r.chestY + Math.abs(S(t * 8)) * 0.008; return; }
    case 'hug': { r.spine.rotation.x = 0.12; r.head.rotation.x = 0.15; r.head.rotation.y = 0.35; r.armL.a.rotation.set(-1.35, 0.3, -0.45); r.armR.a.rotation.set(-1.35, -0.3, 0.45); r.armL.b.rotation.set(-1.1, -0.3, 0); r.armR.b.rotation.set(-1.1, 0.3, 0); break; }
    case 'comfort': { armsDown(); r.spine.rotation.x = 0.1; r.head.rotation.x = 0.1; r.head.rotation.z = 0.15; r.armR.a.rotation.set(-1.25, 0, 0.35); r.armR.b.rotation.x = -0.6; break; }
    case 'cheer': { const k = S(t * 7) * 0.15; r.armL.a.rotation.set(0, 0, -2.7 + k); r.armR.a.rotation.set(0, 0, 2.7 - k); r.armL.b.rotation.x = -0.2; r.armR.b.rotation.x = -0.2; r.hips.position.y = legLen + Math.max(0, S(t * 7)) * 0.08; r.head.rotation.x = -0.2; break; }
    case 'shrug': { const k = Math.max(0, S(t * 2.5)); r.armL.a.rotation.set(-0.3, 0, -0.6 - k * 0.3); r.armR.a.rotation.set(-0.3, 0, 0.6 + k * 0.3); r.armL.b.rotation.x = -1.4; r.armR.b.rotation.x = -1.4; r.chest.position.y = r.chestY + k * 0.03; r.head.rotation.z = 0.15; break; }
    default: { armsDown(); r.spine.rotation.x = br; r.head.rotation.y = S(t * 0.6) * 0.25; r.head.rotation.x = 0.04; r.hips.rotation.z = 0.03; r.legR.a.rotation.z = 0.06; }
  }
}


/** The 2D stage's poses, played by a 3D body. */
export const POSE_OF: Record<Pose, Pose3> = {
  idle: 'idle', walk: 'walk', work: 'work', argue: 'argue', air: 'cheer', run: 'run', sit: 'sit',
  comfort: 'comfort', crossed: 'crossed', sulk: 'sulk', hug: 'hug', handover: 'offer'
};
