import * as THREE from 'three';
import { ATLAS_UV, CELL, VERTEX_COMMON } from './shared.js';
import { createQuadMaterial, createQuadMesh } from './quads.js';

const STRIDE = 20;
export const BURST_LIMITS = { low: 220, medium: 480, high: 900 };

const ATTRIBUTES = [
  ['aOrigin', 4, 0],
  ['aVelocity', 4, 4],
  ['aColor', 4, 8],
  ['aShape', 4, 12],
  ['aMotion', 4, 16]
];

const VERTEX = `
attribute vec4 aOrigin;
attribute vec4 aVelocity;
attribute vec4 aColor;
attribute vec4 aShape;
attribute vec4 aMotion;
varying vec2 vUv;
varying vec4 vColor;
varying float vGround;
${VERTEX_COMMON}
${ATLAS_UV}

void main() {
  float age = uTime - aOrigin.w;
  float life = age / max(aVelocity.w, 0.001);
  if (life < 0.0 || life >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float drag = max(aMotion.x, 0.001);
  float decay = exp(-drag * age);
  vec3 velocity = aVelocity.xyz * decay;
  velocity.y -= aMotion.y * age;
  vec3 center = aOrigin.xyz + aVelocity.xyz * (1.0 - decay) / drag;
  center.y -= 0.5 * aMotion.y * age * age;
  float cell = floor(aShape.z);
  float isFeather = step(abs(cell - ${CELL.feather}.0), 0.5) + step(abs(cell - ${CELL.petal}.0), 0.5);
  center.xz += isFeather * age * 0.9 * vec2(sin(age * 3.1 + aMotion.z), cos(age * 2.6 + aMotion.z * 1.7));
  float size = mix(aShape.x, aShape.y, 1.0 - (1.0 - life) * (1.0 - life));
  vec4 view = viewMatrix * vec4(center, 1.0);
  float depth = -view.z;
  vec2 corner = position.xy;
  corner.x *= mix(1.0, cos(age * aMotion.w * 1.6 + aMotion.z), isFeather);
  float angle = aMotion.z + aMotion.w * age;
  vec2 across = vec2(cos(angle), sin(angle));
  float along = size;
  if (aShape.w > 0.0) {
    vec3 heading = (viewMatrix * vec4(velocity, 0.0)).xyz;
    float planar = length(heading.xy);
    vec2 direction = planar > 0.001 ? heading.xy / planar : vec2(0.0, 1.0);
    across = vec2(direction.y, -direction.x);
    along = size + planar * aShape.w;
  }
  view.xy += across * corner.x * size + vec2(-across.y, across.x) * corner.y * along;
  gl_Position = projectionMatrix * view;
  vUv = atlasUv(position.xy, cell);
  vColor = aColor;
  vGround = 1.0;
  vFade = (1.0 - 2.0 * fract(aShape.z)) * smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.35, 1.0, life))
    * smoothstep(1.0, 5.0 + size * 1.5, depth) * fogVisibility(depth);
}
`;

export const KINDS = {
  flash: { cell: CELL.glow, life: [0.14, 0.18], size: [3, 8], glow: 2.6, solid: 0.55 },
  muzzle: { cell: CELL.star, life: [0.07, 0.1], size: [1.3, 2.6], glow: 2.2, solid: 0.5 },
  star: { cell: CELL.star, life: [0.14, 0.2], size: [7, 3], glow: 2.4, solid: 0.5 },
  ring: { cell: CELL.ring, life: [0.55, 0.65], size: [3, 27], glow: 0.9, solid: 0.9, strength: 0.55 },
  halo: { cell: CELL.ring, life: [0.42, 0.48], size: [1.5, 9], glow: 1.1, solid: 0.75 },
  spark: { cell: CELL.ember, life: [0.25, 0.65], size: [0.34, 0.1], glow: 2.2, drag: 2.6, gravity: 11, stretch: 0.035, solid: 0.8 },
  ember: { cell: CELL.ember, life: [0.4, 0.9], size: [0.26, 0.08], glow: 2, drag: 1.8, gravity: -1.5, solid: 0.8 },
  feather: { cell: CELL.feather, life: [1.2, 2.3], size: [1.8, 1.55], glow: 1, drag: 2.7, gravity: 2.1, spin: 3.2, solid: 1 },
  splinter: { cell: CELL.splinter, life: [0.7, 1.4], size: [1.35, 1.2], glow: 1, drag: 1.2, gravity: 15, spin: 11, solid: 1 },
  plank: { cell: CELL.splinter, life: [1, 1.8], size: [3.4, 3.1], glow: 1, drag: 0.9, gravity: 14, spin: 6, solid: 1 },
  petal: { cell: CELL.petal, life: [0.8, 1.5], size: [0.8, 0.65], glow: 1, drag: 2.4, gravity: 2.4, spin: 5, solid: 1 },
  fire: { cell: CELL.smoke, life: [0.35, 0.8], size: [2.6, 6.5], glow: 1.25, drag: 3.4, gravity: -3, spin: 1.2, solid: 0.85 },
  smoke: { cell: CELL.smoke, life: [1.2, 2.2], size: [3, 10], glow: 1, drag: 2.4, gravity: -2.4, spin: 0.5, solid: 1 },
  puff: { cell: CELL.smoke, life: [0.5, 0.9], size: [0.7, 2.4], glow: 1, drag: 2.2, gravity: -1.6, spin: 0.8, solid: 1, strength: 0.4 },
  mote: { cell: CELL.glow, life: [0.5, 1], size: [0.9, 0.2], glow: 1.7, drag: 2.2, gravity: -5, solid: 0.6 }
};

export function createBursts(clock, atlas, quality) {
  const capacity = BURST_LIMITS.high;
  const data = new Float32Array(capacity * STRIDE);
  for (let i = 0; i < capacity; i++) data[i * STRIDE + 3] = -1000;
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const material = createQuadMaterial(VERTEX, clock, atlas);
  const mesh = createQuadMesh(ATTRIBUTES, buffer, material, BURST_LIMITS[quality]);
  mesh.renderOrder = 12;
  mesh.visible = false;

  const range = { start: 0, count: 0 };
  let limit = BURST_LIMITS[quality];
  let cursor = 0;
  let dirtyFrom = capacity;
  let dirtyTo = 0;
  let aliveUntil = -1;
  buffer.onUpload(() => {
    dirtyFrom = capacity;
    dirtyTo = 0;
  });

  function emit(kind, x, y, z, vx, vy, vz, color, scale = 1, delay = 0) {
    const life = kind.life[0] + Math.random() * (kind.life[1] - kind.life[0]);
    const o = cursor * STRIDE;
    const birth = clock.value + delay;
    const spin = kind.spin || 0;
    data[o] = x;
    data[o + 1] = y;
    data[o + 2] = z;
    data[o + 3] = birth;
    data[o + 4] = vx;
    data[o + 5] = vy;
    data[o + 6] = vz;
    data[o + 7] = life;
    data[o + 8] = color[0] * kind.glow;
    data[o + 9] = color[1] * kind.glow;
    data[o + 10] = color[2] * kind.glow;
    data[o + 11] = 1 - (kind.solid || 0);
    data[o + 12] = kind.size[0] * scale;
    data[o + 13] = kind.size[1] * scale;
    data[o + 14] = kind.cell + (1 - (kind.strength ?? 1)) * 0.5;
    data[o + 15] = kind.stretch || 0;
    data[o + 16] = kind.drag || 0;
    data[o + 17] = kind.gravity || 0;
    data[o + 18] = Math.random() * Math.PI * 2;
    data[o + 19] = spin * (Math.random() * 2 - 1);
    dirtyFrom = Math.min(dirtyFrom, cursor);
    dirtyTo = Math.max(dirtyTo, cursor + 1);
    aliveUntil = Math.max(aliveUntil, birth + life);
    cursor = (cursor + 1) % limit;
  }

  return {
    mesh,
    emit,
    flush() {
      mesh.visible = clock.value < aliveUntil;
      if (dirtyTo <= dirtyFrom) return;
      range.start = dirtyFrom * STRIDE;
      range.count = (dirtyTo - dirtyFrom) * STRIDE;
      buffer.clearUpdateRanges();
      buffer.updateRanges.push(range);
      buffer.needsUpdate = true;
    },
    setQuality(level) {
      limit = BURST_LIMITS[level];
      cursor %= limit;
      mesh.geometry.instanceCount = limit;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}
