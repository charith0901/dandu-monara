import * as THREE from 'three';
import { VERTEX_COMMON } from './shared.js';

const STRIDE = 12;
const MAX_CRAFTS = 4;
const TRAIL_SECONDS = 0.85;
const JUMP_METRES = 25;
const WING_SPAN = 3.7;
const SETTINGS = {
  low: { points: 16, strands: 1 },
  medium: { points: 24, strands: 3 },
  high: { points: 34, strands: 3 }
};
const STRAND_OFFSETS = [0, -1, 1];

const ATTRIBUTES = [
  ['aHead', 4, 0],
  ['aHeadTangent', 4, 4],
  ['aHeadColor', 4, 8],
  ['aTail', 4, STRIDE],
  ['aTailTangent', 4, STRIDE + 4],
  ['aTailColor', 4, STRIDE + 8]
];

const VERTEX = `
attribute vec4 aHead;
attribute vec4 aHeadTangent;
attribute vec4 aHeadColor;
attribute vec4 aTail;
attribute vec4 aTailTangent;
attribute vec4 aTailColor;
varying vec3 vColor;
varying vec2 vRibbon;
${VERTEX_COMMON}

void main() {
  vec4 point = mix(aHead, aTail, position.x);
  vec4 tangent = mix(aHeadTangent, aTailTangent, position.x);
  vec4 color = mix(aHeadColor, aTailColor, position.x);
  float age = clamp((uTime - point.w) / ${TRAIL_SECONDS.toFixed(2)}, 0.0, 1.0);
  if (aHeadColor.a <= 0.0 || aTailColor.a <= 0.0 || uTime - aHead.w > ${TRAIL_SECONDS.toFixed(2)}) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 view = viewMatrix * vec4(point.xyz, 1.0);
  vec3 direction = normalize((viewMatrix * vec4(tangent.xyz, 0.0)).xyz);
  vec3 eye = normalize(view.xyz);
  vec3 side = cross(direction, eye);
  float facing = length(side);
  side = facing > 0.001 ? side / facing : vec3(1.0, 0.0, 0.0);
  float width = tangent.w * mix(1.0, 0.12, age) * (0.75 + 0.25 * smoothstep(0.0, 0.08, age));
  view.xyz += side * position.y * width;
  float depth = -view.z;
  gl_Position = projectionMatrix * view;
  vColor = color.rgb;
  vRibbon = vec2(position.y, age);
  vFade = color.a * pow(1.0 - age, 1.7) * mix(0.1, 1.0, facing)
    * smoothstep(5.0, 24.0, depth) * fogVisibility(depth);
}
`;

const FRAGMENT = `
varying vec3 vColor;
varying vec2 vRibbon;
varying float vFade;

void main() {
  float edge = 1.0 - abs(vRibbon.x);
  float body = edge * edge;
  float core = smoothstep(0.62, 1.0, edge) * (1.0 - smoothstep(0.0, 0.55, vRibbon.y));
  gl_FragColor = vec4(vColor * (0.55 + body) + vec3(1.0, 0.92, 0.75) * core * 0.9, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * body * vFade, 0.0);
}
`;

export function ribbonStats(level) {
  const { points, strands } = SETTINGS[level];
  return { segments: MAX_CRAFTS * strands * points, points, strands };
}

export function createRibbons(clock, colors, quality) {
  const most = SETTINGS.high.points * SETTINGS.high.strands * MAX_CRAFTS;
  const data = new Float32Array((most + 1) * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  ATTRIBUTES.forEach(([name, size, offset]) => {
    geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
  });

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: clock },
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  mesh.visible = false;

  const range = { start: 0, count: 0 };
  const crafts = Array.from({ length: MAX_CRAFTS }, () => ({ id: null, live: false, last: -10, sampled: -10, push: 0, x: 0, y: 0, z: 0 }));
  let points = 0;
  let strands = 0;
  let interval = 0;
  let changed = false;

  function configure(level) {
    points = SETTINGS[level].points;
    strands = SETTINGS[level].strands;
    interval = TRAIL_SECONDS / (points - 2);
    data.fill(0);
    crafts.forEach((craft) => {
      craft.id = null;
      craft.live = false;
      craft.last = -10;
    });
    geometry.instanceCount = MAX_CRAFTS * strands * points;
    changed = true;
  }

  function clear(index) {
    const start = index * strands * points * STRIDE;
    data.fill(0, start, start + strands * points * STRIDE);
  }

  function find(id) {
    let free = -1;
    for (let i = 0; i < MAX_CRAFTS; i++) {
      if (crafts[i].id === id) return i;
      if (free < 0 && !crafts[i].live && clock.value - crafts[i].last > TRAIL_SECONDS) free = i;
    }
    if (free < 0) free = crafts.findIndex((craft) => !craft.live);
    if (free >= 0) {
      crafts[free].id = id;
      crafts[free].live = false;
    }
    return free;
  }

  function write(o, x, y, z, tx, ty, tz, width, color, strength) {
    data[o] = x;
    data[o + 1] = y;
    data[o + 2] = z;
    data[o + 3] = clock.value;
    data[o + 4] = tx;
    data[o + 5] = ty;
    data[o + 6] = tz;
    data[o + 7] = width;
    data[o + 8] = color[0];
    data[o + 9] = color[1];
    data[o + 10] = color[2];
    data[o + 11] = strength;
  }

  configure(quality);

  return {
    mesh,
    push(id, slot, p, q, speed, boost) {
      const index = find(id);
      if (index < 0) return;
      const craft = crafts[index];
      const jump = Math.hypot(p[0] - craft.x, p[1] - craft.y, p[2] - craft.z);
      const fresh = !craft.live || jump > JUMP_METRES;
      if (fresh) clear(index);
      const shift = fresh || clock.value - craft.sampled >= interval;
      const [qx, qy, qz, qw] = q;
      const rx = 1 - 2 * (qy * qy + qz * qz);
      const ry = 2 * (qx * qy + qw * qz);
      const rz = 2 * (qx * qz - qw * qy);
      const bx = 2 * (qx * qz + qw * qy);
      const by = 2 * (qy * qz - qw * qx);
      const bz = 1 - 2 * (qx * qx + qy * qy);
      craft.push = fresh ? boost : craft.push + (boost - craft.push) * (1 - Math.exp(-7 * Math.min(0.1, clock.value - craft.last)));
      const push = craft.push;
      const pace = Math.min(1.4, Math.max(0.3, speed / 60));
      const color = colors[slot % colors.length];
      for (let s = 0; s < strands; s++) {
        const start = (index * strands + s) * points * STRIDE;
        if (shift) data.copyWithin(start + STRIDE, start, start + (points - 1) * STRIDE);
        const reach = STRAND_OFFSETS[s] * WING_SPAN;
        const width = s === 0 ? 0.62 + 0.5 * push : 0.13 + 0.07 * push;
        const strength = s === 0 ? (0.75 + 0.75 * push) * pace : (0.22 + 0.75 * push) * pace;
        const lead = s === 0 ? 0 : -1.4;
        write(start, p[0] + rx * reach + bx * lead, p[1] + ry * reach + by * lead, p[2] + rz * reach + bz * lead,
          bx, by, bz, width, color, strength);
        if (fresh) data.copyWithin(start + STRIDE, start, start + STRIDE);
        data[start + (points - 1) * STRIDE + 11] = 0;
      }
      if (shift) craft.sampled = clock.value;
      craft.live = true;
      craft.last = clock.value;
      craft.x = p[0];
      craft.y = p[1];
      craft.z = p[2];
      changed = true;
    },
    stop(id) {
      for (let i = 0; i < MAX_CRAFTS; i++) {
        if (crafts[i].id === id) {
          crafts[i].live = false;
        }
      }
    },
    flush() {
      let visible = false;
      for (let i = 0; i < MAX_CRAFTS; i++) {
        visible = visible || clock.value - crafts[i].last < TRAIL_SECONDS;
      }
      mesh.visible = visible;
      if (!changed) return;
      changed = false;
      range.start = 0;
      range.count = (MAX_CRAFTS * strands * points + 1) * STRIDE;
      buffer.clearUpdateRanges();
      buffer.updateRanges.push(range);
      buffer.needsUpdate = true;
    },
    setQuality: configure,
    dispose() {
      geometry.dispose();
      material.dispose();
    }
  };
}
