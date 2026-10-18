/* Marks drawn over a stage: emotes over heads and name tags. Shared by the
 * 2D stage and the 3D stage's overlay, so both say it the same way. */
import type { Reaction } from '../ui/consequence.ts';

/** A heart for warmth, a storm cloud for a grudge, a rising or sinking
 *  chevron for standing. Pops in, floats up, fades after about three
 *  seconds; bigger for a bigger move. */
export function drawEmote(g: CanvasRenderingContext2D, r: Reaction & { at: number }, now: number, x: number, y: number): void {
  const age = now - r.at; if (age < 0 || age > 3.4) return;
  const pop = Math.min(1, age / 0.22), fade = age > 2.6 ? 1 - (age - 2.6) / 0.8 : 1;
  const s = (0.75 + r.size * 0.6) * (0.6 + 0.4 * pop) * (age < 0.22 ? 1 + 0.25 * Math.sin(pop * Math.PI) : 1);
  g.save(); g.globalAlpha = Math.max(0, fade); g.translate(x, y - Math.min(age, 2) * 9); g.scale(s, s);
  g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = 'rgba(27,20,38,.8)';
  if (r.kind === 'warm') {
    g.fillStyle = '#F2667A'; g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-14, -2, -8, -14, 0, -6); g.bezierCurveTo(8, -14, 14, -2, 0, 8); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-4.5, -5, 2.4, 1.6, -0.6, 0, Math.PI * 2); g.fill();
  } else if (r.kind === 'cold') {
    g.fillStyle = '#6E7686'; g.beginPath(); g.arc(-7, 0, 6, Math.PI * 0.5, Math.PI * 1.5); g.arc(-1, -6, 7, Math.PI, Math.PI * 1.9); g.arc(8, -1, 6, Math.PI * 1.4, Math.PI * 0.5); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#FFD24A'; g.beginPath(); g.moveTo(1, 5); g.lineTo(-3, 12); g.lineTo(1, 12); g.lineTo(-2, 19); g.lineTo(5, 9); g.lineTo(1, 9); g.lineTo(4, 5); g.closePath(); g.fill(); g.lineWidth = 1.2; g.stroke();
  } else {
    const up = r.kind === 'up';
    g.fillStyle = up ? '#F5C243' : '#6B9BD8'; g.beginPath();
    if (up) { g.moveTo(0, -11); g.lineTo(10, 1); g.lineTo(4, 1); g.lineTo(4, 9); g.lineTo(-4, 9); g.lineTo(-4, 1); g.lineTo(-10, 1); }
    else { g.moveTo(0, 11); g.lineTo(10, -1); g.lineTo(4, -1); g.lineTo(4, -9); g.lineTo(-4, -9); g.lineTo(-4, -1); g.lineTo(-10, -1); }
    g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
}

export function drawLabel(g: CanvasRenderingContext2D, name: string, x: number, y: number): void {
  g.font = '700 12px Figtree, system-ui, sans-serif';
  const w = g.measureText(name).width + 14;
  g.fillStyle = 'rgba(27,20,38,.68)'; g.beginPath(); g.roundRect(x - w / 2, y - 10, w, 20, 10); g.fill();
  g.fillStyle = '#FFF8E6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x, y + 0.5);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}

