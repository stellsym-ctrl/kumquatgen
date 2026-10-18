/* Sculpting off the main thread (CLAUDE.md, the 3D renderer): about 0.4 s
 * a body, and an arriving newcomer must never hitch the island. */
import { sculpt, type Sculpted, type Detail } from './sculpt.ts';
import type { Figure } from './figure.ts';

const parts = (s: Sculpted): ArrayBuffer[] => [
  s.body.pos, s.body.nor, s.body.col, s.body.idx, s.body.skinI, s.body.skinW, s.body.uv, s.body.face,
  s.hair.pos, s.hair.nor, s.hair.col, s.hair.idx
].map(a => a.buffer as ArrayBuffer);

self.onmessage = (e: MessageEvent<{ id: number; fig: Figure; detail: Detail }>) => {
  const out = sculpt(e.data.fig, e.data.detail);
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, parts(out));
};
