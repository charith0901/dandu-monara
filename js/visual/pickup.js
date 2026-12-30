import {
  AdditiveBlending, CircleGeometry, Color, ConeGeometry, DoubleSide, ExtrudeGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Shape, Sprite, SpriteMaterial, TorusGeometry, Vector3
} from 'three';
import { GeometryBuilder, place } from './builder.js';
import { haloTexture } from './craft.js';

const COLORS = { shield: 0x4fd6ff, triple: 0xff5a3c, speed: 0xc8f24a };
const cache = {};
const disc = new CircleGeometry(2.42, 32).translate(0, 0, -0.35);

function polygon(points) {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  return shape;
}

function iconShapes(type) {
  if (type === 'shield') {
    const outer = new Shape();
    outer.moveTo(0, 1.5);
    outer.quadraticCurveTo(0.6, 1.1, 1.25, 1.1);
    outer.quadraticCurveTo(1.35, -0.6, 0, -1.6);
    outer.quadraticCurveTo(-1.35, -0.6, -1.25, 1.1);
    outer.quadraticCurveTo(-0.6, 1.1, 0, 1.5);
    const inner = new Shape();
    inner.moveTo(0, 1.02);
    inner.quadraticCurveTo(0.45, 0.76, 0.86, 0.74);
    inner.quadraticCurveTo(0.9, -0.42, 0, -1.08);
    inner.quadraticCurveTo(-0.9, -0.42, -0.86, 0.74);
    inner.quadraticCurveTo(-0.45, 0.76, 0, 1.02);
    outer.holes.push(inner);
    return [outer, polygon([[0, 0.62], [0.42, 0], [0, -0.62], [-0.42, 0]])];
  }
  if (type === 'triple') {
    const dart = (x, y, s) => polygon([[x, y + 1.05 * s], [x + 0.42 * s, y - 0.1 * s], [x + 0.15 * s, y - 0.02 * s], [x + 0.15 * s, y - 0.95 * s], [x - 0.15 * s, y - 0.95 * s], [x - 0.15 * s, y - 0.02 * s], [x - 0.42 * s, y - 0.1 * s]]);
    return [dart(0, 0.4, 1.12), dart(-1.02, -0.25, 1), dart(1.02, -0.25, 1)];
  }
  return [polygon([[0.35, 1.55], [-0.95, -0.2], [-0.12, -0.2], [-0.4, -1.55], [0.95, 0.35], [0.1, 0.35]])];
}

function buildParts(type) {
  if (cache[type]) return cache[type];
  const icon = new ExtrudeGeometry(iconShapes(type), { depth: 0.3, bevelEnabled: false, curveSegments: 6 });
  icon.translate(0, 0, -0.15);
  icon.computeBoundingSphere();
  const frame = new GeometryBuilder();
  const gold = new Color(1.0, 0.68, 0.3);
  frame.add(new TorusGeometry(2.5, 0.16, 7, 40), place(0, 0, 0, 0, 0, 0, 1, 1, 1.8), { color: gold });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    frame.add(new ConeGeometry(0.34, i % 2 ? 0.8 : 1.25, 4), place(Math.cos(a) * (i % 2 ? 2.95 : 3.15), Math.sin(a) * (i % 2 ? 2.95 : 3.15), 0, 0, 0, a - Math.PI / 2, 1, 1, 0.5), { color: gold });
  }
  cache[type] = { icon, frame: frame.build() };
  return cache[type];
}

export function createPickup(type) {
  const { icon, frame } = buildParts(type);
  const color = new Color(COLORS[type] ?? COLORS.shield);
  const object = new Group();
  const ring = new Mesh(frame, new MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.3, emissive: color, emissiveIntensity: 0.28 }));
  const badge = new Mesh(icon, new MeshBasicMaterial({ color: color.clone().multiplyScalar(1.35) }));
  const plate = new Mesh(disc, new MeshBasicMaterial({ color: 0x2a0f08, side: DoubleSide }));
  const flare = new Sprite(new SpriteMaterial({ map: haloTexture(), color: color.clone().multiplyScalar(0.45), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  flare.scale.setScalar(9);
  const spin = new Matrix4();
  const spot = new Vector3();
  let angle = 0;
  ring.onBeforeRender = badge.onBeforeRender = plate.onBeforeRender = function faceCamera(renderer, scene, camera) {
    spot.setFromMatrixPosition(object.matrixWorld);
    this.matrixWorld.copy(camera.matrixWorld).setPosition(spot);
    if (this === ring) this.matrixWorld.multiply(spin.makeRotationZ(angle));
    else if (this === badge) this.matrixWorld.multiply(spin.makeRotationY(Math.sin(angle * 2.2) * 0.45));
  };
  const rig = new Group();
  rig.add(ring, plate, badge, flare);
  object.add(rig);
  object.userData.rig = rig;
  for (const node of [rig, ring, plate, badge]) node.matrixAutoUpdate = false;
  object.userData.girth = 8;
  return {
    object,
    update(dt, time) {
      angle = time * 0.7;
      const pulse = 1 + 0.05 * Math.sin(time * 3.2);
      flare.scale.setScalar(9 * pulse);
    },
    dispose() {
      [ring, plate, badge, flare].forEach(item => item.material.dispose());
      object.removeFromParent();
    }
  };
}
