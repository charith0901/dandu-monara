import { FINALE_SECONDS } from '../shared/constants.js';

const LOOKAHEAD = 0.18;
const STALL = 0.6;
const STEPS = 16;

const LOW = [1, 0, 0, 0, 0, 0, 0.7, 0, 1, 0, 0, 0, 0, 0, 0, 0];
const LOW_BUSY = [1, 0, 0, 0.6, 0, 0, 0.8, 0, 1, 0, 0.6, 0, 0, 0.7, 0, 0];
const HIGH = [0, 0, 0, 0, 1, 0, 0, 0.5, 0, 0, 0, 0, 1, 0, 0.6, 0];
const HIGH_BUSY = [0, 0, 0.5, 0, 1, 0, 0.5, 0.6, 0, 0.5, 0, 0.5, 1, 0, 0.7, 0.8];
const RIM = [0.5, 0, 0.8, 0, 0.5, 0, 0.8, 0, 0.5, 0, 0.8, 0, 0.5, 0, 0.8, 0.6];

export function createDrums(strike) {
  let step = 0;
  let nextTime = 0;
  let running = false;
  let lastLeft = 0;
  let movedAt = -10;

  return {
    update(now, timeLeft, silent) {
      if (timeLeft !== lastLeft) movedAt = now;
      lastLeft = timeLeft;
      if (!(timeLeft > 0 && timeLeft <= FINALE_SECONDS) || now - movedAt > STALL) {
        running = false;
        return 0;
      }
      const progress = Math.min(1, Math.max(0.001, 1 - timeLeft / FINALE_SECONDS));
      if (silent) {
        running = false;
        return progress;
      }
      if (!running || nextTime < now - 0.1) {
        if (!running) step = 0;
        running = true;
        nextTime = now + 0.03;
      }
      while (nextTime < now + LOOKAHEAD) {
        const left = timeLeft - (nextTime - now);
        if (left <= 0.02) return progress;
        const build = Math.min(1, Math.max(0, 1 - left / FINALE_SECONDS));
        const level = 0.3 + 0.7 * build;
        const beat = step % STEPS;
        const low = (build > 0.55 ? LOW_BUSY : LOW)[beat];
        const high = build > 0.22 ? (build > 0.7 ? HIGH_BUSY : HIGH)[beat] : 0;
        const rim = build > 0.42 ? RIM[beat] : 0;
        if (low) strike('drumLow', nextTime, low * level, 0.94 + 0.12 * build);
        if (high) strike('drumHigh', nextTime, high * level * 0.75, 0.96 + 0.1 * build);
        if (rim) strike('drumRim', nextTime, rim * level * 0.4, 1);
        if (left < 3 && beat % 2 === 1) strike('drumHigh', nextTime, 0.75, 1.1);
        nextTime += 60 / (94 + 56 * build) / 4;
        step++;
      }
      return progress;
    },
    stop() {
      running = false;
    }
  };
}
