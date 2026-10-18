/* ------------------------------------------------------------------ *
 * A rig: a sculpted body put together on the main thread — skeleton,
 * skinned mesh, its ink, the painted face, the hair, and the mood
 * kumquat that floats over whoever is selected.
 * ------------------------------------------------------------------ */

import {
  BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshToonMaterial, SRGBColorSpace, Skeleton,
  SkinnedMesh, SphereGeometry, Uint16BufferAttribute, type Bone
} from 'three';
import type { Figure } from './figure.ts';
import type { Sculpted, Part } from './sculpt.ts';
import { skeleton, type Limb } from './skeleton.ts';
import { gradient, ink, toon, vertexToon } from './toon.ts';
import { paintFace, type Expr } from './face.ts';

export interface Rig {
  fig: Figure; root: Group;
  hips: Bone; spine: Bone; chest: Bone; neck: Bone; head: Bone;
  armL: Limb; armR: Limb; legL: Limb; legR: Limb;
  T: number; legLen: number; chestY: number; HS: number;
  face: HTMLCanvasElement; faceTex: CanvasTexture; expr: Expr; lastFace: string;
  /** Seconds offset for blinks, from the villager's id: no randomness. */
  blinkAt: number;
  mood: Group;
  dispose(): void;
}

function geometry(p: Part): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(p.pos, 3)); g.setAttribute('normal', new BufferAttribute(p.nor, 3));
  g.setAttribute('color', new BufferAttribute(p.col, 3)); g.setIndex(new BufferAttribute(p.idx, 1));
  g.computeBoundingSphere();
  return g;
}

export function assemble(fig: Figure, sc: Sculpted, blinkAt: number): Rig {
  const sk = skeleton(fig), root = sk.root;
  const geo = geometry(sc.body);
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(sc.body.skinI, 4));
  geo.setAttribute('skinWeight', new BufferAttribute(sc.body.skinW, 4));
  const skel = new Skeleton(sk.bones);
  const body = new SkinnedMesh(geo, vertexToon()); body.castShadow = true; body.receiveShadow = true; body.frustumCulled = false;
  const outline = new SkinnedMesh(geo, ink(0.0055)); outline.frustumCulled = false;
  root.add(body, outline); body.bind(skel); outline.bind(skel);

  // The face: the front of the head, lifted out of the same mesh and painted.
  const face = document.createElement('canvas'); face.width = face.height = 256;
  const faceTex = new CanvasTexture(face); faceTex.colorSpace = SRGBColorSpace;
  const fg = new BufferGeometry();
  for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) fg.setAttribute(n, geo.getAttribute(n));
  fg.setAttribute('uv', new BufferAttribute(sc.body.uv, 2)); fg.setIndex(new BufferAttribute(sc.body.face, 1));
  const fm = new MeshToonMaterial({ map: faceTex, transparent: true, gradientMap: gradient(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const decal = new SkinnedMesh(fg, fm); decal.frustumCulled = false; decal.renderOrder = 2; root.add(decal); decal.bind(skel);

  const hg = geometry(sc.hair), hair = new Mesh(hg, vertexToon()); hair.castShadow = true;
  sk.head.add(hair, new Mesh(hg, ink(0.005)));

  const mood = new Group();
  const kq = new Mesh(new SphereGeometry(0.055, 14, 12), toon('#FF8A42')); kq.scale.set(1, 1.12, 1); mood.add(kq);
  const leaf = new Mesh(new SphereGeometry(0.028, 8, 6), toon('#5E9C49')); leaf.scale.set(1.6, 0.5, 0.9); leaf.position.set(0.028, 0.065, 0); mood.add(leaf);
  mood.position.y = 0.3 * sk.spec.HS; mood.visible = false; sk.head.add(mood);

  const rig: Rig = {
    fig, root, hips: sk.hips, spine: sk.spine, chest: sk.chest, neck: sk.neck, head: sk.head,
    armL: sk.armL, armR: sk.armR, legL: sk.legL, legR: sk.legR, T: sk.spec.T, legLen: sk.spec.legLen, chestY: sk.spec.chestY, HS: sk.spec.HS,
    face, faceTex, expr: 'neutral', lastFace: '', blinkAt, mood,
    dispose: () => { geo.dispose(); fg.dispose(); hg.dispose(); faceTex.dispose(); fm.dispose(); skel.dispose(); }
  };
  setFace(rig, 'neutral', false);
  return rig;
}

export function setFace(r: Rig, ex: Expr, blink: boolean, look = 0): void {
  const key = `${ex}${blink}${look}`; if (key === r.lastFace) return;
  r.lastFace = key; r.expr = ex; paintFace(r.face, r.fig, ex, blink, look); r.faceTex.needsUpdate = true;
}

/** Blink now and then on the rig's own offset, and hold an expression. */
export function faceTick(r: Rig, t: number, ex: Expr): void {
  const ph = (t + r.blinkAt) % 3.6, blink = ph < 0.12 && ex !== 'happy' && ex !== 'sleepy';
  setFace(r, ex, blink, 0);
}
