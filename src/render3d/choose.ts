/* ------------------------------------------------------------------ *
 * Which stage this device gets.
 *
 * The 3D island when WebGL works and nobody asked otherwise; the 2D
 * stage with ?r=2d, without WebGL, if the 3D stage fails to start, or if
 * it cannot hold 30 fps even at its lowest density — in which case it is
 * swapped mid-game, keeping the scene, and the choice is remembered for
 * the next visit. The screens hold a LiveStage and never notice.
 * ------------------------------------------------------------------ */

import type { Director } from '../sim/director.ts';
import type { Reaction } from '../ui/consequence.ts';
import type { Scene } from '../render/blocking.ts';
import type { StageLike } from '../render/stagelike.ts';
import { Stage } from '../render/stage.ts';
import { Stage3D } from './stage3d.ts';

const KEY = 'kq.stage';
const remembered = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = (v: string): void => { try { localStorage.setItem(KEY, v); } catch { /* private mode: fine */ } };

export function webglWorks(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') ?? c.getContext('webgl')); } catch { return false; }
}

export function wants3D(): boolean {
  const q = new URLSearchParams(location.search).get('r');
  if (q === '2d') return false;
  if (q === '3d') return webglWorks();
  return remembered() !== '2d' && webglWorks();
}

export class LiveStage implements StageLike {
  private inner: StageLike;
  private host: HTMLElement;
  private d: Director;
  private scene: Scene = { mode: 'morning' };
  /** Which stage is running, for the settings line and the tests. */
  kind: '3d' | '2d';

  constructor(host: HTMLElement, d: Director) {
    this.host = host; this.d = d;
    this.kind = '2d';
    this.inner = this.make(wants3D());
  }

  private make(three: boolean): StageLike {
    if (three) {
      try {
        const s = new Stage3D(this.host, this.d);
        s.onTooSlow = () => { remember('2d'); this.fallBack(); };
        this.kind = '3d';
        return s;
      } catch { /* no context, or a driver that refuses: 2D it is */ }
    }
    this.kind = '2d';
    return new Stage(this.host, this.d);
  }

  private fallBack(): void {
    const old = this.inner;
    old.stop(); if (old instanceof Stage3D) old.dispose();
    this.inner = this.make(false);
    this.inner.set(this.scene);
  }

  set(scene: Scene): void { this.scene = scene; this.inner.set(scene); }
  stop(): void { this.inner.stop(); }
  setDirector(d: Director): void { this.d = d; this.inner.setDirector(d); }
  react(rs: readonly Reaction[]): void { this.inner.react(rs); }
  get canvas(): HTMLCanvasElement { return this.inner.canvas; }
  advance(dt: number): void { this.inner.advance(dt); }
  settle(): void { this.inner.settle(); }
}
