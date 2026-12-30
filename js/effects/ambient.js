import * as THREE from 'three';
import { locate, pointOnPath } from '../shared/canyon.js';
import { ATLAS_UV, CELL, VERTEX_COMMON } from './shared.js';
import { createQuadMaterial, createQuadMesh } from './quads.js';

const STRIDE = 16;
const SHARE = { low: 0.3, medium: 0.6, high: 1 };
const PER_FALL = { mist: 16, spray: 36 };
const PER_ZONE = { dust: 26, petal: 12, bird: 5 };
const MIST = 0;
const SPRAY = 1;
const DUST = 2;
const PETAL = 3;
const BIRD = 4;
const BLOSSOMS = [[0.95, 0.88, 0.72], [0.9, 0.42, 0.4], [0.93, 0.74, 0.34]];

const ATTRIBUTES = [
  ['aBase', 4, 0],
  ['aDrift', 4, 4],
  ['aTint', 4, 8],
  ['aLoop', 4, 12]
];

const VERTEX = `
attribute vec4 aBase;
attribute vec4 aDrift;
attribute vec4 aTint;
attribute vec4 aLoop;
varying vec2 vUv;
varying vec4 vColor;
varying float vGround;
${VERTEX_COMMON}
${ATLAS_UV}

void main() {
  float kind = aLoop.x;
  float seed = aLoop.y;
  float cycle = fract(uTime * aLoop.z + seed);
  float reach = kind < 1.5 ? 300.0 : kind < 3.5 ? 150.0 : 380.0;
  vec3 center = aBase.xyz;
  float size = aBase.w;
  float alpha = aTint.a;
  float cell = ${CELL.mist}.0;
  float solid = 1.0;
  float angle = seed * 40.0;
  vec2 squash = vec2(1.0);
  if (kind < 0.5) {
    center += aDrift.xyz * cycle;
    size *= 0.55 + 0.75 * cycle;
    alpha *= smoothstep(0.0, 0.2, cycle) * (1.0 - smoothstep(0.35, 1.0, cycle));
    angle += (cycle - 0.5) * 0.7;
  } else if (kind < 1.5) {
    center += aDrift.xyz * vec3(cycle, cycle * cycle, cycle);
    alpha *= smoothstep(0.0, 0.1, cycle) * (1.0 - smoothstep(0.8, 1.0, cycle));
    cell = ${CELL.glow}.0;
    solid = 0.8;
    angle = 0.0;
    squash.y = 3.2;
  } else if (kind < 2.5) {
    float t = uTime * aLoop.w + seed * 80.0;
    center += aDrift.xyz * vec3(sin(t) + 0.4 * sin(t * 2.3), 0.6 * sin(t * 1.4 + seed * 9.0), cos(t * 0.8) + 0.4 * cos(t * 1.9));
    alpha *= 0.35 + 0.65 * abs(sin(uTime * (0.7 + seed) + seed * 60.0));
    cell = ${CELL.ember}.0;
    solid = 0.55;
  } else if (kind < 3.5) {
    float t = uTime * aLoop.w + seed * 80.0;
    center += aDrift.xyz * (cycle - 0.5) + vec3(sin(t * 1.7), 0.3 * sin(t * 3.1), cos(t * 1.3)) * 1.1;
    alpha *= smoothstep(0.0, 0.12, cycle) * (1.0 - smoothstep(0.86, 1.0, cycle));
    cell = ${CELL.petal}.0;
    angle += sin(t * 2.0) * 1.4;
    squash.x = 0.25 + 0.75 * abs(cos(t * 2.6));
  } else {
    float t = uTime * aLoop.z + seed * 6.2832;
    center += vec3(cos(t), 0.0, sin(t)) * aDrift.x;
    center.y += sin(t * 2.0 + seed * 20.0) * aDrift.y;
    vec3 heading = (viewMatrix * vec4(-sin(t), 0.0, cos(t), 0.0)).xyz * sign(aLoop.z);
    float beat = uTime * aLoop.w + seed * 50.0;
    float glide = smoothstep(-0.2, 0.5, sin(uTime * 0.5 + seed * 30.0));
    cell = ${CELL.bird}.0;
    squash = vec2(mix(0.45, 1.0, abs(heading.z)), mix(0.65, 0.35 + 1.05 * sin(beat), glide));
    angle = -heading.x * 0.35;
  }
  vec4 view = viewMatrix * vec4(center, 1.0);
  float depth = -view.z;
  if (depth < 0.5 || depth > reach) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (kind > 0.5 && kind < 2.5) {
    float least = depth * 0.0045;
    alpha *= min(1.0, size / least);
    size = max(size, least);
  }
  float s = sin(angle);
  float c = cos(angle);
  vec2 corner = position.xy * squash * size;
  vec2 turned = vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
  float worldY = center.y + turned.y * viewMatrix[1][1];
  view.xy += turned;
  gl_Position = projectionMatrix * view;
  vUv = atlasUv(position.xy, cell);
  vColor = vec4(aTint.rgb, 1.0 - solid);
  vGround = kind < 0.5 ? worldY / 3.0 : 1.0;
  float clearance = kind < 0.5 ? 34.0 : kind < 2.5 ? 5.0 : 9.0;
  vFade = alpha * smoothstep(kind < 0.5 ? 8.0 : 1.0, clearance, depth)
    * (1.0 - smoothstep(reach * 0.75, reach, depth)) * fogVisibility(depth);
}
`;

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function addFall(items, fall, random) {
  const [x, y, z] = fall.p;
  const spot = locate(x, z);
  const path = pointOnPath(spot.angle, 0, 0);
  const side = spot.lateral > 0 ? -1 : 1;
  const tx = path.tangent.x;
  const tz = path.tangent.z;
  const nx = path.outward.x * side;
  const nz = path.outward.z * side;
  for (let i = 0; i < PER_FALL.mist; i++) {
    const across = (random() - 0.5) * fall.width * 1.3;
    const size = 7 + random() * 7;
    const push = 6 + random() * 12;
    const slide = (random() - 0.5) * 9;
    items.push({
      rank: (i + random()) / PER_FALL.mist,
      values: [
        x + tx * across + nx * 1.5, y + size * 0.25 + random() * 3, z + tz * across + nz * 1.5, size,
        nx * push + tx * slide, 2.5 + random() * 8, nz * push + tz * slide, 0,
        0.98, 0.84, 0.68, 0.5,
        MIST, random(), 0.09 + random() * 0.08, 0
      ]
    });
  }
  const fallSeconds = Math.max(0.8, Math.sqrt((2 * fall.height) / 16));
  for (let i = 0; i < PER_FALL.spray; i++) {
    const across = (random() - 0.5) * fall.width * 1.08;
    const push = 1.5 + random() * 5;
    items.push({
      rank: (i + random()) / PER_FALL.spray,
      values: [
        x + tx * across + nx, y + fall.height, z + tz * across + nz, 0.18 + random() * 0.2,
        nx * push, -fall.height, nz * push, 0,
        1.0, 0.93, 0.82, 0.7,
        SPRAY, random(), (0.85 + random() * 0.3) / fallSeconds, 0
      ]
    });
  }
}

function addZone(items, p, random) {
  const scatter = (count, build) => {
    for (let i = 0; i < count; i++) items.push({ rank: (i + random()) / count, values: build(i) });
  };
  const around = (radius, base, spread) => {
    const angle = random() * Math.PI * 2;
    const distance = radius * Math.sqrt(random());
    return [p[0] + Math.cos(angle) * distance, Math.max(1.5, base + (random() - 0.4) * spread), p[2] + Math.sin(angle) * distance];
  };
  scatter(PER_ZONE.dust, () => {
    const wander = 1.2 + random() * 2.4;
    return [
      ...around(18, p[1] + 3, 16), 0.22 + random() * 0.2,
      wander, wander, wander, 0,
      1.5, 1.02, 0.36, 0.9,
      DUST, random(), 0, 0.25 + random() * 0.45
    ];
  });
  scatter(PER_ZONE.petal, () => {
    const blossom = BLOSSOMS[Math.floor(random() * BLOSSOMS.length)];
    return [
      ...around(17, p[1] + 8, 12), 0.8 + random() * 0.45,
      (random() - 0.5) * 14, -14 - random() * 8, (random() - 0.5) * 14, 0,
      ...blossom, 1,
      PETAL, random(), 0.05 + random() * 0.04, 0.5 + random() * 0.6
    ];
  });
  const spot = locate(p[0], p[2]);
  const nest = pointOnPath(spot.angle, spot.lateral * 0.35, 0);
  const way = random() < 0.5 ? -1 : 1;
  const egret = random() < 0.4;
  scatter(PER_ZONE.bird, () => [
    nest.x + (random() - 0.5) * 12, 58 + random() * 34, nest.z + (random() - 0.5) * 12, 4.6 + random() * 2,
    11 + random() * 13, 1.5 + random() * 2, 0, 0,
    ...(egret ? [0.92, 0.86, 0.74] : [0.09, 0.045, 0.025]), 1,
    BIRD, random(), way * (0.35 + random() * 0.2), 9 + random() * 5
  ]);
}

export function createAmbient(clock, atlas, quality, waterfalls, fireflyZones) {
  const random = seededRandom(7919);
  const items = [];
  waterfalls.forEach((fall) => addFall(items, fall, random));
  fireflyZones.forEach((p) => addZone(items, p, random));
  items.sort((a, b) => a.rank - b.rank);

  const data = new Float32Array(Math.max(1, items.length) * STRIDE);
  items.forEach((item, i) => data.set(item.values, i * STRIDE));
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  const material = createQuadMaterial(VERTEX, clock, atlas);
  const count = (level) => Math.ceil(items.length * SHARE[level]);
  const mesh = createQuadMesh(ATTRIBUTES, buffer, material, count(quality));
  mesh.renderOrder = 10;
  mesh.visible = items.length > 0;

  return {
    mesh,
    setQuality(level) {
      mesh.geometry.instanceCount = count(level);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}
