import {
  AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial, UniformsLib, UniformsUtils
} from 'three';
import { halfWidth, pointOnPath } from '../shared/canyon.js';
import { SKY_GLSL, SUN_DIRECTION, skyPainting, vec } from './atmosphere.js';
import { ARCHES, PILLARS, WATERFALLS } from './layout.js';
import { gatherProbes, meshProbes, sightTarget } from './sightline.js';
import { createWaterTexture } from './textures.js';

const TAU = Math.PI * 2;
const COLUMNS = 480;
const ROWS = 10;

export function createWater() {
  const texture = createWaterTexture();
  const clock = { value: 0 };
  const group = new Group();
  const position = [];
  const uv = [];
  const flow = [];
  const indices = [];
  let arc = 0;
  let last = pointOnPath(0, 0, 0);
  for (let i = 0; i <= COLUMNS; i++) {
    const angle = (i / COLUMNS) * TAU;
    const half = halfWidth(angle) * 1.04;
    const centre = pointOnPath(angle, 0, 0);
    arc += Math.hypot(centre.x - last.x, centre.z - last.z);
    last = centre;
    for (let j = 0; j <= ROWS; j++) {
      const t = (j / ROWS) * 2 - 1;
      const p = pointOnPath(angle, t * half, 0);
      position.push(p.x, 0, p.z);
      uv.push(arc, t);
      flow.push(centre.tangent.x, centre.tangent.z);
      if (i < COLUMNS && j < ROWS) {
        const a = i * (ROWS + 1) + j;
        const b = a + ROWS + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('flow', new Float32BufferAttribute(flow, 2));
  geometry.setIndex(indices.concat(indices));
  const river = new ShaderMaterial({
    fog: true,
    side: DoubleSide,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ripple: { value: texture }, painting: skyPainting, time: clock },
    vertexShader: `
      attribute vec2 flow;
      varying vec2 vRiver;
      varying vec2 vFlow;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vRiver = uv;
        vFlow = flow;
        vWorld = position;
        vec4 mvPosition = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D ripple;
      uniform float time;
      varying vec2 vRiver;
      varying vec2 vFlow;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      ${SKY_GLSL}
      void main() {
        vec2 st = vec2(vRiver.x, vRiver.y * 52.0);
        vec4 a = texture2D(ripple, st * vec2(0.022, 0.034) - vec2(time * 0.075, 0.0));
        vec4 b = texture2D(ripple, st * vec2(0.061, 0.083) - vec2(time * 0.13, time * 0.012));
        float far = clamp(length(cameraPosition - vWorld) / 240.0, 0.0, 1.0);
        vec2 slope = (a.xy - 0.5) * 0.20 + (b.xy - 0.5) * 0.15 * (1.0 - far);
        vec3 n = normalize(vec3(slope.x * vFlow.x - slope.y * vFlow.y, 1.0, slope.x * vFlow.y + slope.y * vFlow.x));
        vec3 v = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(v, n), 0.0), 3.2);
        vec3 r = reflect(-v, n);
        r.y = max(abs(r.y), 0.04);
        vec3 sun = ${vec(SUN_DIRECTION)};
        vec3 rg = reflect(-v, normalize(vec3(n.x * 3.0, 1.0, n.z * 3.0)));
        float spark = pow(max(dot(rg, sun), 0.0), 220.0);
        float edge = abs(vRiver.y);
        float shore = smoothstep(0.36, 0.68, edge);
        vec3 deep = mix(vec3(0.012, 0.100, 0.092), vec3(0.085, 0.180, 0.090), shore);
        deep *= 0.80 + 0.45 * smoothstep(0.35, 0.7, a.a);
        vec3 color = mix(deep, dmSky(normalize(r)) * vec3(0.98, 0.88, 0.80), clamp(0.06 + 0.94 * fresnel, 0.0, 0.94));
        color += vec3(2.8, 1.8, 0.8) * spark;
        vec4 fine = texture2D(ripple, st * vec2(0.10, 0.19) - vec2(time * 0.17, time * 0.03));
        float glint = smoothstep(0.74, 0.82, fine.a) * smoothstep(0.55, 0.70, b.a) * (1.0 - far);
        color += vec3(1.5, 1.1, 0.7) * glint * 0.7;
        float swash = 0.012 * sin(time * 0.9 + vRiver.x * 0.21) + (b.a - 0.5) * 0.09;
        float line = edge - 0.668 + swash;
        float foam = smoothstep(0.026, 0.0, abs(line)) * smoothstep(0.38, 0.62, fine.a * 0.5 + b.a * 0.55);
        foam += smoothstep(0.012, 0.0, abs(line + 0.05)) * smoothstep(0.52, 0.70, b.a) * 0.6;
        color = mix(color, vec3(0.98, 0.80, 0.64), clamp(foam, 0.0, 1.0) * 0.7);
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }
    `
  });
  const surface = new Mesh(geometry, river);
  surface.renderOrder = 1;
  surface.name = 'river';
  surface.frustumCulled = false;
  group.add(surface);

  const REACHES = 40;
  const perReach = indices.length / REACHES;
  const reaches = Array.from({ length: REACHES }, (unused, k) => {
    const points = [];
    for (let i = (k * COLUMNS) / REACHES; i <= ((k + 1) * COLUMNS) / REACHES; i++) {
      for (let j = 0; j <= ROWS; j++) {
        const o = (i * (ROWS + 1) + j) * 3;
        points.push([position[o], 0, position[o + 2], 9]);
      }
    }
    return sightTarget(gatherProbes(points, 24));
  });
  const shown = new Uint8Array(REACHES);

  function trimRiver(sightline) {
    let gapStart = 0;
    let gap = 0;
    for (let k = 0; k < REACHES; k++) shown[k] = sightline.seesAny(reaches[k]) ? 1 : 0;
    for (let k = 0, run = 0; k < REACHES * 2; k++) {
      run = shown[k % REACHES] ? 0 : run + 1;
      if (run > gap) {
        gap = Math.min(run, REACHES);
        gapStart = k - run + 1;
      }
    }
    surface.visible = gap < REACHES;
    const start = gap ? (gapStart + gap) % REACHES : 0;
    geometry.setDrawRange(start * perReach, (REACHES - gap) * perReach);
  }

  const fallMaterial = new ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ripple: { value: texture }, time: clock },
    vertexShader: `
      varying vec2 vUv;
      varying float vHeight;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vHeight = position.y;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D ripple;
      uniform float time;
      varying vec2 vUv;
      varying float vHeight;
      #include <fog_pars_fragment>
      void main() {
        float a = texture2D(ripple, vec2(vUv.x * 0.115, vHeight * 0.0075 + time * 0.21)).a;
        float b = texture2D(ripple, vec2(vUv.x * 0.31 + 0.3, vHeight * 0.019 + time * 0.42)).a;
        float strand = a * 0.62 + b * 0.5;
        float side = 1.0 - abs(vUv.y);
        float body = smoothstep(0.0, 0.42, side + (a - 0.5) * 0.7);
        float white = smoothstep(0.42, 0.8, strand);
        float foot = exp(-vHeight * 0.085);
        vec3 color = mix(vec3(0.44, 0.36, 0.28), vec3(1.05, 0.90, 0.72), white);
        color += vec3(0.30, 0.22, 0.14) * foot * (0.4 + white);
        float alpha = body * clamp(0.30 + white * 0.8 + foot * 0.5, 0.0, 1.0) * smoothstep(-0.2, 2.6, vHeight + white * 1.2);
        gl_FragColor = vec4(color, alpha);
        #include <fog_fragment>
      }
    `
  });

  const poolMaterial = new ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ripple: { value: texture }, time: clock },
    vertexShader: `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D ripple;
      uniform float time;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        float d = length(vUv);
        float a = texture2D(ripple, vUv * 0.55 - normalize(vUv + 0.001) * fract(time * 0.12)).a;
        float b = texture2D(ripple, vUv * 1.1 + vec2(time * 0.05, 0.0)).a;
        float rings = 0.5 + 0.5 * sin(d * 34.0 - time * 5.0 + a * 7.0);
        float fade = smoothstep(1.0, 0.1, d);
        float foam = fade * fade * (smoothstep(0.35, 0.8, b + 0.35 * (1.0 - d)) + rings * 0.35);
        float haze = 1.0 - dmFogAmount();
        gl_FragColor = vec4(vec3(0.72, 0.56, 0.42) * foam * haze, 1.0);
      }
    `
  });

  const corners = [];
  const cornerUvs = [];
  const cornerFaces = [];
  function splash(x, z, radius) {
    const base = corners.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      corners.push(x + a * radius, 0.22, z + b * radius);
      cornerUvs.push(a, b);
    }
    cornerFaces.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  for (const fall of WATERFALLS) {
    const [x, , z] = fall.p;
    const [ix, , iz] = fall.inward;
    const tx = -iz;
    const tz = ix;
    const across = 8;
    const steps = 12;
    const points = [];
    const coords = [];
    const faces = [];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const y = t * fall.height;
      const flare = 1 + 0.35 * (1 - t) * (1 - t);
      const lean = -Math.max(0, t - 0.86) * 60 - 1.2 * t;
      for (let i = 0; i <= across; i++) {
        const s = (i / across) * 2 - 1;
        const w = s * fall.width * 0.5 * flare;
        const bulge = lean + 1.7 * (1 - s * s);
        points.push(x + tx * w + ix * bulge, y - 0.2, z + tz * w + iz * bulge);
        coords.push(w, s);
        if (i < across && j < steps) {
          const a = j * (across + 1) + i;
          faces.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
        }
      }
    }
    const sheet = new BufferGeometry();
    sheet.setAttribute('position', new Float32BufferAttribute(points, 3));
    sheet.setAttribute('uv', new Float32BufferAttribute(coords, 2));
    sheet.setIndex(faces);
    sheet.computeBoundingSphere();
    const mesh = new Mesh(sheet, fallMaterial);
    mesh.name = 'waterfall';
    mesh.userData.near = true;
    mesh.userData.probes = meshProbes(sheet, mesh.matrix);
    mesh.renderOrder = 6;
    group.add(mesh);

    splash(x + ix * 4, z + iz * 4, fall.width * 1.25);
  }

  for (const pillar of PILLARS) splash(pillar.x, pillar.z, pillar.radius * 1.75);
  for (const arch of ARCHES) {
    for (const side of [-1, 1]) splash(arch.x + arch.outward.x * arch.radius * side, arch.z + arch.outward.z * arch.radius * side, 8.5);
  }
  const discs = new BufferGeometry();
  discs.setAttribute('position', new Float32BufferAttribute(corners, 3));
  discs.setAttribute('uv', new Float32BufferAttribute(cornerUvs, 2));
  discs.setIndex(cornerFaces);
  const pools = new Mesh(discs, poolMaterial);
  pools.name = 'pools';
  pools.renderOrder = 5;
  pools.frustumCulled = false;
  group.add(pools);

  return {
    group,
    trimRiver,
    update(time) {
      clock.value = time;
    }
  };
}
