import { MAX_PIXEL_RATIO } from '../shared/constants.js';

const LADDER = [
  { quality: 'high', ratio: 1.5 },
  { quality: 'high', ratio: 1.2 },
  { quality: 'medium', ratio: 1.2 },
  { quality: 'medium', ratio: 1 },
  { quality: 'low', ratio: 1 },
  { quality: 'low', ratio: 0.8 },
  { quality: 'low', ratio: 0.65 }
];
const SLOW_FRAME = 1 / 52;
const VERY_SLOW_FRAME = 1 / 34;
const WINDOW_SECONDS = 1.6;
const SETTLE_SECONDS = 1.2;

export function createQualityControl({ touch, onChange }) {
  let step = touch ? 2 : 0;
  let frames = 0;
  let elapsed = 0;
  let settle = SETTLE_SECONDS;

  const current = () => {
    const { quality, ratio } = LADDER[step];
    return { quality, ratio: Math.min(ratio, MAX_PIXEL_RATIO, window.devicePixelRatio || 1) };
  };

  function lower(count) {
    const next = Math.min(LADDER.length - 1, step + count);
    if (next === step) return;
    step = next;
    settle = SETTLE_SECONDS;
    onChange(current());
  }

  function frame(dt) {
    if (settle > 0) {
      settle -= dt;
      return;
    }
    frames += 1;
    elapsed += dt;
    if (elapsed < WINDOW_SECONDS) return;
    const average = elapsed / frames;
    frames = 0;
    elapsed = 0;
    if (average > VERY_SLOW_FRAME) lower(2);
    else if (average > SLOW_FRAME) lower(1);
  }

  function pause() {
    frames = 0;
    elapsed = 0;
    settle = SETTLE_SECONDS;
  }

  return { current, frame, pause };
}
