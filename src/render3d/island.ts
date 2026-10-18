/* ------------------------------------------------------------------ *
 * The island in 3D: the same five places as the 2D island, laid along
 * one walkable path from the beach in the west to the dock in the east.
 *
 * Positions on the story's island (0..WORLD_W, see terrain.ts) map onto
 * the path with `along()`, so blocking decided once in blocking.ts lands
 * in the same place on both stages. Placement of grass, trees and rocks
 * draws from `streamFor(seed, ...)`: the same island every time, and
 * never the simulation's stream (CLAUDE.md #6).
 * ------------------------------------------------------------------ */

import {
  AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  DodecahedronGeometry, DoubleSide, Float32BufferAttribute, Fog, Group, HemisphereLight, IcosahedronGeometry,
  InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  TorusGeometry, Vector3
} from 'three';
import { streamFor } from '../core/rng.ts';
import { LOCATIONS, WORLD_W, midOf } from '../render/terrain.ts';
import { ink, toon, vertexToon } from './toon.ts';

/** Metres per island unit: a villager is ~118 units and ~1.7 m. */
export const M = 0.0144;
const X0 = -WORLD_W * M / 2;
const S = Math.sin;

/** The path across the island, in metres: x along, a gentle S in depth. */
export function along(u: number): { x: number; z: number } {
  const t = Math.max(0, Math.min(WORLD_W, u)) / WORLD_W;
  return { x: X0 + u * M, z: 1.6 * S(t * Math.PI * 2) };
}
const xOf = (id: string): number => along(midOf(LOCATIONS.find(l => l.id === id)!)).x;
const RIDGE = LOCATIONS.find(l => l.id === 'ridge')!, DOCK = LOCATIONS.find(l => l.id === 'dock')!;

/** Ground height in metres. The ridge rises under the path; the dock end
 *  runs out onto a jetty over the water. */
export function heightAt(x: number, z: number): number {
  const half = WORLD_W * M / 2, ex = x / (half + 4), ez = z / 11;
  const edge = 1 - Math.sqrt(ex * ex + ez * ez) + 0.04 * S(x * 0.31) + 0.03 * S(z * 0.7 + x * 0.1);
  const shore = Math.min(0.32, edge * 3.2);
  const r0 = along(RIDGE.a).x, r1 = along(RIDGE.b).x, rm = (r0 + r1) / 2, rw = (r1 - r0) / 2;
  const ridge = Math.max(0, 1 - ((x - rm) / rw) ** 2) ** 1.5 * 1.7 * Math.max(0, 1 - Math.abs(z + 1) / 12);
  const bumps = S(x * 0.5) * S(z * 0.6) * 0.05;
  return shore + (shore > 0 ? ridge + bumps : 0);
}
const jettyFrom = (): number => along(DOCK.a + (DOCK.b - DOCK.a) * 0.45).x;
/** Where a villager's feet are: on the jetty out at the dock, else the ground. */
export function standAt(x: number, z: number): number {
  return x > jettyFrom() && Math.abs(z - along((x - X0) / M).z) < 1.2 ? Math.max(0.42, heightAt(x, z)) : heightAt(x, z);
}

export type Light3 = 'dawn' | 'day' | 'dusk' | 'night';
const SKY: Record<Light3, { top: string; low: string; sun: number; sunI: number; hemi: number; amb: number; sunPos: [number, number, number] }> = {
  dawn: { top: '#5B6FA8', low: '#F6CDA0', sun: 0xffd8b0, sunI: 1.9, hemi: 0.85, amb: 0.25, sunPos: [-10, 7, 9] },
  day: { top: '#5E9FD8', low: '#DDEEF0', sun: 0xfffbea, sunI: 2.3, hemi: 0.9, amb: 0.25, sunPos: [6, 16, 10] },
  dusk: { top: '#2C3570', low: '#F2A066', sun: 0xffb878, sunI: 1.8, hemi: 0.7, amb: 0.2, sunPos: [10, 6, 8] },
  night: { top: '#0E1430', low: '#2A3460', sun: 0x9fb4ff, sunI: 0.7, hemi: 0.45, amb: 0.18, sunPos: [-6, 12, 6] }
};

export interface Island {
  scene: Scene; sun: DirectionalLight; fire: Group; boat: Group;
  setLight(l: Light3): void;
  tick(time: number): void;
  dispose(): void;
}

export function island(seed: number, opts: { grass: number }): Island {
  const scene = new Scene(), disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x; };
  // Sky: a vertical gradient redrawn when the light changes.
  const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
  const skyTex = keep(new CanvasTexture(sky)); skyTex.colorSpace = SRGBColorSpace; scene.background = skyTex;
  scene.fog = new Fog(new Color('#DDEEF0'), 22, 80);
  const hemi = new HemisphereLight(0xffffff, 0x6a8a50, 0.9), amb = new AmbientLight(0xffffff, 0.25);
  const sun = new DirectionalLight(0xffffff, 2.2); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -10; sc.right = sc.top = 10; sc.near = 1; sc.far = 60;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(hemi, amb, sun, sun.target);

  // Ground: the island, grass inside, sand at the beach, the dock and the edge.
  const W = WORLD_W * M + 30, D = 34, geo = keep(new PlaneGeometry(W, D, 220, 80)); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position!, cols: number[] = [];
  const grassC = new Color('#86B65E'), lushC = new Color('#9CC46E'), sandC = new Color('#E3CFA6'), wetC = new Color('#C9B48C'), rockC = new Color('#A49C8C'), pathC = new Color('#B8A57A');
  const beachEnd = along(LOCATIONS[0]!.b).x, dockStart = along(DOCK.a).x, r0 = along(RIDGE.a).x, r1 = along(RIDGE.b).x;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z); pos.setY(i, h);
    const onPath = Math.abs(z - along((x - X0) / M).z) < 0.55;
    let c: Color;
    if (h <= 0.02) c = wetC;
    else if (h < 0.2 || x < beachEnd - 1.5 || x > dockStart + 1.5) c = sandC;
    else if (x > r0 + 2 && x < r1 - 2 && h > 0.9) c = rockC.clone().lerp(grassC, 0.35 + 0.3 * S(x * 0.9 + z));
    else c = grassC.clone().lerp(lushC, Math.max(0, S(x * 0.3 + z * 0.2)) * 0.35);
    if (onPath && h > 0.2) c = c.clone().lerp(pathC, 0.55);
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3)); geo.computeVertexNormals();
  const ground = new Mesh(geo, vertexToon()); ground.receiveShadow = true; scene.add(ground);

  // Sea, with a ring of foam.
  const seaGeo = keep(new PlaneGeometry(260, 160, 64, 40)); seaGeo.rotateX(-Math.PI / 2);
  const sea = new Mesh(seaGeo, keep(toon('#2E86A8').clone())); (sea.material as { transparent: boolean; opacity: number }).transparent = true; (sea.material as { opacity: number }).opacity = 0.92;
  sea.position.y = -0.06; scene.add(sea);
  const foam = new Mesh(keep(new TorusGeometry(1, 0.012, 4, 120)), keep(new MeshBasicMaterial({ color: '#E8F6F4' })));
  foam.rotation.x = Math.PI / 2; foam.scale.set(WORLD_W * M / 2 + 3.7, 10.6, 1); foam.position.y = -0.02; scene.add(foam);

  const prop = (geo: BufferGeometry, color: string, line = 0.02): Mesh => { keep(geo); const m = new Mesh(geo, toon(color)); m.castShadow = true; m.receiveShadow = true; if (line) m.add(new Mesh(geo, ink(line))); return m; };
  const put = (o: Object3D, x: number, z: number, lift = 0): Object3D => { o.position.set(x, heightAt(x, z) + lift, z); scene.add(o); return o; };

  // Kumquat trees, rocks and scrub, placed by their own stream.
  const rng = streamFor(seed, 'island-props');
  const tree = (x: number, z: number, s: number): void => {
    const g = new Group(), tr = prop(new CylinderGeometry(0.1 * s, 0.16 * s, 1.4 * s, 7), '#7A5638'); tr.position.y = 0.7 * s; g.add(tr);
    const top = prop(new IcosahedronGeometry(0.85 * s, 1), '#4F8A45', 0.03); top.position.y = 1.7 * s; top.scale.set(1, 0.85, 1); g.add(top);
    for (let i = 0; i < 6; i++) { const f = prop(new SphereGeometry(0.09 * s, 7, 5), '#F29A3A', 0.01); const a = i * 1.1; f.position.set(Math.cos(a) * 0.72 * s, 1.5 * s + S(i) * 0.3 * s, Math.sin(a) * 0.72 * s); g.add(f); }
    put(g, x, z);
  };
  for (let i = 0; i < 26; i++) {
    // Tall things stand behind the path, so the camera's side stays open.
    const x = X0 + 4 + rng() * (WORLD_W * M - 8), back = rng() < 0.8, z = along((x - X0) / M).z + (back ? -(3 + rng() * 6) : 4 + rng() * 4);
    if (heightAt(x, z) < 0.25 || (x > beachEnd - 2 && x < beachEnd + 1)) continue;
    if (x > r0 && x < r1) { const r = prop(new DodecahedronGeometry(0.4 + rng() * 0.8, 0), '#9A958C', 0.03); r.rotation.set(rng(), rng() * 3, rng()); put(r, x, z, 0.1); }
    else if (x < beachEnd || x > dockStart) { const d = prop(new CylinderGeometry(0.07, 0.09, 1.2 + rng(), 6), '#B9A07A', 0.012); d.rotation.set(0, rng() * 3, Math.PI / 2); put(d, x, z, 0.06); }
    else if (back) tree(x, z, 0.85 + rng() * 0.45);
    else { const b = prop(new IcosahedronGeometry(0.35 + rng() * 0.25, 0), '#5F9A4A', 0.015); b.scale.set(1.2, 0.7, 1); put(b, x, z, 0.15); }
  }
  // Distant hills and sea stacks so the island sits somewhere.
  for (const [x, z, h, w] of [[-80, -95, 9, 26], [-38, -110, 13, 30], [-6, -100, 7, 20], [28, -112, 11, 34], [66, -96, 8, 24], [-60, -70, 3, 10], [44, -74, 2.5, 8]] as const) {
    const m = new Mesh(keep(new ConeGeometry(w, h, 6)), toon(h > 5 ? '#8C93B2' : '#6F8A7A')); m.scale.z = 0.5; m.position.set(x, h / 2 - 0.4, z); scene.add(m);
  }

  // The fields: rows of kumquat bushes behind the path.
  const fx0 = along(LOCATIONS[1]!.a).x + 2, fx1 = along(LOCATIONS[1]!.b).x - 2;
  for (let row = 0; row < 3; row++) for (let x = fx0; x < fx1; x += 1.3) {
    const z = along((x - X0) / M).z - 2.2 - row * 1.4, b = prop(new IcosahedronGeometry(0.42, 0), '#5F9A4A', 0.015);
    b.scale.set(1, 0.8, 1); put(b, x, z, 0.3);
    const f = prop(new SphereGeometry(0.07, 6, 5), '#F29A3A', 0); f.position.set(0.2, 0.25, 0.25); b.add(f);
  }
  // The camp: a fire ringed with stones, two logs to sit on, two tents.
  const cx = xOf('camp'), cz = along((cx - X0) / M).z;
  const fire = new Group(); put(fire, cx, cz - 0.9, 0.02);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, r = prop(new DodecahedronGeometry(0.12, 0), '#8E8A84', 0.012); r.position.set(Math.cos(a) * 0.42, 0.04, Math.sin(a) * 0.42); fire.add(r); }
  const flames = new Group(); fire.add(flames);
  for (const [c, s, y] of [['#F2A23A', 0.26, 0.24], ['#FFD86A', 0.16, 0.2], ['#E2553A', 0.2, 0.3]] as const) { const f = new Mesh(keep(new ConeGeometry(s, s * 3, 7)), keep(new MeshBasicMaterial({ color: c }))); f.position.y = y; flames.add(f); }
  // Seats where blocking.ts sits the closest pair (camp - 76 and - 46).
  const seat = along(midOf(LOCATIONS[2]!) - 61);
  const log = prop(new CylinderGeometry(0.18, 0.18, 1.1, 10), '#7A5638'); log.rotation.set(0, 0, Math.PI / 2); put(log, seat.x, seat.z - 0.28, 0.17);
  const log2 = prop(new CylinderGeometry(0.17, 0.17, 1.2, 10), '#6E4C30'); log2.rotation.set(0, 0.6, Math.PI / 2); put(log2, cx + 1.6, cz - 1.9, 0.16);
  for (const [dx, dz, ry, col] of [[-2.6, -4.2, 0.5, '#C26A3C'], [2.8, -4.4, -0.4, '#3E7F9A']] as const) { const t = prop(new ConeGeometry(1.2, 1.6, 4), col, 0.03); t.rotation.y = ry + Math.PI / 4; put(t, cx + dx, cz + dz, 0.78); }
  // The dock: a jetty on posts out over the water, and a couple of crates.
  const jx0 = jettyFrom(), jx1 = X0 + WORLD_W * M + 7;
  for (let x = jx0; x < jx1; x += 0.36) {
    const z = along((Math.min(x, X0 + WORLD_W * M) - X0) / M).z, plank = prop(new BoxGeometry(0.32, 0.06, 1.6), '#A07A52', 0.008);
    plank.position.set(x, 0.39, z); scene.add(plank);
    if (Math.round((x - jx0) / 0.36) % 5 === 0) for (const s of [-0.75, 0.75]) { const p = prop(new CylinderGeometry(0.07, 0.07, 1.2, 6), '#6E4C30', 0.008); p.position.set(x, -0.15, z + s); scene.add(p); }
  }
  const crate = prop(new BoxGeometry(0.5, 0.5, 0.5), '#B98A55'); put(crate, jx0 - 1.4, along((jx0 - 1.4 - X0) / M).z - 1.2, 0.25);

  // The boat, for day 20 only.
  const boat = new Group();
  const hull = prop(new BoxGeometry(3.2, 0.7, 1.4), '#C8553D', 0.025); hull.position.y = 0.2; boat.add(hull);
  const stripe = prop(new BoxGeometry(3.22, 0.08, 1.42), '#F4EEE2', 0); stripe.position.y = 0.42; boat.add(stripe);
  const cabin = prop(new BoxGeometry(1.2, 0.8, 1.0), '#E9E2D2', 0.02); cabin.position.set(-0.3, 0.95, 0); boat.add(cabin);
  boat.visible = false; scene.add(boat);

  // Grass: instanced blades swaying in the vertex shader.
  const blade = keep(new BufferGeometry());
  blade.setAttribute('position', new Float32BufferAttribute([-0.03, 0, 0, 0.03, 0, 0, 0, 0.32, 0], 3));
  blade.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  const gm = keep(new ShaderMaterial({
    side: DoubleSide,
    uniforms: { time: { value: 0 }, base: { value: new Color('#5E8F3E') }, tip: { value: new Color('#C9E07E') }, fogColor: { value: new Color('#DDEEF0') }, fogNear: { value: 22 }, fogFar: { value: 80 }, dim: { value: 1 } },
    vertexShader: `uniform float time; varying float vH; varying float vFog;
      void main(){ vec4 w = instanceMatrix * vec4(position, 1.0); float h = uv.y;
        float wave = sin(w.x*0.35 + time*1.8)*0.5 + sin(w.z*0.5 + time*1.1)*0.3 + sin((w.x+w.z)*0.15 + time*0.7)*0.6;
        w.x += h*h*0.22*wave; w.z += h*h*0.1*wave; vH = h;
        vec4 mv = modelViewMatrix * w; vFog = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 base; uniform vec3 tip; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float dim; varying float vH; varying float vFog;
      void main(){ vec3 c = mix(base, tip, vH) * dim; gl_FragColor = vec4(mix(c, fogColor, smoothstep(fogNear, fogFar, vFog)), 1.0); }`
  }));
  const grass = new InstancedMesh(blade, gm, opts.grass), o = new Object3D(), grng = streamFor(seed, 'island-grass');
  let n = 0;
  for (let tries = 0; n < opts.grass && tries < opts.grass * 4; tries++) {
    const x = X0 + grng() * WORLD_W * M, pz = along((x - X0) / M).z, z = pz + (grng() * 2 - 1) * 9;
    const h = heightAt(x, z);
    if (h < 0.22 || Math.abs(z - pz) < 0.7 || x < beachEnd - 1 || x > dockStart + 1) continue;
    if (Math.hypot(x - cx, z - cz + 1.5) < 3.2) continue; // the camp floor is trodden bare
    if (x > r0 + 2 && x < r1 - 2 && h > 1.1 && grng() < 0.6) continue;
    o.position.set(x, h - 0.02, z); o.rotation.y = grng() * Math.PI; o.scale.setScalar(0.6 + grng() * 0.9); o.updateMatrix(); grass.setMatrixAt(n++, o.matrix);
  }
  grass.count = n; scene.add(grass);

  const setLight = (l: Light3): void => {
    const k = SKY[l], g = sky.getContext('2d')!, grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, k.top); grd.addColorStop(1, k.low); g.fillStyle = grd; g.fillRect(0, 0, 4, 256); skyTex.needsUpdate = true;
    (scene.fog as Fog).color.set(k.low);
    hemi.color.set(k.top).lerp(new Color('#ffffff'), 0.5); hemi.intensity = k.hemi; amb.intensity = k.amb;
    sun.color.setHex(k.sun); sun.intensity = k.sunI; sun.userData.offset = new Vector3(...k.sunPos);
    gm.uniforms.fogColor!.value.set(k.low); gm.uniforms.dim!.value = l === 'night' ? 0.45 : l === 'dusk' ? 0.8 : 1;
    flames.visible = l === 'dusk' || l === 'night';
  };
  setLight('day');
  const sp = seaGeo.attributes.position!;
  return {
    scene, sun, fire, boat, setLight,
    tick: (time: number) => {
      gm.uniforms.time!.value = time;
      for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), z = sp.getZ(i); sp.setY(i, S(x * 0.4 + time * 1.2) * 0.04 + S(z * 0.5 + time) * 0.04); }
      sp.needsUpdate = true;
      flames.children.forEach((f, i) => f.scale.set(1 + S(time * 11 + i) * 0.15, 1 + S(time * 9 + i * 2) * 0.25, 1));
      if (boat.visible) { boat.position.y = S(time * 1.6) * 0.05; boat.rotation.z = S(time * 1.1) * 0.03; }
    },
    dispose: () => { for (const d of disposables) d.dispose(); grass.dispose(); }
  };
}
