import {
  Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NoToneMapping, PCFShadowMap,
  PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, Vector3, WebGLRenderer
} from 'three';
import { createFog, createSky, MOONLIGHT_DIRECTION } from './atmosphere.js';
import { createPost } from './post.js';

const PIXEL_RATIO = { low: 1, medium: 1.25, high: 1.5 };
const SHADOW_SIZE = { low: 512, medium: 1024, high: 2048 };
const SHADOW_REACH = 62;

export function readPoint(source, out) {
  if (!source) return out;
  if (Array.isArray(source) || ArrayBuffer.isView(source)) return out.set(source[0], source[1], source[2]);
  return out.set(source.x, source.y, source.z);
}

function createEnvironment(renderer) {
  const scene = new Scene();
  const sky = createSky();
  sky.material.depthTest = false;
  sky.renderOrder = -1;
  scene.add(sky);
  const ball = new SphereGeometry(1, 16, 12);
  const lamps = [
    [6, 8, -7, 2.6, new Color(5.5, 6.5, 8)],
    [-9, 1.5, 3, 2.4, new Color(0.3, 3.2, 2.8)],
    [8, -1, 5, 2.2, new Color(3.4, 1.6, 0.5)],
    [0, 7, 9, 3.2, new Color(1.6, 2.0, 2.6)],
    [0, -8, 0, 5, new Color(0.02, 0.16, 0.2)],
    [-7, 5, -8, 1.8, new Color(1.6, 0.5, 2.6)]
  ].map(([x, y, z, r, color]) => {
    const lamp = new Mesh(ball, new MeshBasicMaterial({ color, fog: false }));
    lamp.position.set(x, y, z);
    lamp.scale.setScalar(r);
    scene.add(lamp);
    return lamp;
  });
  const generator = new PMREMGenerator(renderer);
  const texture = generator.fromScene(scene, 0.03).texture;
  generator.dispose();
  ball.dispose();
  lamps.forEach(lamp => lamp.material.dispose());
  sky.geometry.dispose();
  sky.material.dispose();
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
  renderer.setClearColor(0x04141a, 1);

  const scene = new Scene();
  scene.fog = createFog();
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.9;

  const camera = new PerspectiveCamera(64, 1, 0.4, 470);
  camera.position.set(420, 50, 14);

  const sky = createSky();
  scene.add(sky);
  scene.add(new HemisphereLight(0x5fa3c4, 0x0d3a36, 0.95));

  const moon = new DirectionalLight(0xb4d4ff, 2.5);
  moon.castShadow = true;
  moon.shadow.camera.left = -SHADOW_REACH;
  moon.shadow.camera.right = SHADOW_REACH;
  moon.shadow.camera.top = SHADOW_REACH;
  moon.shadow.camera.bottom = -SHADOW_REACH;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 260;
  moon.shadow.bias = -0.0012;
  moon.shadow.normalBias = 0.12;
  moon.shadow.radius = 2.5;
  scene.add(moon, moon.target);

  const post = createPost(renderer);
  const target = new Vector3();
  const forward = new Vector3();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), MOONLIGHT_DIRECTION).normalize();
  const top = new Vector3().crossVectors(MOONLIGHT_DIRECTION, right);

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
    if (moon.shadow.mapSize.x !== size) {
      moon.shadow.mapSize.set(size, size);
      if (moon.shadow.map) {
        moon.shadow.map.dispose();
        moon.shadow.map = null;
      }
    }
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
      sky.material.uniforms.time.value = time;
      camera.getWorldDirection(forward);
      forward.y = 0;
      readPoint(focus, target.copy(camera.position)).addScaledVector(forward, 28);
      const step = (SHADOW_REACH * 2) / moon.shadow.mapSize.x;
      const u = Math.round(target.dot(right) / step) * step;
      const v = Math.round(target.dot(top) / step) * step;
      const w = target.dot(MOONLIGHT_DIRECTION);
      target.copy(right).multiplyScalar(u).addScaledVector(top, v).addScaledVector(MOONLIGHT_DIRECTION, w);
      moon.target.position.copy(target);
      moon.position.copy(target).addScaledVector(MOONLIGHT_DIRECTION, 130);
    },
    render() {
      renderer.info.reset();
      post.render(scene, camera);
    }
  };
}
