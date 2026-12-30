import { createLoop } from './loader.js';

const LEVELS = { music: 0.3, finale: 0.5, ambience: 0.16, engine: 0.3 };

export function createScore(context, output, loader, clips) {
  const loops = new Map();

  function loop(name) {
    if (!loops.has(name)) {
      const buffer = loader.get(name);
      if (!buffer) return null;
      loops.set(name, createLoop(context, buffer, clips[name].loop, output));
    }
    return loops.get(name);
  }

  return {
    has: (name) => Boolean(loader.get(name)),
    update({ playing, build, pace, drive, boost }) {
      const quiet = playing ? 0.7 : 1;
      const closing = build > 0 && this.has('finale');
      loop('music')?.level(LEVELS.music * (closing ? 0.25 : quiet), 0.5);
      loop('ambience')?.level(LEVELS.ambience, 0.8);
      const finale = loop('finale');
      finale?.level(build > 0 ? LEVELS.finale * (0.35 + 0.65 * build) : 0, 0.25);
      finale?.rate(1 + 0.12 * build, 0.5);
      const engine = loop('engine');
      engine?.level(playing ? LEVELS.engine * (0.75 + 0.15 * drive + 0.2 * boost) : 0, 0.14);
      engine?.rate(0.62 + 0.38 * pace, 0.09);
    }
  };
}
