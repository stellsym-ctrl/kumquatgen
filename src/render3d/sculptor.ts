/* ------------------------------------------------------------------ *
 * The sculptor's front desk: a cache by payload, and a worker behind it.
 *
 * Same Figure, same body, so a body is sculpted once per island however
 * many scenes it appears in. Falls back to sculpting on the main thread,
 * one body per idle moment, where workers are unavailable.
 * ------------------------------------------------------------------ */

import { figureKey, type Figure } from './figure.ts';
import { sculpt, type Sculpted, type Detail } from './sculpt.ts';

export class Sculptor {
  private done = new Map<string, Sculpted>();
  private waiting = new Map<string, Promise<Sculpted>>();
  private worker: Worker | null = null;
  private pending = new Map<number, { res: (s: Sculpted) => void; fig: Figure }>();
  private next = 1;
  private detail: Detail;

  constructor(detail: Detail = 'stage') {
    this.detail = detail;
    try {
      this.worker = new Worker(new URL('./sculpt.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; out: Sculpted }>) => { const r = this.pending.get(e.data.id); this.pending.delete(e.data.id); r?.res(e.data.out); };
      // A worker that fails hands its queue back to the main thread.
      this.worker.onerror = () => {
        this.worker?.terminate(); this.worker = null;
        const left = [...this.pending.values()]; this.pending.clear();
        for (const j of left) void this.onMain(j.fig).then(j.res);
      };
    } catch { this.worker = null; }
  }

  /** A body if it is ready now; otherwise undefined, and it is on its way. */
  peek(f: Figure): Sculpted | undefined {
    const k = figureKey(f), s = this.done.get(k);
    if (!s && !this.waiting.has(k)) void this.get(f);
    return s;
  }

  get(f: Figure): Promise<Sculpted> {
    const k = figureKey(f), s = this.done.get(k);
    if (s) return Promise.resolve(s);
    let p = this.waiting.get(k);
    if (p) return p;
    p = (this.worker ? this.viaWorker(f) : this.onMain(f)).then(out => { this.done.set(k, out); this.waiting.delete(k); return out; });
    this.waiting.set(k, p);
    return p;
  }

  private viaWorker(f: Figure): Promise<Sculpted> {
    const id = this.next++;
    return new Promise<Sculpted>(res => { this.pending.set(id, { res, fig: f }); this.worker!.postMessage({ id, fig: f, detail: this.detail }); });
  }
  private onMain(f: Figure): Promise<Sculpted> {
    return new Promise(res => setTimeout(() => res(sculpt(f, this.detail)), 0));
  }

  dispose(): void { this.worker?.terminate(); this.worker = null; }
}
