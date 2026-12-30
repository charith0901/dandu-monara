import {
  AdditiveBlending, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshDepthMaterial, MeshStandardMaterial,
  Object3D, RGBADepthPacking, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector3
} from 'three';
import { SLOT_COLORS } from '../shared/constants.js';
import { craftGeometry } from './craftGeometry.js';
import { createCraftTextures } from './textures.js';

const SCALE = 0.86;
const SHIFT = 0.1;
let textures = null;
let halo = null;
let bubble = null;

const deform = `
attribute vec4 aAnim;
uniform float dmTime;
uniform vec4 dmWing;
uniform vec4 dmTail;
uniform vec4 dmPose;
vec2 dmTurn(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}
void dmDeform(inout vec3 p, inout vec3 n) {
  if (aAnim.x > 0.5 && aAnim.x < 1.5) {
    float side = aAnim.y;
    vec3 hinge = vec3(0.72 * side, 0.24, -0.62);
    vec3 d = p - hinge;
    float reach = max(d.x * side, 0.0);
    float tip = clamp(reach / 3.6, 0.0, 1.35);
    d.yz = dmTurn(d.yz, 0.27);
    n.yz = dmTurn(n.yz, 0.27);
    float flutter = sin(dmTime * 21.0 + aAnim.w * 2.3 + p.z * 1.7) * dmWing.w * tip * smoothstep(-0.6, 1.8, p.z);
    float sweep = dmWing.z * (0.45 + 0.65 * tip);
    d.xz = dmTurn(d.xz, sweep * side);
    n.xz = dmTurn(n.xz, sweep * side);
    float raise = side > 0.0 ? dmWing.x : dmWing.y;
    float bend = raise * (0.42 + 0.85 * tip) + 0.05;
    d.xy = dmTurn(d.xy, bend * side);
    n.xy = dmTurn(n.xy, bend * side);
    d.y += flutter;
    p = hinge + d;
  } else if (aAnim.x > 1.5 && aAnim.x < 2.5) {
    float layer = floor(aAnim.z);
    float theta = aAnim.y * dmTail.x + dmTail.z * 0.35;
    float z = p.z;
    float rise = dmTail.y + layer * 0.085 + fract(aAnim.z) * 0.10 + z * dmTail.w * 0.05;
    float wave = sin(dmTime * 3.1 + aAnim.w + z * 0.9) * 0.022 * z;
    float ct = cos(theta);
    float st = sin(theta);
    float ce = cos(rise);
    float se = sin(rise);
    vec3 back = vec3(0.0, se, ce);
    vec3 top = vec3(0.0, ce, -se);
    vec3 along = vec3(st, back.y * ct, back.z * ct);
    vec3 across = vec3(ct, -back.y * st, -back.z * st);
    vec3 q = along * z + across * p.x + top * (p.y + wave);
    q.xy = dmTurn(q.xy, dmTail.z * 0.5);
    p = vec3(0.0, 0.24, 2.05) + q;
    n = normalize(across * n.x + top * n.y + along * n.z);
    n.xy = dmTurn(n.xy, dmTail.z * 0.5);
  } else {
    float lead = max(-1.2 - p.z, 0.0);
    p.x += dmPose.x * lead * lead * 0.11;
    p.y += dmPose.y * lead * lead * 0.06;
  }
}
`;

function sharedTextures() {
  if (!textures) textures = createCraftTextures();
  return textures;
}

export function haloTexture() {
  if (halo) return halo;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  halo = new CanvasTexture(canvas);
  return halo;
}

function createMaterials(uniforms) {
  const { map, normalMap, emissiveMap } = sharedTextures();
  const material = new MeshStandardMaterial({
    map, normalMap, emissiveMap, emissive: 0xffffff, vertexColors: true, side: DoubleSide, metalness: 1, roughness: 1
  });
  material.normalScale.set(0.8, 0.8);
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec3 aMat;\nvarying vec3 vMat;\nvarying float vEngine;\n${deform}${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'vec3 dmPosition = position;\nvec3 objectNormal = normal;\ndmDeform(dmPosition, objectNormal);\nvMat = aMat;\nvEngine = step(2.5, aAnim.x);')
      .replace('#include <begin_vertex>', 'vec3 transformed = dmPosition;');
    shader.fragmentShader = `varying vec3 vMat;\nvarying float vEngine;\nuniform vec3 dmGlow;\nuniform vec4 dmPose;\n${shader.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.5, 0.34, vMat.x) + 0.22 * (0.6 - texture2D(map, vMapUv).g);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;')
      .replace('#include <emissivemap_fragment>', `
        vec3 dmView = normalize(vViewPosition);
        float dmFacing = clamp(abs(dot(normal, dmView)), 0.0, 1.0);
        float dmPhase = dmFacing * 5.2 + dot(normal, vec3(0.7, 1.1, 0.2)) * 1.6;
        vec3 dmSheen = 0.62 + 0.52 * cos(dmPhase + vec3(0.0, 1.9, 3.7));
        vec3 dmBase = diffuseColor.rgb;
        diffuseColor.rgb = mix(dmBase, dmBase * (0.35 + 1.45 * dmSheen) + dmSheen * dmGlow * 0.05, vMat.z * 0.75);
        float dmLine = texture2D(emissiveMap, vEmissiveMapUv).r;
        float dmPower = mix(1.0, dmPose.z, vEngine);
        totalEmissiveRadiance = dmGlow * dmLine * vMat.y * dmPower;
        totalEmissiveRadiance += vec3(1.0) * step(3.0, vMat.y) * dmLine * 0.35 * dmPower;
        float dmRim = pow(1.0 - dmFacing, 3.0);
        totalEmissiveRadiance += (dmGlow * 0.30 + dmBase * 0.35) * dmRim + dmBase * 0.10;
      `);
  };
  material.customProgramCacheKey = () => 'dm-craft';
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  depth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `${deform}${shader.vertexShader}`
      .replace('#include <begin_vertex>', 'vec3 transformed = position;\nvec3 dmUnused = normal;\ndmDeform(transformed, dmUnused);');
  };
  depth.customProgramCacheKey = () => 'dm-craft-depth';
  return { material, depth };
}

function createShield(color) {
  if (!bubble) bubble = new SphereGeometry(1, 28, 18);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { color: { value: color }, time: { value: 0 }, power: { value: 0 } },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vToEye;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vToEye = -mvPosition.xyz;
        vNormalView = normalMatrix * normal;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float time;
      uniform float power;
      varying vec3 vNormalView;
      varying vec3 vToEye;
      varying vec3 vLocal;
      void main() {
        float facing = abs(dot(normalize(vNormalView), normalize(vToEye)));
        float edge = pow(1.0 - facing, 2.6);
        float a = atan(vLocal.y, vLocal.x) * 1.2732395 * 1.5;
        float b = acos(clamp(vLocal.z, -1.0, 1.0)) * 4.2;
        float row = floor(b);
        vec2 cell = vec2(fract(a + 0.5 * mod(row, 2.0)) - 0.5, fract(b));
        float petal = abs(length(vec2(cell.x * 1.25, cell.y * 0.62)) - 0.52);
        float line = smoothstep(0.055, 0.0, petal);
        float sweep = 0.5 + 0.5 * sin(b * 1.5 - time * 5.0);
        gl_FragColor = vec4(color * (edge * 0.62 + line * (0.035 + 0.35 * edge + 0.3 * sweep * sweep * edge) + 0.004) * power, 1.0);
      }
    `
  });
  const mesh = new Mesh(bubble, material);
  mesh.scale.set(4.3, 2.7, 4.5);
  mesh.position.set(0, 0.5, 0);
  mesh.visible = false;
  mesh.renderOrder = 9;
  return mesh;
}

const damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

export function createCraft({ slot = 0, quality = 'high' } = {}) {
  const color = new Color(SLOT_COLORS[slot % SLOT_COLORS.length]);
  const glow = color.clone();
  const uniforms = {
    dmTime: { value: 0 },
    dmGlow: { value: new Vector3(glow.r, glow.g, glow.b) },
    dmWing: { value: { x: 0, y: 0, z: 0, w: 0 } },
    dmTail: { value: { x: 0.8, y: 0.4, z: 0, w: 0 } },
    dmPose: { value: { x: 0, y: 0, z: 1, w: 0 } }
  };
  const { material, depth } = createMaterials(uniforms);
  const object = new Group();
  const body = new Mesh(craftGeometry(slot), material);
  body.scale.setScalar(SCALE);
  body.position.z = SHIFT;
  body.customDepthMaterial = depth;
  body.receiveShadow = false;
  body.frustumCulled = false;
  body.name = 'craft';
  const flare = new Sprite(new SpriteMaterial({ map: haloTexture(), color: color.clone().multiplyScalar(1.4), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  flare.position.set(0, -0.28 * SCALE, 2.2 * SCALE + SHIFT);
  flare.renderOrder = 8;
  const shield = createShield(color);
  object.add(body, flare, shield);

  const muzzles = [-1, 1].map(side => {
    const node = new Object3D();
    node.position.set(side * 1.22 * SCALE, -0.36 * SCALE, -2.15 * SCALE + SHIFT);
    object.add(node);
    return node;
  });
  const engine = new Object3D();
  engine.position.set(0, -0.28 * SCALE, 2.35 * SCALE + SHIFT);
  object.add(engine);

  body.castShadow = quality !== 'low';
  const pose = { boost: 0, bank: 0, climb: 0, tuck: 0, shield: 0, speed: 0.5 };
  let time = slot * 1.7;

  return {
    object,
    muzzles,
    engine,
    update(dt, { speed = 52, boost = 0, bank = 0, pitch = 0, roll = 0, shield: guard = 0, alive = true } = {}) {
      time += dt;
      object.visible = Boolean(alive);
      const wings = uniforms.dmWing.value;
      const tail = uniforms.dmTail.value;
      const head = uniforms.dmPose.value;
      pose.boost = damp(pose.boost, Number(boost) ? 1 : 0, 5.5, dt);
      pose.bank = damp(pose.bank, Math.max(-1, Math.min(1, bank)), 7, dt);
      pose.climb = damp(pose.climb, Math.max(-1, Math.min(1, pitch)), 5, dt);
      pose.speed = damp(pose.speed, speed / 88, 4, dt);
      pose.shield = damp(pose.shield, guard > 0 ? (guard < 0.8 ? 0.55 + 0.45 * Math.sin(time * 22) : 1) : 0, 9, dt);
      pose.tuck = Math.sin(Math.PI * Math.min(1, Math.abs(roll)));
      const beat = Math.sin(time * (2.3 + pose.climb * 1.4)) * (0.085 + 0.07 * Math.max(0, pose.climb)) * (1 - 0.65 * pose.boost);
      const lift = 0.13 + 0.10 * pose.climb + 0.10 * pose.boost + beat - 0.35 * pose.tuck;
      wings.x = lift - 0.2 * pose.bank;
      wings.y = lift + 0.2 * pose.bank;
      wings.z = 0.04 + 0.34 * pose.boost + 0.72 * pose.tuck;
      wings.w = 0.012 + 0.05 * pose.boost + 0.02 * pose.speed;
      tail.x = 1.0 + 0.48 * pose.boost - 0.5 * pose.tuck + 0.03 * Math.sin(time * 1.3);
      tail.y = 0.66 + 0.20 * pose.boost - 0.22 * pose.climb - 0.25 * pose.tuck;
      tail.z = pose.bank * 0.5;
      tail.w = 0.6 + pose.boost * 0.8;
      head.x = pose.bank * 0.75;
      head.y = pose.climb * 0.5 - pose.boost * 0.9 + 0.12 * Math.sin(time * 2.3 + 1);
      head.z = 0.75 + 0.7 * pose.boost + 0.12 * Math.sin(time * 31);
      uniforms.dmTime.value = time;
      flare.scale.setScalar(2.1 + 2.3 * pose.boost + 0.18 * Math.sin(time * 27));
      shield.visible = pose.shield > 0.02;
      shield.material.uniforms.time.value = time;
      shield.material.uniforms.power.value = pose.shield;
    },
    setQuality(next) {
      body.castShadow = next !== 'low';
    },
    dispose() {
      material.dispose();
      depth.dispose();
      flare.material.dispose();
      shield.material.dispose();
      object.removeFromParent();
    }
  };
}
