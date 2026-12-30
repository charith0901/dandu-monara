import * as THREE from 'three';
import { SLOT_COLORS } from '../shared/constants.js';
import { createAtlas } from './atlas.js';
import { createAmbient } from './ambient.js';
import { createBursts, KINDS } from './bursts.js';
import { createRibbons } from './ribbons.js';
import { toLinear } from './shared.js';

const DENSITY = { low: 0.4, medium: 0.7, high: 1 };
const EMBERS_PER_SECOND = { low: 0, medium: 14, high: 30 };
const FAR_METRES = 160;

export function createEffects(scene, { quality = 'medium', waterfalls = [], fireflyZones = [] } = {}) {
  const clock = { value: 0 };
  const atlas = createAtlas();
  const slotColors = SLOT_COLORS.map((hex) => toLinear(THREE, hex));
  const gold = toLinear(THREE, 0xffb648);
  const ivory = toLinear(THREE, 0xffecc8);
  const orange = toLinear(THREE, 0xff6a1c);
  const soot = toLinear(THREE, 0x2a3440);
  const plumage = [toLinear(THREE, 0x12c9b4), toLinear(THREE, 0x2f7dff), toLinear(THREE, 0x3ee07a)];
  const pickupColors = {
    shield: toLinear(THREE, 0x4fd8ff),
    triple: toLinear(THREE, 0xff7a3c),
    speed: toLinear(THREE, 0xc8ff4a)
  };

  const ambient = createAmbient(clock, atlas, quality, waterfalls, fireflyZones);
  const ribbons = createRibbons(clock, slotColors, quality);
  const bursts = createBursts(clock, atlas, quality);
  const group = new THREE.Group();
  group.name = 'effects';
  group.matrixAutoUpdate = false;
  group.add(ambient.mesh, ribbons.mesh, bursts.mesh);
  scene.add(group);

  let level = quality;
  let emberBudget = 0;
  let viewX = 0;
  let viewY = 0;
  let viewZ = 0;

  const colorOf = (slot) => slotColors[(slot || 0) % slotColors.length];

  function amount(p, count) {
    const distance = Math.hypot(p[0] - viewX, p[1] - viewY, p[2] - viewZ);
    return Math.max(1, Math.round(count * DENSITY[level] * (distance > FAR_METRES ? 0.4 : 1)));
  }

  function scatter(kind, p, count, slowest, fastest, lift, colorAt, scale, delay) {
    for (let i = 0; i < count; i++) {
      const up = Math.random() * 2 - 1;
      const flat = Math.sqrt(1 - up * up);
      const turn = Math.random() * Math.PI * 2;
      const x = Math.cos(turn) * flat;
      const z = Math.sin(turn) * flat;
      const pace = slowest + Math.random() * (fastest - slowest);
      bursts.emit(kind, p[0] + x * 0.6, p[1] + up * 0.6, p[2] + z * 0.6,
        x * pace, up * pace + lift, z * pace, colorAt(i), scale, delay);
    }
  }

  return {
    trail(id, slot, p, q, speed, boost) {
      const push = Math.min(1, Math.max(0, Number(boost) || 0));
      ribbons.push(id, slot || 0, p, q, speed, push);
      if (push > 0.3 && Math.random() < emberBudget) {
        bursts.emit(KINDS.ember, p[0], p[1], p[2],
          (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7,
          Math.random() < 0.5 ? gold : colorOf(slot));
      }
    },
    stopTrail(id) {
      ribbons.stop(id);
    },
    muzzle(p, q, slot) {
      const fx = -2 * (q[0] * q[2] + q[3] * q[1]);
      const fy = -2 * (q[1] * q[2] - q[3] * q[0]);
      const fz = -(1 - 2 * (q[0] * q[0] + q[1] * q[1]));
      const color = colorOf(slot);
      bursts.emit(KINDS.muzzle, p[0], p[1], p[2], fx * 55, fy * 55, fz * 55, color);
      const count = amount(p, 3);
      for (let i = 0; i < count; i++) {
        const pace = 65 + Math.random() * 35;
        bursts.emit(KINDS.spark, p[0], p[1], p[2],
          fx * pace + (Math.random() - 0.5) * 16, fy * pace + (Math.random() - 0.5) * 16, fz * pace + (Math.random() - 0.5) * 16,
          color, 0.7);
      }
    },
    sparks(p, slot) {
      const color = colorOf(slot);
      bursts.emit(KINDS.star, p[0], p[1], p[2], 0, 0, 0, ivory, 0.7);
      scatter(KINDS.spark, p, amount(p, 16), 14, 42, 3, (i) => (i % 3 ? gold : ivory));
      scatter(KINDS.feather, p, amount(p, 9), 7, 19, 4, (i) => (i % 3 ? plumage[i % 2] : color));
    },
    explosion(p, slot) {
      const color = colorOf(slot);
      bursts.emit(KINDS.flash, p[0], p[1], p[2], 0, 0, 0, ivory, 1.8);
      bursts.emit(KINDS.ring, p[0], p[1], p[2], 0, 0, 0, color);
      scatter(KINDS.smoke, p, amount(p, 8), 5, 15, 2, () => soot, 1, 0.12);
      scatter(KINDS.fire, p, amount(p, 11), 5, 19, 2, (i) => (i % 3 ? orange : gold));
      scatter(KINDS.spark, p, amount(p, 30), 24, 75, 6, (i) => (i % 2 ? gold : orange), 1.6);
      scatter(KINDS.flake, p, amount(p, 12), 12, 32, 9, () => gold);
      scatter(KINDS.feather, p, amount(p, 22), 9, 34, 6, (i) => (i % 4 ? plumage[i % 3] : color), 1.25);
    },
    pickup(p, type) {
      const color = pickupColors[type] || ivory;
      bursts.emit(KINDS.halo, p[0], p[1], p[2], 0, 0, 0, color);
      bursts.emit(KINDS.halo, p[0], p[1], p[2], 0, 0, 0, color, 0.6, 0.1);
      scatter(KINDS.mote, p, amount(p, 18), 4, 15, 3, (i) => (i % 4 ? color : ivory));
    },
    update(dt, time, camera) {
      clock.value += Math.min(dt, 0.1);
      emberBudget = EMBERS_PER_SECOND[level] * dt;
      if (camera) {
        viewX = camera.position.x;
        viewY = camera.position.y;
        viewZ = camera.position.z;
      }
      ribbons.flush();
      bursts.flush();
    },
    setQuality(next) {
      if (next === level) return;
      level = next;
      ambient.setQuality(next);
      ribbons.setQuality(next);
      bursts.setQuality(next);
    },
    dispose() {
      scene.remove(group);
      ambient.dispose();
      ribbons.dispose();
      bursts.dispose();
      atlas.dispose();
    }
  };
}
