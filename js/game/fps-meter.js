const REFRESH_SECONDS = 0.5;

export function createFpsMeter(element) {
  const rate = element.querySelector('b');
  const detail = element.querySelector('span');
  let enabled = false;
  let frames = 0;
  let elapsed = 0;
  let worst = 0;

  function restart() {
    frames = 0;
    elapsed = 0;
    worst = 0;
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
    frame(dt, { quality, ratio }) {
      if (!enabled) return;
      frames += 1;
      elapsed += dt;
      worst = Math.max(worst, dt);
      if (elapsed < REFRESH_SECONDS) return;
      rate.textContent = Math.round(frames / elapsed);
      detail.textContent = `${Math.round(worst * 1000)} ms ${quality} ${ratio}`;
      restart();
    }
  };
}
