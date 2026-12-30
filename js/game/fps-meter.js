const REFRESH_SECONDS = 0.5;

export function createFpsMeter(element, canvas, probe) {
  const rate = element.querySelector('b');
  const [cost, level, chip] = element.querySelectorAll('span');
  let enabled = false;
  let frames = 0;
  let elapsed = 0;
  let worst = 0;
  let work = 0;

  chip.textContent = probe.chip;

  function restart() {
    frames = 0;
    elapsed = 0;
    worst = 0;
    work = 0;
  }

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(value) {
      enabled = value;
      element.hidden = !value;
      restart();
    },
    worked(milliseconds) {
      work += milliseconds;
    },
    frame(dt, { quality }) {
      if (!enabled) return;
      frames += 1;
      elapsed += dt;
      worst = Math.max(worst, dt);
      if (elapsed < REFRESH_SECONDS) return;
      const graphics = probe.take();
      rate.textContent = Math.round(frames / elapsed);
      cost.textContent = `CPU ${(work / frames).toFixed(1)}  GPU ${graphics === null ? '-' : graphics.toFixed(1)}  max ${Math.round(worst * 1000)} ms`;
      level.textContent = `${quality} ${canvas.width}x${canvas.height}`;
      restart();
    }
  };
}
