import { startLoop } from './core/loop.ts';
import { makeRng, dailySeed, seedLabel, range } from './core/rng.ts';
import { makeVillager, type Villager } from './sim/villager.ts';
import { Relations } from './sim/relations.ts';
import type { Axes } from './sim/traits.ts';
import traitData from './content/traits.json' with { type: 'json' };
import { PALETTES, blend } from './render/palette.ts';
import { drawVillager, type RigState } from './render/rig.ts';
import { drawSky, drawSea, drawHills, drawGround, groundY, WORLD_W, locationAt, VW } from './render/scene.ts';

const cv = document.getElementById('stage') as HTMLCanvasElement;
const g = cv.getContext('2d')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

const TABLE: Record<string, Axes> = Object.fromEntries(
  traitData.traits.map(t => [t.id, { effort: t.effort, volatility: t.volatility, attention: t.attention, loyalty: t.loyalty }])
);

const seed = dailySeed();
const rng = makeRng(seed);

const LOOKS = [
  { hair:'crop',  hairCol:'#2E2117', skin:'#C98A5E', shirt:'#C2543A', dark:'#3C4A5A' },
  { hair:'long',  hairCol:'#1E1512', skin:'#A5693C', shirt:'#B5417A', dark:'#2E3440' },
  { hair:'bob',   hairCol:'#36281C', skin:'#E0AE82', shirt:'#4C7FA8', dark:'#45503C' },
  { hair:'curls', hairCol:'#6B3A1E', skin:'#F0C49A', shirt:'#7A5BA8', dark:'#3A4450' },
  { hair:'cap',   hairCol:'#4A4036', skin:'#D79B6E', shirt:'#2E8468', dark:'#4A4236' },
  { hair:'bun',   hairCol:'#8A5A22', skin:'#F2CDA6', shirt:'#D8A227', dark:'#3E4A42' }
];
const NAMES = ['Marcus', 'Priya', 'Dev', 'Faye', 'Otto', 'Bea'];
const PAIRS: Array<[string, string]> = [
  ['tryhard','receipts'], ['mainchar','shortfuse'], ['avoidant','minimum'],
  ['golden','receipts'], ['prepper','nofilter'], ['scattered','mainchar']
];
const HOMES = ['fields','camp','beach','camp','ridge','dock'];

const cast: Villager[] = NAMES.map((n, i) =>
  makeVillager(`v${i}`, n, PAIRS[i]!, TABLE, LOOKS[i]!, HOMES[i]!));
const rigs = new Map<string, RigState & { x: number; tx: number; timer: number }>();
const rel = new Relations();
for (const a of cast) for (const b of cast) {
  if (a === b) continue;
  rel.set(a.id, b.id, { affinity: range(rng, -40, 40), respect: range(rng, -40, 50) });
}
for (const [i, v] of cast.entries()) {
  const l = locationAt(0); void l;
  const x = 400 + i * 780 + range(rng, -80, 80);
  rigs.set(v.id, { t: range(rng, 0, 9), face: 1, pose: 'work', blink: range(rng, 1, 5), x, tx: x, timer: range(rng, 3, 9) });
}

const you = { x: 340, y: groundY(340), vy: 0, face: 1 as 1 | -1, air: false, t: 0, blink: 3 };
const keys = { l: false, r: false };
hud.innerHTML = `<button id="bl">◀</button><button id="bj">▲</button><button id="br">▶</button>`;
const hold = (id: string, k: 'l' | 'r') => {
  const b = document.getElementById(id)!;
  b.addEventListener('pointerdown', e => { e.preventDefault(); keys[k] = true; });
  for (const t of ['pointerup','pointerleave','pointercancel']) b.addEventListener(t, () => keys[k] = false);
};
hold('bl', 'l'); hold('br', 'r');
document.getElementById('bj')!.addEventListener('pointerdown', e => {
  e.preventDefault(); if (!you.air) { you.vy = -310; you.air = true; }
});
addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') keys.l = true;
  if (e.key === 'ArrowRight') keys.r = true;
  if (e.key === 'ArrowUp' && !you.air) { you.vy = -310; you.air = true; }
});
addEventListener('keyup', e => {
  if (e.key === 'ArrowLeft') keys.l = false;
  if (e.key === 'ArrowRight') keys.r = false;
});

let camX = 0, simT = 0;
const P = PALETTES.day;

startLoop({
  step(dt) {
    simT += dt;
    const dir = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    if (dir) { you.x = Math.max(20, Math.min(WORLD_W - 20, you.x + dir * 215 * dt)); you.face = dir as 1 | -1; }
    you.vy += 900 * dt; you.y += you.vy * dt;
    const gy = groundY(you.x);
    if (you.y >= gy) { you.y = gy; you.vy = 0; you.air = false; }
    you.t += dt; you.blink -= dt; if (you.blink < -.11) you.blink = 2 + (simT % 4);

    for (const v of cast) {
      const r = rigs.get(v.id)!;
      r.t += dt; r.timer -= dt; r.blink -= dt;
      if (r.blink < -.11) r.blink = 2 + ((simT + r.x) % 4);
      const dx = r.tx - r.x;
      if (Math.abs(dx) > 4) { r.x += Math.sign(dx) * 52 * dt; r.face = Math.sign(dx) as 1 | -1; r.pose = 'walk'; }
      else if (r.timer <= 0) { r.pose = r.pose === 'work' ? 'idle' : 'work'; r.timer = 4 + (r.x % 6); }
    }
    camX += (Math.max(0, Math.min(WORLD_W - VW, you.x - VW / 2)) - camX) * Math.min(1, dt * 4.5);
  },
  draw(_alpha, t) {
    drawSky(g, P); drawSea(g, P, camX, t); drawHills(g, P, camX); drawGround(g, P, camX);
    g.save(); g.translate(-camX, 0);
    const all = cast.map(v => ({ y: groundY(rigs.get(v.id)!.x), d: () => {
      const r = rigs.get(v.id)!; drawVillager(g, v, r, r.x, groundY(r.x));
    }}));
    all.push({ y: you.y + 1, d: () => drawVillager(g, cast[0]!, { ...you, pose: you.air ? 'air' : (keys.l || keys.r) ? 'walk' : 'idle' } as RigState, you.x, you.y) });
    all.sort((a, b) => a.y - b.y).forEach(i => i.d());
    g.restore();
    const here = locationAt(you.x);
    const near = cast.filter(v => Math.abs(rigs.get(v.id)!.x - you.x) < 230).map(v => v.name);
    panel.textContent = `${here.name} — ${here.blurb}  ·  seed ${seedLabel()} (${seed})` +
      (near.length ? `  ·  nearby: ${near.join(', ')}` : '  ·  nobody nearby');
  }
});
void blend; void rel;
