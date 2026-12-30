import { BOOST_SPEED, CRUISE_SPEED } from '../shared/constants.js';
import { clamp01, createNoise } from './synth.js';

const GLIDE = 0.09;
const TAU = Math.PI * 2;
const KNOCKS = [
  [0, 410, 0.9], [0.13, 560, 0.4], [0.25, 340, 0.7], [0.5, 430, 0.85], [0.62, 590, 0.35], [0.76, 330, 0.75], [0.9, 520, 0.3]
];

function noiseBuffer(context) {
  const length = context.sampleRate * 2;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  const noise = createNoise(2024);
  for (let i = 0; i < length; i++) samples[i] = noise();
  return buffer;
}

function clatterBuffer(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, rate, rate);
  const samples = buffer.getChannelData(0);
  const noise = createNoise(311);
  KNOCKS.forEach(([start, pitch, force]) => {
    const from = Math.round(start * rate);
    const length = Math.round(rate * 0.09);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const strike = Math.min(1, t / 0.002) * Math.min(1, (length - i) / (rate * 0.01));
      const wood = Math.sin(TAU * pitch * t) * Math.exp(-t / 0.016) + 0.5 * Math.sin(TAU * pitch * 2.71 * t) * Math.exp(-t / 0.007);
      samples[(from + i) % rate] += (wood + noise() * 0.25 * Math.exp(-t / 0.004)) * strike * force;
    }
  });
  return buffer;
}

export function createEngine(context, output) {
  const oscillator = (type, level, target) => {
    const node = context.createOscillator();
    const gain = context.createGain();
    node.type = type;
    gain.gain.value = level;
    node.connect(gain).connect(target);
    node.start();
    return node;
  };
  const loop = (buffer, target) => {
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.connect(target);
    node.start();
    return node;
  };
  const filter = (type, frequency, resonance, target) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = resonance;
    node.connect(target);
    return node;
  };
  const gain = (value, target) => {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(target);
    return node;
  };

  const level = gain(0, output);
  const beat = gain(0.72, level);
  const tone = filter('lowpass', 420, 1.1, beat);
  const reed = oscillator('sawtooth', 0.16, tone);
  const body = oscillator('triangle', 0.6, tone);
  const hum = oscillator('triangle', 0.3, tone);
  const pulse = oscillator('sine', 0.28, beat.gain);

  const noise = noiseBuffer(context);
  const roarLevel = gain(0.5, beat);
  const roar = filter('bandpass', 260, 0.9, roarLevel);
  loop(noise, roar);
  const clatterLevel = gain(0.3, level);
  const clatter = loop(clatterBuffer(context), clatterLevel);

  const windLevel = gain(0, output);
  const wind = filter('bandpass', 500, 0.6, windLevel);
  loop(noise, wind);

  const steer = (param, value, glide = GLIDE) => param.setTargetAtTime(value, context.currentTime, glide);

  return {
    update(active, speed, boost, windOnly) {
      const pace = Math.max(0, speed) / CRUISE_SPEED;
      const drive = clamp01((speed - CRUISE_SPEED) / (BOOST_SPEED - CRUISE_SPEED));
      const pitch = 30 + 40 * pace;
      steer(reed.frequency, pitch);
      steer(body.frequency, pitch * 2);
      steer(hum.frequency, pitch * 3.01);
      steer(pulse.frequency, 2.6 + 3.4 * pace);
      steer(tone.frequency, 260 + 240 * pace + 380 * boost);
      steer(roar.frequency, 150 + 170 * pace + 320 * boost);
      steer(roarLevel.gain, 0.45 + 0.75 * boost);
      steer(clatter.playbackRate, 0.6 + 0.5 * pace);
      steer(level.gain, active && !windOnly ? 0.2 + 0.05 * drive + 0.04 * boost : 0, 0.14);
      steer(wind.frequency, 320 + 430 * pace);
      steer(windLevel.gain, active ? 0.05 + 0.036 * Math.min(2, pace * pace) + 0.05 * drive : 0, 0.2);
    }
  };
}
