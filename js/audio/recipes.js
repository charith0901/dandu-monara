import { clamp01, createFilter, createNoise, createOscillator, envelope, mix, render, sweep } from './synth.js';

const bell = (partials) => (rate) => {
  const voices = partials.map(([frequency, level, decay, start = 0]) => ({
    frequency, level, decay, start, tone: createOscillator(rate)
  }));
  return (t) => {
    let sum = 0;
    for (const voice of voices) {
      const local = t - voice.start;
      if (local >= 0) sum += voice.tone(voice.frequency) * voice.level * envelope(local, 0.003, voice.decay);
    }
    return sum;
  };
};

const chimes = (notes, spacing, decay) => bell(notes.flatMap((note, i) => [
  [note, 1, decay, i * spacing],
  [note * 2.01, 0.38, decay * 0.6, i * spacing],
  [note * 3.02, 0.16, decay * 0.35, i * spacing]
]));

const conch = (rate, notes, seconds) => {
  const partials = [1, 2, 3, 4, 5].map((n) => ({ n, tone: createOscillator(rate) }));
  const breath = createNoise(91);
  const filter = createFilter(rate);
  return (t) => {
    const position = clamp01(t / seconds) * (notes.length - 1);
    const index = Math.min(notes.length - 2, Math.floor(position));
    const slide = clamp01((position - index - 0.6) / 0.4);
    const pitch = mix(notes[index], notes[index + 1], slide) * (1 + 0.006 * Math.sin(t * 33) * clamp01(t * 4));
    const swell = clamp01(t / 0.07) * clamp01((seconds - t) / 0.22);
    let sum = 0;
    for (const { n, tone } of partials) sum += tone(pitch * n) * Math.pow(0.62, n - 1) * clamp01(swell * 1.7 - n * 0.1);
    return (sum + filter(breath(), pitch * 3, 1.5).band * 0.22) * swell;
  };
};

const skin = ({ from, to, bend, decay, slap, tone }) => (rate) => {
  const body = createOscillator(rate);
  const ring = createOscillator(rate);
  const noise = createNoise(17);
  const filter = createFilter(rate);
  return (t) => {
    const pitch = to + (from - to) * Math.exp(-t / bend);
    const strike = filter(noise(), tone, 1.1).band * slap * Math.exp(-t / 0.018);
    return Math.tanh((body(pitch) + 0.42 * ring(pitch * 1.59) * Math.exp(-t / (decay * 0.4))) * envelope(t, 0.002, decay) * 1.5 + strike);
  };
};

const whoosh = (seconds, low, high, peakAt) => (rate) => {
  const noise = createNoise(43);
  const filter = createFilter(rate);
  return (t) => {
    const x = t / seconds;
    const rise = x < peakAt ? x / peakAt : 1 - (x - peakAt) / (1 - peakAt);
    const shape = clamp01(rise) ** 1.6;
    return filter(noise(), mix(low, high, shape), 1.4).band * shape;
  };
};

const sum = (...parts) => (rate) => {
  const voices = parts.map(([build, level, start = 0]) => ({ sample: build(rate), level, start }));
  return (t) => {
    let total = 0;
    for (const voice of voices) {
      if (t >= voice.start) total += voice.sample(t - voice.start) * voice.level;
    }
    return total;
  };
};

const crack = (pitch, decay) => (rate) => {
  const noise = createNoise(Math.round(pitch));
  const grain = createFilter(rate);
  const body = createOscillator(rate);
  const split = createOscillator(rate);
  return (t) => {
    const fibres = grain(noise(), pitch * 4.5, 1.6).band * Math.exp(-t / (decay * 0.5));
    return fibres * 1.6 + (body(pitch) + 0.6 * split(pitch * 2.37)) * envelope(t, 0.001, decay);
  };
};

const LOW_DRUM = skin({ from: 150, to: 68, bend: 0.035, decay: 0.19, slap: 0.7, tone: 900 });
const HIGH_DRUM = skin({ from: 340, to: 215, bend: 0.02, decay: 0.09, slap: 1.4, tone: 2300 });
const RIM_DRUM = skin({ from: 900, to: 640, bend: 0.008, decay: 0.03, slap: 1.6, tone: 3600 });

const RECIPES = {
  shot: [0.2, 0.62, (rate) => {
    const carrier = createOscillator(rate);
    const modulator = createOscillator(rate);
    const noise = createNoise(5);
    const filter = createFilter(rate);
    return (t) => {
      const pitch = sweep(1750, 260, t / 0.13);
      const metal = modulator(pitch * 1.5) * 1.7 * Math.exp(-t / 0.05);
      return carrier(pitch, metal) * envelope(t, 0.002, 0.045) + filter(noise(), 4200, 1).band * 0.5 * Math.exp(-t / 0.012);
    };
  }],
  hit: [0.32, 0.7, sum(
    [crack(620, 0.03), 0.9],
    [crack(910, 0.02), 0.6, 0.045],
    [bell([[1180, 1, 0.05], [1873, 0.6, 0.04]]), 0.3]
  )],
  hurt: [0.45, 0.85, (rate) => {
    const body = createOscillator(rate);
    const buzz = createOscillator(rate);
    const noise = createNoise(29);
    const filter = createFilter(rate);
    return (t) => {
      const thump = body(sweep(190, 62, t / 0.16)) * envelope(t, 0.002, 0.11);
      const alarm = Math.sign(buzz(233)) * 0.16 * envelope(t, 0.004, 0.09);
      return Math.tanh(2.2 * (thump + alarm + filter(noise(), sweep(2600, 320, t / 0.3), 0.9).low * 0.8 * Math.exp(-t / 0.08)));
    };
  }],
  explosion: [1.9, 0.92, sum([(rate) => {
    const boom = createOscillator(rate);
    const noise = createNoise(71);
    const grit = createNoise(103);
    const rumble = createFilter(rate);
    const spit = createFilter(rate);
    let crackle = 0;
    return (t) => {
      const sub = boom(sweep(120, 34, t / 0.55)) * envelope(t, 0.003, 0.36);
      const blast = rumble(noise(), sweep(5200, 130, t / 1.1), 0.75).low * envelope(t, 0.002, 0.34);
      if (grit() > 0.9985) crackle = 1;
      crackle *= 0.994;
      const debris = spit(noise() * crackle, 2600, 1.2).band * envelope(t, 0.12, 0.5) * 0.8;
      return Math.tanh(1.7 * (sub + blast * 1.3 + debris));
    };
  }, 1], [crack(480, 0.035), 0.4, 0.03], [crack(700, 0.03), 0.4, 0.14], [crack(390, 0.045), 0.42, 0.27], [crack(830, 0.025), 0.3, 0.46])],
  pickup: [0.75, 0.6, chimes([587.3, 784, 1174.7], 0.07, 0.15)],
  shield: [0.95, 0.55, (rate) => {
    const tones = [392, 588, 784, 1176].map((frequency, i) => ({ frequency, i, tone: createOscillator(rate) }));
    return (t) => {
      let total = 0;
      for (const { frequency, i, tone } of tones) {
        total += tone(frequency * (1 + 0.004 * Math.sin(t * (17 + i * 5)))) * envelope(Math.max(0, t - i * 0.05), 0.09, 0.22) / (1 + i * 0.4);
      }
      return total * (0.75 + 0.25 * Math.sin(t * 58));
    };
  }],
  boost: [0.85, 0.7, sum(
    [whoosh(0.85, 260, 2400, 0.24), 1.4],
    [(rate) => {
      const tone = createOscillator(rate);
      const over = createOscillator(rate);
      return (t) => (tone(sweep(110, 440, t / 0.5)) + 0.4 * over(sweep(165, 660, t / 0.5))) * envelope(t, 0.08, 0.2);
    }, 0.3]
  )],
  roll: [0.48, 0.6, whoosh(0.48, 420, 1900, 0.42)],
  respawn: [1.15, 0.6, sum(
    [chimes([293.7, 440, 587.3, 880], 0.09, 0.24), 0.7],
    [whoosh(0.7, 300, 3000, 0.85), 0.5]
  )],
  countdown: [0.28, 0.7, sum([HIGH_DRUM, 1], [bell([[660, 1, 0.06]]), 0.5])],
  go: [1.05, 0.8, sum([(rate) => conch(rate, [294, 440, 440], 0.95), 0.75], [LOW_DRUM, 0.9])],
  win: [2.6, 0.8, sum(
    [(rate) => conch(rate, [294, 440, 440, 587, 587], 1.7), 0.6],
    [LOW_DRUM, 0.8], [HIGH_DRUM, 0.5, 0.25], [HIGH_DRUM, 0.5, 0.375], [LOW_DRUM, 0.8, 0.5], [LOW_DRUM, 0.9, 1],
    [chimes([587.3, 740, 880, 1174.7], 0.11, 0.34), 0.42, 1.15]
  )],
  lose: [1.9, 0.65, sum(
    [(rate) => conch(rate, [330, 294, 220, 196], 1.7), 0.8],
    [LOW_DRUM, 0.6], [LOW_DRUM, 0.5, 0.8]
  )],
  tap: [0.07, 0.4, bell([[1318, 1, 0.012], [1976, 0.4, 0.008]])],
  drumLow: [0.6, 0.85, LOW_DRUM],
  drumHigh: [0.3, 0.7, HIGH_DRUM],
  drumRim: [0.12, 0.6, RIM_DRUM]
};

export const SOUND_NAMES = Object.keys(RECIPES).sort((a, b) => (b === 'tap') - (a === 'tap'));

export function synthesizeInSteps(name, rate) {
  const [seconds, peak, build] = RECIPES[name];
  return render(rate, seconds, peak, build);
}

export function finish(steps) {
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}
