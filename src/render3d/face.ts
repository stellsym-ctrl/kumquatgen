/* ------------------------------------------------------------------ *
 * Faces: painted, not rigged. An expression is a redraw of a 256px
 * canvas that sits on the front of the sculpted head, so nine
 * expressions cost nothing and a tenth is a few lines here.
 * ------------------------------------------------------------------ */

import { Color } from 'three';
import type { Figure } from './figure.ts';

const mixHex = (a: string, b: string, t: number): string => '#' + new Color(a).lerp(new Color(b), t).getHexString();

export type Expr = 'neutral' | 'happy' | 'angry' | 'hurt' | 'worried' | 'smug' | 'shocked' | 'love' | 'sleepy';
export function paintFace(c: HTMLCanvasElement, w: Figure, ex: Expr, blink: boolean, look = 0): void {
  const g = c.getContext('2d')!, S = c.width; g.clearRect(0, 0, S, S); g.save(); g.scale(S / 256, S / 256);
  const ink = '#2B1A14', hair = mixHex(w.hairCol, '#2B1A14', 0.45);
  // Features drawn on a 256 grid, enlarged about the centre and set a little low.
  g.translate(128, 156); g.scale(1.42, 1.42); g.translate(-128, -138);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // Blush.
  g.fillStyle = `rgba(236,112,102,${ex === 'love' ? 0.5 : ex === 'happy' ? 0.35 : 0.2})`;
  g.beginPath(); g.ellipse(70, 160, 20, 11, 0, 0, 7); g.ellipse(186, 160, 20, 11, 0, 0, 7); g.fill();
  const E = [{ x: 90, s: -1 }, { x: 166, s: 1 }], y = 124;
  for (const e of E) {
    if (blink || ex === 'happy' || ex === 'sleepy') {
      g.strokeStyle = ink; g.lineWidth = 7; g.beginPath();
      if (ex === 'happy' && !blink) { g.moveTo(e.x - 17, y + 6); g.quadraticCurveTo(e.x, y - 16, e.x + 17, y + 6); }
      else { g.moveTo(e.x - 17, y); g.quadraticCurveTo(e.x, y + 9, e.x + 17, y); }
      g.stroke();
    } else {
      const wide = ex === 'shocked' ? 1.18 : 1, rx = 17 * wide, ry = 21 * wide;
      g.fillStyle = '#FFFBF4'; g.strokeStyle = ink; g.lineWidth = 5;
      g.beginPath(); g.ellipse(e.x, y, rx, ry, 0, 0, 7); g.fill(); g.stroke();
      const dy = ex === 'hurt' ? 7 : 2, dx = look * 6 + (ex === 'smug' ? 4 : 0), pr = ex === 'shocked' ? 7 : 12;
      if (ex === 'love') { g.fillStyle = '#E2546C'; g.beginPath(); const hx = e.x + dx, hy = y + 2; g.moveTo(hx, hy + 11); g.bezierCurveTo(hx - 17, hy - 2, hx - 8, hy - 18, hx, hy - 7); g.bezierCurveTo(hx + 8, hy - 18, hx + 17, hy - 2, hx, hy + 11); g.fill(); }
      else {
        g.fillStyle = w.iris; g.beginPath(); g.arc(e.x + dx, y + dy, pr, 0, 7); g.fill();
        g.fillStyle = '#100A06'; g.beginPath(); g.arc(e.x + dx, y + dy, pr * 0.55, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(e.x + dx + pr * 0.4, y + dy - pr * 0.45, pr * 0.32, 0, 7); g.fill();
      }
      const lid = ex === 'angry' ? 0.42 : ex === 'smug' ? 0.5 : ex === 'hurt' ? 0.25 : 0;
      if (lid) {
        const tilt = ex === 'angry' ? -e.s * 7 : 0, top = y - ry + lid * ry * 2;
        g.save(); g.beginPath(); g.ellipse(e.x, y, rx + 2, ry + 2, 0, 0, 7); g.clip();
        g.fillStyle = w.skin; g.beginPath(); g.moveTo(e.x - 30, y - 40); g.lineTo(e.x + 30, y - 40); g.lineTo(e.x + 30, top + tilt); g.lineTo(e.x - 30, top - tilt); g.fill(); g.restore();
        g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.moveTo(e.x - rx, top - tilt * 0.8); g.lineTo(e.x + rx, top + tilt * 0.8); g.stroke();
      }
    }
    // Brows: the inner end (toward the nose) carries it.
    const base = y - 40, lift = ex === 'shocked' ? -12 : ex === 'happy' || ex === 'love' ? -6 : 0;
    const inner = ex === 'angry' ? 13 : ex === 'hurt' || ex === 'worried' ? -12 : 0, raised = ex === 'smug' && e.s > 0 ? -12 : 0;
    const xi = e.x - e.s * 20, xo = e.x + e.s * 20;
    g.strokeStyle = hair; g.lineWidth = 9; g.beginPath(); g.moveTo(xo, base + lift + raised + (inner < 0 ? 4 : 0)); g.quadraticCurveTo(e.x, base + lift + raised - 6, xi, base + lift + raised + inner); g.stroke();
  }
  if (ex === 'hurt') { g.fillStyle = 'rgba(130,190,240,.95)'; g.beginPath(); g.moveTo(84, 146); g.quadraticCurveTo(76, 166, 84, 172); g.quadraticCurveTo(92, 166, 84, 146); g.fill(); }
  // Nose: a small shadow.
  g.strokeStyle = 'rgba(80,40,30,.45)'; g.lineWidth = 5; g.beginPath(); g.moveTo(132, 148); g.quadraticCurveTo(138, 158, 128, 160); g.stroke();
  // Mouth.
  const mx = 128, my = 186; g.strokeStyle = ink; g.lineWidth = 6; g.beginPath();
  const dark = () => { g.fillStyle = '#5A1E1C'; g.fill(); g.stroke(); };
  switch (ex) {
    case 'happy': case 'love': g.moveTo(mx - 22, my - 4); g.quadraticCurveTo(mx, my + 2, mx + 22, my - 4); g.quadraticCurveTo(mx, my + 30, mx - 22, my - 4); dark(); g.fillStyle = '#E87A7A'; g.beginPath(); g.ellipse(mx, my + 13, 9, 5, 0, 0, 7); g.fill(); break;
    case 'angry': g.moveTo(mx - 20, my + 2); g.lineTo(mx + 20, my); g.lineTo(mx + 18, my + 14); g.lineTo(mx - 18, my + 16); g.closePath(); g.fillStyle = '#FFFBF4'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(mx - 19, my + 9); g.lineTo(mx + 19, my + 7); g.stroke(); break;
    case 'hurt': g.moveTo(mx - 18, my + 8); g.quadraticCurveTo(mx - 9, my - 4, mx, my + 2); g.quadraticCurveTo(mx + 9, my - 4, mx + 18, my + 8); g.stroke(); break;
    case 'worried': g.moveTo(mx - 15, my + 6); g.quadraticCurveTo(mx, my - 5, mx + 15, my + 5); g.stroke(); break;
    case 'smug': g.moveTo(mx - 18, my + 4); g.quadraticCurveTo(mx + 4, my + 9, mx + 22, my - 8); g.stroke(); break;
    case 'shocked': g.ellipse(mx, my + 6, 10, 14, 0, 0, 7); dark(); break;
    case 'sleepy': g.moveTo(mx - 10, my + 3); g.lineTo(mx + 10, my + 3); g.stroke(); break;
    default: g.moveTo(mx - 15, my + 1); g.quadraticCurveTo(mx, my + 9, mx + 16, my); g.stroke();
  }
  g.restore();
}

