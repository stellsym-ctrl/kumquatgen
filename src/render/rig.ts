import type { Villager } from '../sim/villager.ts';

/** Nine shapes, posed by code. No sprites, no frames, no animation library.
 *  A new villager is a hair name and three colours — which is the only reason
 *  adopted villagers from other islands can be drawn at all. */
export type Pose = 'idle' | 'walk' | 'work' | 'argue' | 'air';

export interface RigState { t: number; face: 1 | -1; pose: Pose; blink: number }

export function poseAngles(s: RigState) {
  const p = s.t;
  switch (s.pose) {
    case 'air':   return { bob:-2, leg:14, arm:-46, lean:0, squash:1 };
    case 'walk':  return { bob: Math.abs(Math.sin(p*9.5))*-3.4, leg: Math.sin(p*9.5)*26, arm: -Math.sin(p*9.5)*18, lean:0, squash:1 };
    case 'work':  return { bob: Math.abs(Math.sin(p*4.4))*-1.4, leg:0, arm:-58+Math.sin(p*4.4)*46, lean:7+Math.sin(p*4.4)*4, squash:1 };
    case 'argue': return { bob: Math.sin(p*7)*-1.8, leg:0, arm:-34+Math.sin(p*7)*26, lean:13+Math.sin(p*.6)*3, squash:1 };
    default:      return { bob: Math.sin(p*1.7)*-1.4, leg:0, arm: Math.sin(p*1.7)*3, lean:0, squash:1+Math.sin(p*1.7)*.012 };
  }
}

export function drawVillager(
  g: CanvasRenderingContext2D, v: Villager, s: RigState, x: number, y: number, scale = 2
): void {
  const a = poseAngles(s);
  const limb = (lx: number, ly: number, w: number, h: number, ang: number, col: string) => {
    g.save(); g.translate(lx, ly); g.rotate(ang * Math.PI / 180);
    g.fillStyle = col; g.beginPath();
    g.roundRect(-w / 2, 0, w, h, w / 2); g.fill(); g.restore();
  };
  g.save();
  g.translate(x, y + a.bob);
  g.scale(s.face * a.squash * scale, a.squash * scale);
  g.rotate(a.lean * Math.PI / 180);
  const L = v.look;
  limb(1.3, -19, 5.2, 19, -a.leg, L.dark);
  limb(3.3, -4, 4.6, 16, a.arm * .78, L.skin);
  g.fillStyle = L.shirt;
  g.beginPath();
  g.moveTo(-7.5,-34); g.quadraticCurveTo(0,-37,7.5,-34);
  g.lineTo(9,-19); g.quadraticCurveTo(0,-16,-9,-19); g.closePath(); g.fill();
  limb(-1.3, -19, 5.2, 19, a.leg, L.dark);
  limb(-3.3, -4, 4.6, 16, a.arm, L.skin);
  drawHead(g, v, s);
  g.restore();
}

function drawHead(g: CanvasRenderingContext2D, v: Villager, s: RigState) {
  g.save(); g.translate(0, -42);
  const L = v.look;
  g.fillStyle = L.skin; g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
  g.fillStyle = L.hairCol; g.beginPath();
  if (L.hair === 'long') { g.arc(0,-1,8.3,Math.PI,0); g.lineTo(8,9); g.lineTo(4,7); g.lineTo(4,0); g.lineTo(-4,0); g.lineTo(-4,7); g.lineTo(-8,9); }
  else if (L.hair === 'cap') { g.arc(0,-2,8.4,Math.PI,0); g.lineTo(9.5,-2); g.lineTo(-9.5,-2); }
  else { g.arc(0,-1,8.3,Math.PI,0); g.lineTo(7,-4); g.lineTo(-7,-4); }
  g.closePath(); g.fill();
  if (L.hair === 'bun') { g.beginPath(); g.arc(0,-12,4.2,0,Math.PI*2); g.fill(); }
  const shut = s.blink > 0 && s.blink < .11;
  g.fillStyle = '#17160F';
  for (const ex of [-3, 3]) { g.beginPath(); g.ellipse(ex, 0, 1.5, shut ? .3 : 1.9, 0, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#17160F'; g.lineWidth = 1.1; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-2, 4); g.quadraticCurveTo(0, 5.6, 2, 4); g.stroke();
  g.restore();
}
