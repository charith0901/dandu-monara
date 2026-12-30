import { Group, Vector3 } from 'three';
import { FIREFLY_ZONES, WATERFALLS } from './layout.js';
import { plantFlora } from './flora.js';
import { readPoint } from './stage.js';
import { buildStructures } from './structures.js';
import { buildTerrain, GlowField } from './terrain.js';
import { createWater } from './water.js';
import { createWorldMaterials } from './worldMaterials.js';

export function createWorld(scene, { quality = 'high' } = {}) {
  const root = new Group();
  root.name = 'world';
  const materials = createWorldMaterials();
  const field = new GlowField();
  const structures = buildStructures(materials, field);
  const flora = plantFlora(materials.foliage, field);
  const terrain = buildTerrain(materials.cliff, field);
  const water = createWater(field);
  root.add(terrain.group, structures.group, flora.group, water.group);
  root.updateMatrixWorld(true);
  scene.add(root);

  const centre = new Vector3(420, 45, 0);

  function setQuality(next) {
    structures.setQuality(next);
    flora.setQuality(next);
    flora.update(centre);
  }

  setQuality(quality);

  return {
    waterfalls: WATERFALLS,
    fireflyZones: FIREFLY_ZONES,
    setQuality,
    update(dt, time, focus) {
      materials.clock.value = time;
      structures.update(time);
      water.update(time);
      readPoint(focus, centre);
      flora.update(centre);
      terrain.update(centre);
    }
  };
}
