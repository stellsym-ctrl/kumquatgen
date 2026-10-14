/** Fixed-timestep loop with an accumulator, plus the ?capture contract.
 *  Nothing in the simulation may read Date or performance directly. */
export const STEP = 1 / 60;

export interface LoopHooks {
  step(dt: number): void;          // advances the simulation exactly one STEP
  draw(alpha: number, t: number): void; // interpolation factor, sim time
}

export function startLoop(h: LoopHooks) {
  if (new URLSearchParams(location.search).has('capture')) return startCapture(h);
  let acc = 0, prev = performance.now(), t = 0;
  const frame = (now: number) => {
    acc += Math.min(0.25, (now - prev) / 1000);
    prev = now;
    while (acc >= STEP) { h.step(STEP); t += STEP; acc -= STEP; }
    h.draw(acc / STEP, t);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Capture mode: no rAF. window.render(t) advances the REAL simulation to t. */
function startCapture(h: LoopHooks) {
  let t = 0;
  (window as unknown as { render: (to: number) => void }).render = (to: number) => {
    while (t + STEP <= to) { h.step(STEP); t += STEP; }
    h.draw(0, t);
  };
  (window as unknown as { captureReady: boolean }).captureReady = true;
}
