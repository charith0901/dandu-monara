import {
  AdditiveBlending, CanvasTexture, Color, DoubleSide, Group, LOD, Mesh, MeshDepthMaterial, MeshStandardMaterial,
  Object3D, RGBADepthPacking, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial
} from 'three';
import { SLOT_COLORS } from '../shared/constants.js';
import { SUNLIGHT_DIRECTION, vec } from './atmosphere.js';
import { craftGeometry, POD_OFFSET } from './craftGeometry.js';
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
    vec3 hinge = vec3(0.86 * side, 0.2, -0.3);
    vec3 d = p - hinge;
    float reach = max(d.x * side, 0.0);
    float tip = clamp(reach / 4.0, 0.0, 1.35);
    d.yz = dmTurn(d.yz, 0.16);
    n.yz = dmTurn(n.yz, 0.16);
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
    p = vec3(0.0, 0.34, 2.15) + q;
    n = normalize(across * n.x + top * n.y + along * n.z);
    n.xy = dmTurn(n.xy, dmTail.z * 0.5);
  } else if (aAnim.x > 3.5) {
    if (aAnim.x < 4.5) {
      float free = aAnim.y;
      float wave = sin(dmTime * 8.0 - free * 5.5 + aAnim.w) * free;
      if (aAnim.z > 0.5) p.x += wave * 0.20;
      else p += vec3(wave * 0.05, free * free * 0.42 * dmPose.w, wave * 0.10 + free * 0.30 * dmPose.w);
    }
    vec2 lean = dmTurn(p.xy - vec2(0.0, 0.8), -dmPose.x * 0.24);
    p.xy = lean + vec2(0.0, 0.8);
    n.xy = dmTurn(n.xy, -dmPose.x * 0.24);
    p.yz = dmTurn(p.yz - vec2(0.8, 0.2), -0.10 - dmPose.w * 0.16) + vec2(0.8, 0.2);
  } else {
    float lead = max(-1.9 - p.z, 0.0);
    p.x += dmPose.x * lead * lead * 0.10;
    p.y += dmPose.y * lead * lead * 0.05;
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
  const { map, normalMap, mask } = sharedTextures();
  const material = new MeshStandardMaterial({
    map, normalMap, emissiveMap: mask, emissive: 0xffffff, vertexColors: true, side: DoubleSide, metalness: 1, roughness: 1
  });
  material.normalScale.set(0.8, 0.8);
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec3 aMat;\nvarying vec3 vMat;\nvarying float vEngine;\n${deform}${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'vec3 dmPosition = position;\nvec3 objectNormal = normal;\ndmDeform(dmPosition, objectNormal);\nvMat = aMat;\nvEngine = step(2.5, aAnim.x);')
      .replace('#include <begin_vertex>', 'vec3 transformed = dmPosition;');
    shader.fragmentShader = `varying vec3 vMat;\nvarying float vEngine;\nuniform vec4 dmPose;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', 'vec4 dmMask = texture2D(emissiveMap, vEmissiveMapUv);\ndiffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, dmMask.g);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.70, 0.27, vMat.x) + 0.3 * (0.6 - texture2D(map, vMapUv).g);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;')
      .replace('#include <emissivemap_fragment>', `
        vec3 dmView = normalize(vViewPosition);
        float dmFacing = clamp(abs(dot(normal, dmView)), 0.0, 1.0);
        vec3 dmSun = normalize((viewMatrix * vec4(${vec(SUNLIGHT_DIRECTION)}, 0.0)).xyz);
        float dmPower = mix(1.0, dmPose.z, vEngine);
        float dmHot = dmMask.r * vMat.y * dmPower;
        totalEmissiveRadiance = vec3(0.13, 0.58, 0.42) * dmHot + vec3(0.13, 0.10, 0.06) * dmHot * dmFacing * dmFacing;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.5, 0.95, 0.5) * vMat.z * (0.14 + 0.75 * max(dot(-normal, dmSun), 0.0));
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.36) * (0.05 + 0.65 * pow(1.0 - dmFacing, 3.0));
        diffuseColor.rgb *= 0.55 + 0.45 * dmFacing;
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
        float shine = edge * 0.9 + line * (0.16 + 0.5 * edge + 0.35 * sweep * sweep);
        gl_FragColor = vec4(mix(color * 1.3, vec3(1.5, 1.15, 0.6), line * 0.6 + edge * 0.35), clamp(shine * power * 0.62 + 0.05 * power, 0.0, 0.85));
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
  const uniforms = {
    dmTime: { value: 0 },
    dmWing: { value: { x: 0, y: 0, z: 0, w: 0 } },
    dmTail: { value: { x: 0.8, y: 0.4, z: 0, w: 0 } },
    dmPose: { value: { x: 0, y: 0, z: 1, w: 0 } }
  };
  const { material, depth } = createMaterials(uniforms);
  const object = new Group();
  const body = new LOD();
  const shapes = [0.85, 0.42].map((fineness, i) => {
    const mesh = new Mesh(craftGeometry(slot, fineness), material);
    mesh.customDepthMaterial = depth;
    mesh.renderOrder = -3;
    mesh.name = `craft-${i}`;
    body.addLevel(mesh, i * 42);
    return mesh;
  });
  body.scale.setScalar(SCALE);
  body.position.z = SHIFT;
  const flareMaterial = new SpriteMaterial({ map: haloTexture(), color: new Color(0.16, 0.52, 0.38), blending: AdditiveBlending, depthWrite: false, transparent: true });
  const flares = [-1, 1].map(side => {
    const flare = new Sprite(flareMaterial);
    flare.position.set(side * POD_OFFSET * SCALE, -0.34 * SCALE, 1.72 * SCALE + SHIFT);
    flare.renderOrder = 8;
    return flare;
  });
  const shield = createShield(color);
  const rig = new Group();
  rig.add(body, ...flares, shield);
  object.add(rig);
  object.userData.rig = rig;
  object.userData.girth = 9;

  const muzzles = [-1, 1].map(side => {
    const node = new Object3D();
    node.position.set(side * POD_OFFSET * SCALE, -0.72 * SCALE, -1.85 * SCALE + SHIFT);
    object.add(node);
    return node;
  });
  const engine = new Object3D();
  engine.position.set(0, -0.34 * SCALE, 1.75 * SCALE + SHIFT);
  object.add(engine);

  for (const node of [rig, body, ...shapes, shield, ...muzzles, engine]) {
    node.updateMatrix();
    node.matrixAutoUpdate = false;
  }

  function setQuality(next) {
    for (const shape of shapes) shape.castShadow = next !== 'low';
    body.levels[1].distance = next === 'low' ? 24 : 42;
  }

  setQuality(quality);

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
      const beat = Math.sin(time * (2.1 + pose.climb * 1.2)) * (0.05 + 0.05 * Math.max(0, pose.climb)) * (1 - 0.6 * pose.boost);
      const lift = 0.12 + 0.08 * pose.climb + 0.08 * pose.boost + beat - 0.3 * pose.tuck;
      wings.x = lift - 0.17 * pose.bank;
      wings.y = lift + 0.17 * pose.bank;
      wings.z = 0.02 + 0.20 * pose.boost + 0.6 * pose.tuck;
      wings.w = 0.010 + 0.035 * pose.boost + 0.012 * pose.speed;
      tail.x = 0.86 + 0.52 * pose.boost - 0.4 * pose.tuck + 0.03 * Math.sin(time * 1.3);
      tail.y = 0.36 + 0.16 * pose.boost - 0.16 * pose.climb - 0.2 * pose.tuck;
      tail.z = pose.bank * 0.45;
      tail.w = 0.6 + pose.boost * 0.7;
      head.x = pose.bank * 0.75;
      head.y = pose.climb * 0.5 - pose.boost * 0.9 + 0.12 * Math.sin(time * 2.3 + 1);
      head.w = 0.45 + 0.55 * pose.boost;
      head.z = 0.75 + 0.7 * pose.boost + 0.12 * Math.sin(time * 31);
      uniforms.dmTime.value = time;
      const size = 1.0 + 1.3 * pose.boost + 0.08 * Math.sin(time * 27);
      flares.forEach(flare => flare.scale.setScalar(size));
      shield.visible = pose.shield > 0.02;
      shield.material.uniforms.time.value = time;
      shield.material.uniforms.power.value = pose.shield;
    },
    setQuality,
    dispose() {
      material.dispose();
      depth.dispose();
      flareMaterial.dispose();
      shield.material.dispose();
      object.removeFromParent();
    }
  };
}
