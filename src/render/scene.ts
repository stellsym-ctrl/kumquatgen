import { groundY, WORLD_W, SEA_Y, LOCATIONS, locationAt } from './terrain.ts';
import { shade, type Palette } from './palette.ts';

export const VW = 800, VH = 520;

export function drawSky(g: CanvasRenderingContext2D, P: Palette): void {
  const sky = g.createLinearGradient(0, 0, 0, SEA_Y + 60);
  sky.addColorStop(0, P.skyTop); sky.addColorStop(.52, P.skyMid); sky.addColorStop(1, P.skyLow);
  g.fillStyle = sky; g.fillRect(0, 0, VW, VH);
  const sx = P.sunX * VW, sy = P.sunY * VH;
  const glow = g.createRadialGradient(sx, sy, 2, sx, sy, P.sunR * 3.4);
  glow.addColorStop(0, P.sun); glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.save(); g.globalAlpha = .55; g.fillStyle = glow; g.fillRect(0, 0, VW, SEA_Y + 70); g.restore();
  g.fillStyle = P.sun; g.beginPath(); g.arc(sx, sy, P.sunR * .22, 0, Math.PI * 2); g.fill();
}

export function drawSea(g: CanvasRenderingContext2D, P: Palette, camX: number, t: number): void {
  const sg = g.createLinearGradient(0, SEA_Y, 0, VH);
  sg.addColorStop(0, shade(P.sea, 1.18)); sg.addColorStop(1, shade(P.sea, .78));
  g.fillStyle = sg; g.fillRect(0, SEA_Y, VW, VH - SEA_Y);
  for (let i = 0; i < 16; i++) {
    const yy = SEA_Y + 6 + i * 5.5;
    g.strokeStyle = shade(P.seaLit, .95); g.globalAlpha = .13 + i * .005; g.lineWidth = 1.3;
    g.beginPath();
    for (let xx = -20; xx <= VW + 20; xx += 22)
      g.lineTo(xx, yy + Math.sin((xx + camX * .3) * .018 + t * 1.1 + i) * 1.8);
    g.stroke();
  }
  g.globalAlpha = 1;
}

export function drawHills(g: CanvasRenderingContext2D, P: Palette, camX: number): void {
  for (const [par, col, amp, off] of [[.22, P.far, 54, 0], [.4, P.far2, 34, 26]] as const) {
    g.fillStyle = col as string; g.beginPath(); g.moveTo(-10, VH);
    for (let xx = -10; xx <= VW + 10; xx += 16) {
      const wx = (xx + camX * (par as number)) * .0016;
      g.lineTo(xx, SEA_Y + (off as number) - 10
        - Math.sin(wx * 3.1) * (amp as number) - Math.sin(wx * 7.7 + 1.4) * (amp as number) * .4);
    }
    g.lineTo(VW + 10, VH); g.closePath(); g.fill();
  }
}

export function drawGround(g: CanvasRenderingContext2D, P: Palette, camX: number): void {
  const fill = (t: string) => t === 'sand' ? P.sand : t === 'rock' ? P.rock : P.grass;
  const x0 = camX - 40, x1 = camX + VW + 40;
  g.save(); g.translate(-camX, 0);
  g.beginPath(); g.moveTo(x0, VH + 80);
  for (let xx = x0; xx <= x1; xx += 10) g.lineTo(xx, groundY(xx));
  g.lineTo(x1, VH + 80); g.closePath();
  g.fillStyle = shade(P.sand, .8); g.fill();
  for (const l of LOCATIONS) {
    if (l.b < x0 || l.a > x1) continue;
    const a = Math.max(l.a, x0), b = Math.min(l.b, x1);
    g.beginPath(); g.moveTo(a, groundY(a));
    for (let xx = a; xx <= b; xx += 8) g.lineTo(xx, groundY(xx));
    for (let xx = b; xx >= a; xx -= 8) g.lineTo(xx, groundY(xx) + 46);
    g.closePath(); g.fillStyle = fill(l.terrain); g.fill();
    g.strokeStyle = shade(fill(l.terrain), 1.22); g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(a, groundY(a));
    for (let xx = a; xx <= b; xx += 8) g.lineTo(xx, groundY(xx));
    g.stroke();
  }
  g.restore();
}

export { groundY, WORLD_W, locationAt };
