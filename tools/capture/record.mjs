#!/usr/bin/env node
/** Render a trailer OUT of the simulation rather than screen-recording it.
 *  Needs: npm i -D playwright && npx playwright install chromium; ffmpeg on PATH.
 *  Depends on determinism — same seed and inputs, same frames, every run. */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const URL = process.env.URL ?? 'http://localhost:5173/?capture';
const SECONDS = Number(process.env.SECONDS ?? 45);
const FPS = 30;
// Both dimensions MUST be even — 1080x675 fails in x264, 1080x674 works.
const W = 1080, H = 1350;

const ff = spawn('ffmpeg', [
  '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p',
  `captures/trailer-${Date.now()}.mp4`
], { stdio: ['pipe', 'inherit', 'inherit'] });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.goto(URL);
await page.waitForFunction(() => window.captureReady === true);

for (let i = 0; i < SECONDS * FPS; i++) {
  await page.evaluate(t => window.render(t), i / FPS);
  // SwiftShader drops the GL context occasionally and returns white frames.
  const lost = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const gl = c?.getContext('webgl2');
    return gl ? gl.isContextLost() : false;
  });
  if (lost) { await page.reload(); await page.waitForFunction(() => window.captureReady === true); }
  ff.stdin.write(await page.screenshot({ type: 'png' }));
}
ff.stdin.end();
await browser.close();
