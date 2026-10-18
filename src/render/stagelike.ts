/* What the screens need from a stage, so they never know which one they
 * have: the 3D island, or the 2D fallback (CLAUDE.md, the 3D renderer). */
import type { Director } from '../sim/director.ts';
import type { Reaction } from '../ui/consequence.ts';
import type { Scene } from './blocking.ts';

export interface StageLike {
  set(scene: Scene): void;
  stop(): void;
  setDirector(d: Director): void;
  react(rs: readonly Reaction[]): void;
  readonly canvas: HTMLCanvasElement;
  advance(dt: number): void;
  settle(): void;
}
