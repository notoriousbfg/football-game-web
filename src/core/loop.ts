/**
 * The classic fixed-timestep game loop.
 *
 * The simulation always advances in equal slices (`step` seconds), however
 * fast or slow the display refreshes, so the game plays the same everywhere.
 * Rendering happens once per display frame.
 */
export function startLoop(
  step: number,
  update: (dt: number) => void,
  render: (frameTime: number) => void,
): void {
  /** If the tab was hidden or the machine stalled, don't try to simulate the whole gap. */
  const maxFrameTime = 0.1;

  let previous = performance.now();
  let unsimulated = 0;

  function frame(now: number): void {
    const frameTime = Math.min((now - previous) / 1000, maxFrameTime);
    previous = now;

    unsimulated += frameTime;
    while (unsimulated >= step) {
      update(step);
      unsimulated -= step;
    }

    render(frameTime);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
