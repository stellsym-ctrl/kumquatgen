/* ------------------------------------------------------------------ *
 * The share card: the recap as one 1080x1920 image.
 *
 * Vertical because that is the shape of every feed it will be posted
 * to. Drawn in code from the dusk palette — no new art, and nothing here
 * a moderator would read as violence (D37): the knife, if there was one,
 * is a sentence.
 *
 * Takes a Recap and nothing else, so the picture cannot say anything the
 * recap screen did not.
 * ------------------------------------------------------------------ */

import type { Recap } from '../sim/recap.ts';
import { PALETTES } from '../render/palette.ts';

export const CARD_W = 1080, CARD_H = 1920;
const PAD = 84;
/** Same accents as the recap screen: warm for the generation, green for the
 *  friendship, red for the trouble. */
const TITLE_TINT: Record<string, string> = {
  generation: '#D8A227', closest: '#5FBF8A', duo: '#F0968C', knife: '#F0968C'
};
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []; let cur = '';
  for (const w of text.split(' ')) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width > width && cur) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

export function drawShareCard(g: CanvasRenderingContext2D, r: Recap, islandLabel: string): void {
  const P = PALETTES.dusk;
  const sky = g.createLinearGradient(0, 0, 0, CARD_H);
  sky.addColorStop(0, '#0D1310'); sky.addColorStop(0.55, P.skyTop);
  sky.addColorStop(0.8, P.skyMid); sky.addColorStop(1, P.skyLow);
  g.fillStyle = sky; g.fillRect(0, 0, CARD_W, CARD_H);

  // A low sun and a strip of sea: the island at the end of its last day.
  const sunY = CARD_H - 250;
  const glow = g.createRadialGradient(CARD_W * 0.72, sunY, 10, CARD_W * 0.72, sunY, 520);
  glow.addColorStop(0, 'rgba(255,188,110,.55)'); glow.addColorStop(1, 'rgba(255,188,110,0)');
  g.fillStyle = glow; g.fillRect(0, CARD_H - 800, CARD_W, 800);
  g.fillStyle = P.sun; g.beginPath(); g.arc(CARD_W * 0.72, sunY, 54, 0, Math.PI * 2); g.fill();
  g.fillStyle = P.sea; g.fillRect(0, CARD_H - 210, CARD_W, 210);
  g.fillStyle = 'rgba(255,188,110,.55)';
  for (let i = 0; i < 9; i++) g.fillRect(CARD_W * 0.72 - 120 + i * 9, CARD_H - 196 + i * 21, 240 - i * 18, 4);

  let y = PAD + 30;
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#FF8A42'; g.font = `800 40px ${SANS}`;
  g.fillText('THE KUMQUAT GENERATION', PAD, y);
  g.fillStyle = '#8A9A8E'; g.font = `500 30px ${SANS}`;
  g.fillText(`island ${islandLabel}`, PAD, y + 46);

  y += 210;
  g.fillStyle = '#8A9A8E'; g.font = `700 34px ${SANS}`;
  g.fillText('CAMARADERIE', PAD, y);
  g.fillStyle = '#E4EBE3'; g.font = `800 220px ${SANS}`;
  g.fillText(String(r.score), PAD - 8, y + 200);
  g.fillStyle = '#FF8A42'; g.font = `700 64px ${SANS}`;
  g.fillText(r.label, PAD, y + 290);

  y += 370;
  g.fillStyle = '#E4EBE3'; g.font = `600 36px ${SANS}`;
  g.fillText(r.peace, PAD, y);
  g.fillStyle = '#A8B8AC'; g.font = `500 32px ${SANS}`;
  g.fillText(r.facts, PAD, y + 50);

  y += 120;
  g.strokeStyle = 'rgba(228,235,227,.18)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(PAD, y); g.lineTo(CARD_W - PAD, y); g.stroke();
  y += 64;

  const limit = CARD_H - 330;
  for (const a of r.awards) {
    if (y > limit) break;
    g.fillStyle = TITLE_TINT[a.id] ?? '#8A9A8E'; g.font = `700 26px ${SANS}`;
    g.fillText(a.title.toUpperCase(), PAD, y);
    g.fillStyle = '#E4EBE3'; g.font = `650 38px ${SANS}`;
    const lines = wrap(g, a.line, CARD_W - PAD * 2).slice(0, 2);
    lines.forEach((l, i) => g.fillText(l, PAD, y + 48 + i * 46));
    y += 48 + (lines.length - 1) * 46 + 64;
  }

  g.fillStyle = 'rgba(228,235,227,.75)'; g.font = `600 30px ${SANS}`;
  g.fillText(r.ending, PAD, CARD_H - 120);
}

/** The card as a PNG, for the share sheet or a download. */
export async function shareCardBlob(r: Recap, islandLabel: string): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = CARD_W; c.height = CARD_H;
  drawShareCard(c.getContext('2d')!, r, islandLabel);
  return new Promise((ok, fail) => c.toBlob(b => (b ? ok(b) : fail(new Error('no blob'))), 'image/png'));
}
