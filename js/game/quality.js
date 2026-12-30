import { MAX_PIXEL_RATIO } from '../shared/constants.js';

const LADDER = [
  { quality: 'high', ratio: 1.5 },
  { quality: 'high', ratio: 1.2 },
  { quality: 'high', ratio: 1 },
  { quality: 'medium', ratio: 1.2 },
  { quality: 'medium', ratio: 1 },
  { quality: 'low', ratio: 1 },
  { quality: 'low', ratio: 0.8 },
  { quality: 'low', ratio: 0.65 }
];
const TOUCH_START = 3;
const LIMITS = {
  touch: { slow: 1 / 45, verySlow: 1 / 25 },
  desktop: { slow: 1 / 24, verySlow: 1 / 15 }
};
const SMOOTH_FRAME = 1 / 57;
const WINDOW_SECONDS = 2;
const SLOW_WINDOWS = 4;
const VERY_SLOW_WINDOWS = 2;
const SMOOTH_WINDOWS = 10;
const MAX_CLIMBS = 2;
const MAX_FRAMES = 600;
const SETTLE_SECONDS = 2;

export function createQualityControl({ touch, onChange }) {
  const samples = new Float32Array(MAX_FRAMES);
  const start = touch ? TOUCH_START : 0;
  const limits = touch ? LIMITS.touch : LIMITS.desktop;
  let step = start;
  let frames = 0;
  let elapsed = 0;
  let settle = SETTLE_SECONDS;
  let slow = 0;
  let smooth = 0;
  let climbs = 0;

  const ratioAt = (index) => Math.min(LADDER[index].ratio, MAX_PIXEL_RATIO, window.devicePixelRatio || 1);

  const settingAt = (index) => ({ quality: LADDER[index].quality, ratio: ratioAt(index) });

  const sameAs = (index, other) => LADDER[index].quality === LADDER[other].quality && ratioAt(index) === ratioAt(other);

  function restart() {
    frames = 0;
    elapsed = 0;
    settle = SETTLE_SECONDS;
    slow = 0;
    smooth = 0;
  }

  function move(direction) {
    let next = step + direction;
    while (LADDER[next] && sameAs(next, step)) next += direction;
    if (!LADDER[next] || next < start) return;
    step = next;
    restart();
    onChange(settingAt(step));
  }

  function judge(typical) {
    slow = typical > limits.slow ? slow + 1 : 0;
    smooth = typical < SMOOTH_FRAME ? smooth + 1 : 0;
    if (slow >= (typical > limits.verySlow ? VERY_SLOW_WINDOWS : SLOW_WINDOWS)) move(1);
    else if (smooth >= SMOOTH_WINDOWS && step > start && climbs < MAX_CLIMBS) {
      climbs += 1;
      move(-1);
    }
  }

  function frame(dt) {
    if (settle > 0) {
      settle -= dt;
      return;
    }
    if (frames < MAX_FRAMES) samples[frames] = dt;
    frames += 1;
    elapsed += dt;
    if (elapsed < WINDOW_SECONDS) return;
    const window = samples.subarray(0, Math.min(frames, MAX_FRAMES)).sort();
    const typical = window[window.length >> 1];
    frames = 0;
    elapsed = 0;
    judge(typical);
  }

  return { current: () => settingAt(step), frame, pause: restart };
}
