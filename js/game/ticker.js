export function createTicker({ onFrame, onHidden }) {
  let worker = null;
  let last = performance.now();
  let request = 0;

  const elapsed = () => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    return dt;
  };

  function loop() {
    request = requestAnimationFrame(loop);
    onFrame(elapsed(), last);
  }

  function hiddenTick() {
    if (document.hidden) onHidden(elapsed());
  }

  function setBackground(active) {
    if (active && !worker) {
      worker = new Worker(new URL('./ticker-worker.js', import.meta.url));
      worker.onmessage = hiddenTick;
      worker.postMessage('start');
    }
    if (!active && worker) {
      worker.terminate();
      worker = null;
    }
  }

  function start() {
    cancelAnimationFrame(request);
    last = performance.now();
    request = requestAnimationFrame(loop);
  }

  return { start, setBackground };
}
