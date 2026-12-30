const TAU = Math.PI * 2;

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const sweep = (from, to, t) => from * Math.pow(to / from, clamp01(t));

export function createNoise(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2147483648 - 1;
  };
}

export function createOscillator(rate, shape = Math.sin) {
  let phase = 0;
  return (frequency, offset = 0) => {
    phase = (phase + (TAU * frequency) / rate) % TAU;
    return shape(phase + offset);
  };
}

export function createFilter(rate) {
  let low = 0;
  let band = 0;
  const output = { low: 0, band: 0, high: 0 };
  return (input, frequency, resonance = 0.7) => {
    const g = Math.tan((Math.PI * Math.min(frequency, rate * 0.45)) / rate);
    const k = 1 / resonance;
    const a = 1 / (1 + g * (g + k));
    const v1 = a * (band + g * (input - low));
    const v2 = low + g * v1;
    band = 2 * v1 - band;
    low = 2 * v2 - low;
    output.low = v2;
    output.band = v1;
    output.high = input - k * v1 - v2;
    return output;
  };
}

export function envelope(t, attack, decay) {
  return t < attack ? t / attack : Math.exp(-(t - attack) / decay);
}

export function* render(rate, seconds, peak, build) {
  const length = Math.ceil(seconds * rate);
  const samples = new Float32Array(length);
  const sample = build(rate);
  let mean = 0;
  for (let i = 0; i < length; i++) {
    samples[i] = sample(i / rate);
    mean += samples[i] / length;
    if (i % 2048 === 2047) yield;
  }
  const fadeIn = Math.round(rate * 0.0015);
  const fadeOut = Math.round(rate * Math.min(0.03, seconds * 0.25));
  let loudest = 0;
  for (let i = 0; i < length; i++) {
    const start = i < fadeIn ? i / fadeIn : 1;
    const left = length - 1 - i;
    const end = left < fadeOut ? left / fadeOut : 1;
    samples[i] = (samples[i] - mean) * start * end;
    loudest = Math.max(loudest, Math.abs(samples[i]));
  }
  if (loudest > 0) {
    const scale = peak / loudest;
    for (let i = 0; i < length; i++) samples[i] *= scale;
  }
  return samples;
}
