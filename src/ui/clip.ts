/* ------------------------------------------------------------------ *
 * The clip: the day's peak moment as a 9:16 video with its own chat
 * as captions (D55).
 *
 * The share card is the end of an island; this is every evening. The
 * card worth clipping is picked by `heatOf` — who on it is arguing,
 * hurt or holding on — and replayed on a second, offscreen stage at a
 * closer framing, recorded straight off the canvas. Nothing is captured
 * during play, so playing never pays for a feature most evenings will
 * not use.
 *
 * Presentation only: the replay reads the Director, it never moves it.
 * ------------------------------------------------------------------ */

import type { Director, DayEvent, DaySummary } from '../sim/director.ts';
import type { Message } from '../sim/report.ts';
import type { Villager } from '../sim/villager.ts';
import { Stage, heatOf } from '../render/stage.ts';
import { hueFor } from './evening.ts';
import { el } from './el.ts';

export const CLIP_W = 720, CLIP_H = 1280;
/** Closer than the game's own framing: the stage fills most of the frame and
 *  the captions sit over the sand, where nothing happens. */
const STAGE_TOP = 230, STAGE_H = 960;
const INTRO = 1.4, PER_LINE = 2.4, OUTRO = 1.8, MAX_LINES = 4;
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

/** The event worth a clip: the hottest, and the later of a tie, since the
 *  day builds. Null on a day with no cards. */
export function peakEvent(events: readonly DayEvent[]): number | null {
  let best: number | null = null, top = -1;
  events.forEach((e, i) => { const h = heatOf(e); if (h >= top) { top = h; best = i; } });
  return best;
}

export interface ClipPlan {
  event: DayEvent;
  lines: { from: string | null; text: string; hue: number }[];
  day: number;
  island: string;
  seconds: number;
}

export function planClip(s: DaySummary, chat: readonly Message[], cast: Villager[], island: string): ClipPlan | null {
  const i = peakEvent(s.events); if (i === null) return null;
  const event = s.events[i]!;
  let lines = chat.filter(m => m.of === i && m.kind === 'say')
    .map(m => ({ from: m.from, text: m.text, hue: hueFor(cast, m.from ?? '') }));
  if (!lines.length) lines = [{ from: null, text: event.outcome, hue: 0 }];
  lines = lines.slice(0, MAX_LINES);
  return { event, lines, day: s.day, island, seconds: INTRO + lines.length * PER_LINE + OUTRO };
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []; let cur = '';
  for (const w of text.split(' ')) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width > width && cur) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

const ease = (x: number): number => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

/** One frame of the clip at time `t`, with the stage already drawn. */
export function drawFrame(g: CanvasRenderingContext2D, stage: HTMLCanvasElement, p: ClipPlan, t: number): void {
  g.fillStyle = '#0D1310'; g.fillRect(0, 0, CLIP_W, CLIP_H);
  g.drawImage(stage, 0, STAGE_TOP, CLIP_W, STAGE_H);
  // Feather the stage into the frame so it reads as a window, not a sticker.
  const top = g.createLinearGradient(0, STAGE_TOP, 0, STAGE_TOP + 90);
  top.addColorStop(0, '#0D1310'); top.addColorStop(1, 'rgba(13,19,16,0)');
  g.fillStyle = top; g.fillRect(0, STAGE_TOP, CLIP_W, 90);
  const low = g.createLinearGradient(0, STAGE_TOP + STAGE_H - 140, 0, STAGE_TOP + STAGE_H);
  low.addColorStop(0, 'rgba(13,19,16,0)'); low.addColorStop(1, '#0D1310');
  g.fillStyle = low; g.fillRect(0, STAGE_TOP + STAGE_H - 140, CLIP_W, 140);

  g.textBaseline = 'alphabetic';
  g.fillStyle = '#FF8A42'; g.font = `800 26px ${SANS}`;
  g.fillText('THE KUMQUAT GENERATION', 48, 76);
  g.fillStyle = '#8A9A8E'; g.font = `500 24px ${SANS}`;
  g.fillText(`Day ${p.day} · island ${p.island}`, 48, 112);
  g.fillStyle = '#E4EBE3'; g.font = `800 54px ${SANS}`;
  wrap(g, p.event.title, CLIP_W - 96).slice(0, 2).forEach((l, i) => g.fillText(l, 48, 186 + i * 60));

  // The chat, a line at a time, the newest at the bottom.
  const shown = Math.min(p.lines.length, Math.floor(Math.max(0, t - INTRO) / PER_LINE) + (t >= INTRO ? 1 : 0));
  const visible = p.lines.slice(0, shown).slice(-3);
  let y = CLIP_H - 70;
  for (let i = visible.length - 1; i >= 0; i--) {
    const m = visible[i]!, idx = p.lines.indexOf(m), born = INTRO + idx * PER_LINE;
    const a = ease((t - born) / 0.3);
    g.font = `600 34px ${SANS}`;
    const body = wrap(g, m.text, CLIP_W - 140).slice(0, 3);
    const h = 30 + body.length * 42 + (m.from ? 34 : 0);
    y -= h;
    g.globalAlpha = a * (i === visible.length - 1 ? 1 : 0.62);
    const yy = y + (1 - a) * 24;
    g.fillStyle = 'rgba(32,42,36,.94)'; g.beginPath(); g.roundRect(40, yy, CLIP_W - 80, h - 14, 22); g.fill();
    let ty = yy + 44;
    if (m.from) { g.fillStyle = `hsl(${m.hue} 70% 68%)`; g.font = `800 26px ${SANS}`; g.fillText(m.from, 66, ty - 4); ty += 34; }
    g.fillStyle = m.from ? '#E4EBE3' : '#C9D3CA'; g.font = `${m.from ? 600 : 500} 34px ${SANS}`;
    body.forEach((l, j) => g.fillText(l, 66, ty + j * 42));
    y -= 6;
  }
  g.globalAlpha = 1;

  // The last beat: the question that makes somebody else play it.
  const end = ease((t - (p.seconds - OUTRO)) / 0.4);
  if (end > 0) {
    g.fillStyle = `rgba(13,19,16,${0.82 * end})`; g.fillRect(0, 0, CLIP_W, CLIP_H);
    g.globalAlpha = end; g.textAlign = 'center';
    g.fillStyle = '#E4EBE3'; g.font = `800 52px ${SANS}`; g.fillText('What would you', CLIP_W / 2, CLIP_H / 2 - 30);
    g.fillText('have done?', CLIP_W / 2, CLIP_H / 2 + 34);
    g.fillStyle = '#FF8A42'; g.font = `700 28px ${SANS}`; g.fillText(`Same island for everyone today · ${p.island}`, CLIP_W / 2, CLIP_H / 2 + 110);
    g.textAlign = 'left'; g.globalAlpha = 1;
  }
}

function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'])
    if (MediaRecorder.isTypeSupported(m)) return m;
  return null;
}

/** Play the clip into `out` in real time, recording it if the browser can.
 *  Resolves with the video, or with a still of its peak if it cannot. */
export function recordClip(d: Director, p: ClipPlan, out: HTMLCanvasElement): Promise<Blob> {
  out.width = CLIP_W; out.height = CLIP_H;
  const g = out.getContext('2d')!;
  const stage = new Stage(null, d, { w: CLIP_W, h: STAGE_H });
  stage.set({ mode: 'card', card: p.event }); stage.settle();
  const mime = pickMime();
  const rec = mime && 'captureStream' in out ? new MediaRecorder(out.captureStream(30), { mimeType: mime, videoBitsPerSecond: 3_500_000 }) : null;
  const chunks: Blob[] = [];
  if (rec) rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  return new Promise(resolve => {
    let t = 0, last = 0, still: Promise<Blob> | null = null;
    const frame = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now; t += dt;
      stage.advance(dt);
      drawFrame(g, stage.canvas, p, Math.min(t, p.seconds));
      // The still, for browsers that cannot record: the last line on screen.
      if (!rec && !still && t >= p.seconds - OUTRO - 0.1)
        still = new Promise(ok => out.toBlob(b => ok(b ?? new Blob()), 'image/png'));
      if (t < p.seconds) { requestAnimationFrame(frame); return; }
      if (rec) { rec.onstop = () => resolve(new Blob(chunks, { type: mime! })); rec.stop(); }
      else void (still ?? Promise.resolve(new Blob())).then(resolve);
    };
    rec?.start(250);
    requestAnimationFrame(frame);
  });
}

/** The clip as an overlay: it plays as it records, then offers the share
 *  sheet (or a download) and a way back. */
export function showClip(d: Director, p: ClipPlan): void {
  const cv = el('canvas', { class: 'clip-canvas' });
  const status = el('div', { class: 'clip-status' }, 'Recording…');
  const actions = el('div', { class: 'actions' });
  const close = () => overlay.remove();
  const overlay = el('div', { class: 'clip' }, cv, status, actions);
  document.body.appendChild(overlay);
  void recordClip(d, p, cv).then(blob => {
    const video = blob.type.startsWith('video/');
    const ext = blob.type.includes('mp4') ? 'mp4' : video ? 'webm' : 'png';
    const file = new File([blob], `kumquat-day${p.day}-${p.island}.${ext}`, { type: blob.type });
    const text = `${p.event.title}. Day ${p.day} on island ${p.island}. What would you have done?`;
    if (video) {
      const v = el('video', { class: 'clip-canvas', src: URL.createObjectURL(blob), autoplay: true, loop: true, muted: true, playsinline: true });
      cv.replaceWith(v);
    }
    status.textContent = video ? '' : 'This browser cannot record video, so here is the still.';
    const share = el('button', { class: 'go' }, 'Share');
    share.addEventListener('click', async () => {
      try {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
        else { const a = el('a', { href: URL.createObjectURL(blob), download: file.name }); a.click(); }
      } catch { /* the user closed the share sheet */ }
    });
    actions.replaceChildren(share, el('button', { class: 'ghost', click: close }, 'Done'));
  });
}
