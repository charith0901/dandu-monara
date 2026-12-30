import {
  AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial, UniformsLib, UniformsUtils
} from 'three';
import { halfWidth, pointOnPath } from '../shared/canyon.js';
import { MOON_DIRECTION } from './atmosphere.js';
import { WATERFALLS } from './layout.js';
import { createWaterTexture } from './textures.js';
import { chunkOf } from './terrain.js';

const TAU = Math.PI * 2;
const COLUMNS = 480;
const ROWS = 10;

export function createWater(field) {
  const texture = createWaterTexture();
  const clock = { value: 0 };
  const group = new Group();
  const position = [];
  const uv = [];
  const glow = [];
  const flow = [];
  const indices = [];
  const sample = [0, 0, 0];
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
      field.sample(chunkOf(angle), p.x, 2, p.z, sample);
      glow.push(sample[0], sample[1], sample[2]);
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
  geometry.setAttribute('glow', new Float32BufferAttribute(glow, 3));
  geometry.setAttribute('flow', new Float32BufferAttribute(flow, 2));
  geometry.setIndex(indices);
  const river = new ShaderMaterial({
    fog: true,
    side: DoubleSide,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ripple: { value: texture }, time: clock },
    vertexShader: `
      attribute vec3 glow;
      attribute vec2 flow;
      varying vec3 vGlow;
      varying vec2 vRiver;
      varying vec2 vFlow;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vGlow = glow;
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
      varying vec3 vGlow;
      varying vec2 vRiver;
      varying vec2 vFlow;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      void main() {
        vec2 st = vec2(vRiver.x, vRiver.y * 52.0);
        vec4 a = texture2D(ripple, st * vec2(0.022, 0.034) - vec2(time * 0.075, 0.0));
        vec4 b = texture2D(ripple, st * vec2(0.061, 0.083) - vec2(time * 0.13, time * 0.012));
        vec2 slope = (a.xy + b.xy - 1.0) * 0.36;
        vec3 n = normalize(vec3(slope.x * vFlow.x - slope.y * vFlow.y, 1.0, slope.x * vFlow.y + slope.y * vFlow.x));
        vec3 v = normalize(cameraPosition - vWorld);
        float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(v, n), 0.0), 4.0);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 moon = vec3(${MOON_DIRECTION.x.toFixed(4)}, ${MOON_DIRECTION.y.toFixed(4)}, ${MOON_DIRECTION.z.toFixed(4)});
        vec3 glint = normalize(vec3(n.x * 2.6, 1.0, n.z * 2.6));
        vec3 rg = reflect(-v, glint);
        float spark = pow(max(dot(rg, moon), 0.0), 420.0);
        vec3 color = vec3(0.002, 0.018, 0.024);
        color = mix(color, min(dmAir(r), vec3(0.10, 0.17, 0.22)) * 0.9, fresnel);
        color += vec3(0.75, 0.95, 1.1) * spark * 1.5;
        float broken = 0.35 + 1.5 * smoothstep(0.35, 0.75, b.a);
        color += vGlow * broken * (0.10 + 0.55 * fresnel);
        float current = smoothstep(0.60, 0.78, a.a) * smoothstep(0.45, 0.72, b.a);
        float shore = smoothstep(0.42, 0.80, abs(vRiver.y) + (a.a - 0.5) * 0.25);
        color += vec3(0.02, 0.42, 0.40) * current * (0.35 + shore * 1.1);
        color += vec3(0.05, 0.22, 0.22) * shore * smoothstep(0.42, 0.75, b.a);
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }
    `
  });
  const surface = new Mesh(geometry, river);
  surface.name = 'river';
  surface.frustumCulled = false;
  group.add(surface);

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
        vec3 color = mix(vec3(0.015, 0.17, 0.22), vec3(0.50, 0.92, 0.98), white * 0.85);
        color += vec3(0.10, 0.62, 0.60) * foot * (0.4 + white);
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
        gl_FragColor = vec4(vec3(0.30, 0.85, 0.86) * foam * haze, 1.0);
      }
    `
  });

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
    mesh.renderOrder = 6;
    group.add(mesh);

    const radius = fall.width * 1.25;
    const disc = new BufferGeometry();
    const corners = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      corners.push(x + ix * 4 + a * radius, 0.35, z + iz * 4 + b * radius);
    }
    disc.setAttribute('position', new Float32BufferAttribute(corners, 3));
    disc.setAttribute('uv', new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    disc.setIndex([0, 2, 1, 0, 3, 2]);
    disc.computeBoundingSphere();
    const pool = new Mesh(disc, poolMaterial);
    pool.name = 'pool';
    pool.renderOrder = 5;
    group.add(pool);
  }

  return {
    group,
    update(time) {
      clock.value = time;
    }
  };
}
