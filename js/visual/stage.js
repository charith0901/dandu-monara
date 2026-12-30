import {
  Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NoToneMapping, PCFShadowMap,
  PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, Vector3, WebGLRenderer
} from 'three';
import { createFog, createSky, SUNLIGHT_DIRECTION } from './atmosphere.js';
import { createPost } from './post.js';

const PIXEL_RATIO = { low: 1, medium: 1.25, high: 1.5 };
const SHADOW_SIZE = { low: 512, medium: 1024, high: 2048 };
const SHADOW_REACH = 62;

export function readPoint(source, out) {
  if (!source) return out;
  if (Array.isArray(source) || ArrayBuffer.isView(source)) return out.set(source[0], source[1], source[2]);
  return out.set(source.x, source.y, source.z);
}

const depthOf = entry => entry.object.userData.depth ?? entry.z;

function nearFirst(a, b) {
  return a.renderOrder - b.renderOrder || a.material.id - b.material.id || depthOf(a) - depthOf(b) || a.id - b.id;
}

function createEnvironment(renderer, sky) {
  const scene = new Scene();
  const dome = new Mesh(sky.geometry, sky.material);
  dome.frustumCulled = false;
  scene.add(dome);
  const ball = new SphereGeometry(1, 16, 12);
  const lamps = [
    [8, 5, -9, 1.8, new Color(9, 6, 2.8)],
    [0, -9, 0, 6.5, new Color(0.16, 0.12, 0.05)],
    [-8, 5, 7, 2.4, new Color(1.5, 1.1, 0.9)]
  ].map(([x, y, z, r, color]) => {
    const lamp = new Mesh(ball, new MeshBasicMaterial({ color, fog: false }));
    lamp.position.set(x, y, z);
    lamp.scale.setScalar(r);
    scene.add(lamp);
    return lamp;
  });
  const generator = new PMREMGenerator(renderer);
  const texture = generator.fromScene(scene, 0.02).texture;
  generator.dispose();
  ball.dispose();
  lamps.forEach(lamp => lamp.material.dispose());
  return texture;
}

export function createStage(canvas, { quality = 'high' } = {}) {
  const renderer = new WebGLRenderer({
    canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance'
  });
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  renderer.setOpaqueSort(nearFirst);
  renderer.setClearColor(0xd98a3c, 1);

  const scene = new Scene();
  scene.fog = createFog();
  const sky = createSky(renderer);
  scene.environment = createEnvironment(renderer, sky);
  scene.environmentIntensity = 0.75;

  const camera = new PerspectiveCamera(64, 1, 0.5, 900);
  camera.position.set(420, 50, 14);

  sky.matrixAutoUpdate = false;
  scene.add(sky);
  scene.add(new HemisphereLight(0xe2b6e0, 0x6f5a55, 1.5));

  const sun = new DirectionalLight(0xffb86c, 4.5);
  sun.castShadow = true;
  sun.shadow.camera.left = -SHADOW_REACH;
  sun.shadow.camera.right = SHADOW_REACH;
  sun.shadow.camera.top = SHADOW_REACH;
  sun.shadow.camera.bottom = -SHADOW_REACH;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.12;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  const post = createPost(renderer);
  const target = new Vector3();
  const forward = new Vector3();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), SUNLIGHT_DIRECTION).normalize();
  const top = new Vector3().crossVectors(SUNLIGHT_DIRECTION, right);

  let level = quality;
  let width = 1;
  let height = 1;
  let ratio = 1;

  function applySize() {
    const scale = Math.min(ratio, PIXEL_RATIO[level]);
    renderer.setPixelRatio(scale);
    renderer.setSize(width, height, false);
    post.setSize(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function setQuality(next) {
    level = PIXEL_RATIO[next] ? next : 'medium';
    const size = SHADOW_SIZE[level];
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    }
    sun.shadow.autoUpdate = level !== 'low';
    sun.shadow.needsUpdate = true;
    post.setQuality(level);
    applySize();
  }

  setQuality(quality);

  return {
    scene,
    camera,
    renderer,
    resize(w, h, dpr = 1) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      ratio = Math.min(dpr, 1.5);
      applySize();
    },
    setQuality,
    update(dt, time, focus) {
      camera.getWorldDirection(forward);
      forward.y = 0;
      readPoint(focus, target.copy(camera.position)).addScaledVector(forward, 28);
      const step = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
      const u = Math.round(target.dot(right) / step) * step;
      const v = Math.round(target.dot(top) / step) * step;
      const w = target.dot(SUNLIGHT_DIRECTION);
      target.copy(right).multiplyScalar(u).addScaledVector(top, v).addScaledVector(SUNLIGHT_DIRECTION, w);
      sun.target.position.copy(target);
      sun.position.copy(target).addScaledVector(SUNLIGHT_DIRECTION, 130);
    },
    render() {
      renderer.info.reset();
      post.render(scene, camera);
    }
  };
}
