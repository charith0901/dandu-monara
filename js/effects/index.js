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
  const gold = toLinear(THREE, 0xffc04a);
  const ivory = toLinear(THREE, 0xfff0d0);
  const orange = toLinear(THREE, 0xff5a14);
  const ember = toLinear(THREE, 0xe63a0c);
  const umber = toLinear(THREE, 0x4a2c1c);
  const haze = toLinear(THREE, 0xb98a62);
  const timber = [toLinear(THREE, 0x8a4a22), toLinear(THREE, 0x5c2c14), toLinear(THREE, 0xb8743a)];
  const plumage = [toLinear(THREE, 0x0f9c93), toLinear(THREE, 0x1f57b8), toLinear(THREE, 0x2f9a56)];
  const pickupColors = {
    shield: toLinear(THREE, 0x2f9fc0),
    triple: toLinear(THREE, 0xd8431c),
    speed: toLinear(THREE, 0x8fae1e)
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
          Math.random() < 0.5 ? gold : orange);
      }
    },
    stopTrail(id) {
      ribbons.stop(id);
    },
    muzzle(p, q, slot) {
      const fx = -2 * (q[0] * q[2] + q[3] * q[1]);
      const fy = -2 * (q[1] * q[2] - q[3] * q[0]);
      const fz = -(1 - 2 * (q[0] * q[0] + q[1] * q[1]));
      bursts.emit(KINDS.puff, p[0], p[1], p[2], fx * 38, fy * 38 + 2, fz * 38, haze, 0.8);
      bursts.emit(KINDS.muzzle, p[0], p[1], p[2], fx * 48, fy * 48, fz * 48, gold);
      const count = amount(p, 3);
      for (let i = 0; i < count; i++) {
        const pace = 60 + Math.random() * 32;
        bursts.emit(KINDS.spark, p[0], p[1], p[2],
          fx * pace + (Math.random() - 0.5) * 16, fy * pace + (Math.random() - 0.5) * 16, fz * pace + (Math.random() - 0.5) * 16,
          i % 2 ? orange : colorOf(slot), 0.8);
      }
    },
    sparks(p, slot) {
      const color = colorOf(slot);
      scatter(KINDS.puff, p, amount(p, 3), 3, 9, 2, () => haze, 2.2);
      bursts.emit(KINDS.star, p[0], p[1], p[2], 0, 0, 0, gold, 0.9);
      scatter(KINDS.spark, p, amount(p, 12), 14, 40, 3, (i) => (i % 3 ? orange : gold), 1.5);
      scatter(KINDS.splinter, p, amount(p, 11), 9, 27, 6, (i) => timber[i % 3], 1.3);
      scatter(KINDS.feather, p, amount(p, 7), 6, 17, 4, (i) => (i % 2 ? plumage[i % 3] : color), 1.3);
    },
    explosion(p, slot) {
      const color = colorOf(slot);
      scatter(KINDS.smoke, p, amount(p, 11), 5, 17, 3, () => umber, 1, 0.1);
      scatter(KINDS.fire, p, amount(p, 12), 5, 18, 2, (i) => (i % 3 ? orange : i % 2 ? ember : gold));
      bursts.emit(KINDS.flash, p[0], p[1], p[2], 0, 0, 0, gold, 1.5);
      bursts.emit(KINDS.ring, p[0], p[1], p[2], 0, 0, 0, ivory);
      scatter(KINDS.spark, p, amount(p, 22), 24, 70, 6, (i) => (i % 2 ? orange : gold), 1.5);
      scatter(KINDS.splinter, p, amount(p, 18), 12, 40, 9, (i) => timber[i % 3], 1.2);
      scatter(KINDS.plank, p, amount(p, 6), 9, 24, 10, (i) => timber[i % 2]);
      scatter(KINDS.feather, p, amount(p, 20), 9, 32, 6, (i) => (i % 3 ? plumage[i % 3] : color), 1.25);
    },
    pickup(p, type) {
      const color = pickupColors[type] || ivory;
      bursts.emit(KINDS.halo, p[0], p[1], p[2], 0, 0, 0, color);
      bursts.emit(KINDS.halo, p[0], p[1], p[2], 0, 0, 0, ivory, 0.6, 0.1);
      scatter(KINDS.mote, p, amount(p, 10), 4, 15, 3, (i) => (i % 3 ? color : gold));
      scatter(KINDS.petal, p, amount(p, 14), 6, 17, 4, (i) => (i % 2 ? color : ivory));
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
