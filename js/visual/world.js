import { Group, Vector3 } from 'three';
import { FIREFLY_ZONES, WATERFALLS } from './layout.js';
import { plantFlora } from './flora.js';
import { createBatches } from './batches.js';
import { createSightline, sightTarget } from './sightline.js';
import { readPoint } from './stage.js';
import { buildStructures } from './structures.js';
import { buildTerrain } from './terrain.js';
import { createWater } from './water.js';
import { createWorldMaterials } from './worldMaterials.js';

const SHADOW_ZONE = 190;

class StillGroup extends Group {
  updateMatrixWorld(force) {
    if (this.settled && !force) return;
    super.updateMatrixWorld(force);
    this.settled = true;
  }
}

export function createWorld(scene, { quality = 'high' } = {}) {
  const root = new StillGroup();
  root.name = 'world';
  const sightline = createSightline();
  const materials = createWorldMaterials();
  const batches = createBatches(materials);
  const structures = buildStructures(materials, batches);
  const flora = plantFlora(materials.foliage, materials.sight);
  const terrain = buildTerrain(batches, sightline);
  batches.build();
  const water = createWater();
  root.add(batches.group, structures.group, flora.group, water.group);
  root.updateMatrixWorld(true);
  scene.add(root);

  const hideable = [];
  root.traverse(item => {
    if (item.userData.probes) hideable.push({ mesh: item, target: sightTarget(item.userData.probes) });
  });
  const centre = new Vector3(420, 45, 0);

  let shaded = true;
  let primed = false;

  function hideUnseen(renderer, view, camera) {
    if (!primed) {
      primed = true;
      return;
    }
    sightline.lookFrom(camera);
    for (const { mesh, target } of hideable) {
      mesh.visible = mesh.userData.near !== false && (mesh.castShadow || sightline.seesAny(target));
    }
    for (const item of batches.items) {
      const shades = shaded && item.cast && item.spot.distanceTo(centre) - item.radius < SHADOW_ZONE;
      batches.show(item, item.near && (shades || sightline.seesAny(item.target)));
    }
    water.trimRiver(sightline);
    for (const object of scene.children) {
      const { rig, girth } = object.userData;
      if (!rig || !object.visible) continue;
      const { x, y, z } = object.position;
      rig.visible = object.position.distanceTo(centre) < SHADOW_ZONE || sightline.sees(x, y, z, girth);
    }
  }

  scene.onBeforeRender = hideUnseen;

  function setQuality(next) {
    shaded = next !== 'low';
    batches.setQuality(next);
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
      water.update(time);
      readPoint(focus, centre);
      structures.update(time, centre);
      flora.update(centre);
      terrain.update(centre);
    }
  };
}
