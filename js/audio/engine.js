import { BOOST_SPEED, CRUISE_SPEED } from '../shared/constants.js';
import { clamp01, createNoise } from './synth.js';

const GLIDE = 0.09;

function noiseBuffer(context) {
  const length = context.sampleRate * 2;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  const noise = createNoise(2024);
  for (let i = 0; i < length; i++) samples[i] = noise();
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

  const level = context.createGain();
  level.gain.value = 0;
  level.connect(output);
  const throb = context.createGain();
  throb.gain.value = 0.8;
  throb.connect(level);
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 2.2;
  tone.frequency.value = 500;
  tone.connect(throb);

  const lower = oscillator('sawtooth', 0.34, tone);
  const upper = oscillator('sawtooth', 0.26, tone);
  const body = oscillator('triangle', 0.5, tone);
  const whine = oscillator('sine', 0.045, throb);
  const pulse = oscillator('sine', 0.2, throb.gain);

  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context);
  source.loop = true;
  const wind = context.createBiquadFilter();
  wind.type = 'bandpass';
  wind.Q.value = 0.6;
  wind.frequency.value = 500;
  const windLevel = context.createGain();
  windLevel.gain.value = 0;
  source.connect(wind).connect(windLevel).connect(output);
  source.start();

  const steer = (param, value, glide = GLIDE) => param.setTargetAtTime(value, context.currentTime, glide);

  return {
    update(active, speed, boost) {
      const pace = Math.max(0, speed) / CRUISE_SPEED;
      const drive = clamp01((speed - CRUISE_SPEED) / (BOOST_SPEED - CRUISE_SPEED));
      const pitch = 34 + 44 * pace;
      steer(lower.frequency, pitch);
      steer(upper.frequency, pitch * 1.507);
      steer(body.frequency, pitch * 2);
      steer(whine.frequency, pitch * 11.03);
      steer(pulse.frequency, 7 + 9 * pace);
      steer(tone.frequency, 330 + 330 * pace + 650 * boost);
      steer(level.gain, active ? 0.17 + 0.05 * drive + 0.05 * boost : 0, 0.14);
      steer(wind.frequency, 320 + 430 * pace);
      steer(windLevel.gain, active ? 0.05 + 0.06 * Math.min(2, pace * pace) * 0.6 + 0.05 * drive : 0, 0.2);
    }
  };
}
