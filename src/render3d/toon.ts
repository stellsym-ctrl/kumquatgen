/* Materials: the cel look, shared so a scene compiles a handful of shaders. */
import { BackSide, Color, DataTexture, MeshBasicMaterial, MeshToonMaterial, NearestFilter, RGBAFormat } from 'three';

let GRAD: DataTexture | null = null;
/** Three bands: shadow, mid, lit. The cel look is in these twelve bytes. */
export function gradient(): DataTexture {
  if (GRAD) return GRAD;
  GRAD = new DataTexture(new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]), 3, 1, RGBAFormat);
  GRAD.minFilter = GRAD.magFilter = NearestFilter; GRAD.needsUpdate = true;
  return GRAD;
}
const mats = new Map<string, MeshToonMaterial>();
export function toon(color: string): MeshToonMaterial {
  let m = mats.get(color);
  if (!m) { m = new MeshToonMaterial({ color: new Color(color), gradientMap: gradient() }); mats.set(color, m); }
  return m;
}
let VC: MeshToonMaterial | null = null;
/** Vertex-coloured toon: every body and the ground share it. */
export const vertexToon = (): MeshToonMaterial => (VC ??= new MeshToonMaterial({ vertexColors: true, gradientMap: gradient() }));

const inks = new Map<number, MeshBasicMaterial>();
/** An ink outline that follows the surface: the same mesh pushed out along
 *  its normals, drawn inside out. Works on skinned meshes too, because the
 *  push happens before skinning. */
export function ink(width: number): MeshBasicMaterial {
  let m = inks.get(width);
  if (!m) {
    m = new MeshBasicMaterial({ color: 0x2b1a14, side: BackSide });
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${width.toFixed(4)};`); };
    m.customProgramCacheKey = () => `ink${width}`;
    inks.set(width, m);
  }
  return m;
}
