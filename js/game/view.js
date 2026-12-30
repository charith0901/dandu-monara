import { Quaternion, Vector3 } from 'three';
import { createEffects } from '../effects/index.js';
import { MAX_BOLTS } from '../sim/bolts.js';
import { TAU } from '../sim/math.js';
import { createBolts, createCraft, createPickup, createStage, createWorld } from '../visual/index.js';
import { createChaseCamera } from './camera.js';

const AXIS_Z = new Vector3(0, 0, 1);
const BANK_ANGLE = 0.85;
const SHOWCASE_SHIFT = 6;
const PICKUP_SIGHT = 420;

export function createView(canvas, { quality, ratio }) {
  const stage = createStage(canvas, { quality });
  const world = createWorld(stage.scene, { quality });
  const effects = createEffects(stage.scene, { quality, waterfalls: world.waterfalls, fireflyZones: world.fireflyZones });
  const boltMeshes = createBolts(stage.scene, MAX_BOLTS);
  const boltShown = new Array(MAX_BOLTS).fill(false);
  const camera = createChaseCamera(stage.camera);
  const models = new Map();
  const pickups = new Map();
  const tilt = new Quaternion();
  const engine = new Vector3();
  const enginePoint = [0, 0, 0];
  const attitude = [0, 0, 0, 1];
  const motion = { speed: 0, boost: 0, bank: 0, pitch: 0, roll: 0, shield: 0, alive: true };
  let level = quality;
  let pixelRatio = ratio;

  function resize() {
    stage.resize(window.innerWidth, window.innerHeight, pixelRatio);
  }

  function setQuality(next) {
    pixelRatio = next.ratio;
    if (next.quality !== level) {
      level = next.quality;
      stage.setQuality(level);
      world.setQuality(level);
      effects.setQuality(level);
      for (const { model } of models.values()) model.setQuality(level);
    }
    resize();
  }

  function modelFor(craft) {
    let entry = models.get(craft.slot);
    if (!entry) {
      const model = createCraft({ slot: craft.slot, quality: level });
      stage.scene.add(model.object);
      entry = { model, alive: false };
      models.set(craft.slot, entry);
    }
    return entry;
  }

  function pickupFor({ id, type }) {
    let model = pickups.get(id);
    if (!model) {
      model = createPickup(type);
      stage.scene.add(model.object);
      pickups.set(id, model);
    }
    return model;
  }

  function placeCraft(craft, dt) {
    const entry = modelFor(craft);
    const { model } = entry;
    if (entry.alive && !craft.alive) effects.stopTrail(craft.slot);
    entry.alive = craft.alive;
    model.object.visible = craft.alive;
    if (!craft.alive) return;
    const turn = Math.abs(craft.roll);
    const eased = turn * turn * (3 - 2 * turn) * Math.sign(craft.roll);
    model.object.position.fromArray(craft.p);
    tilt.setFromAxisAngle(AXIS_Z, -craft.bank * BANK_ANGLE - eased * TAU);
    model.object.quaternion.fromArray(craft.q).multiply(tilt);
    motion.speed = craft.speed;
    motion.boost = craft.boost;
    motion.bank = craft.bank;
    motion.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (craft.q[3] * craft.q[0] - craft.q[1] * craft.q[2]))));
    motion.roll = craft.roll;
    motion.shield = craft.shield;
    motion.alive = craft.alive;
    model.update(dt, motion);
    model.engine.getWorldPosition(engine).toArray(enginePoint);
    effects.trail(craft.slot, craft.slot, enginePoint, model.object.quaternion.toArray(attitude), craft.speed, craft.boost);
  }

  function placeBolts(list) {
    list.forEach((bolt, index) => {
      if (bolt.active) boltMeshes.set(index, bolt.p, bolt.q, bolt.slot);
      else if (boltShown[index]) boltMeshes.hide(index);
      boltShown[index] = bolt.active;
    });
    boltMeshes.flush();
  }

  function placePickups(list, dt, time) {
    for (const pickup of list) {
      const model = pickupFor(pickup);
      model.object.position.fromArray(pickup.p);
      model.object.visible = pickup.active && model.object.position.distanceTo(stage.camera.position) < PICKUP_SIGHT;
      if (model.object.visible) model.update(dt, time);
    }
  }

  function draw({ crafts, bolts, pickups: items, focus, mode, dt, time }) {
    for (const craft of crafts) placeCraft(craft, dt);
    placeBolts(bolts);
    placePickups(items, dt, time);
    if (focus) {
      if (mode === 'chase' && focus.alive) camera.chase(focus, dt);
      else camera.circle(focus, dt, mode === 'showcase' ? SHOWCASE_SHIFT : 0);
    }
    const at = focus ? focus.p : enginePoint;
    world.update(dt, time, at);
    effects.update(dt, time, stage.camera);
    stage.update(dt, time, at);
    stage.render();
  }

  function clear() {
    for (const [slot, entry] of models) {
      effects.stopTrail(slot);
      entry.alive = false;
      entry.model.object.visible = false;
    }
    for (const model of pickups.values()) model.object.visible = false;
    boltShown.forEach((shown, index) => shown && boltMeshes.hide(index));
    boltShown.fill(false);
    boltMeshes.flush();
  }

  function warmUp(roster, items) {
    const saved = [];
    for (const craft of roster) modelFor(craft).model.object.position.fromArray(craft.p);
    for (const item of items) pickupFor(item).object.position.fromArray(item.p);
    boltMeshes.set(0, roster[0].p, roster[0].q, 0);
    boltMeshes.flush();
    stage.camera.position.fromArray(roster[0].p);
    world.update(0, 0, roster[0].p);
    stage.update(0, 0, roster[0].p);
    stage.scene.traverse((object) => {
      saved.push([object, object.visible, object.frustumCulled, object.autoUpdate]);
      object.visible = true;
      object.frustumCulled = false;
      if (object.isLOD) object.autoUpdate = false;
    });
    stage.render();
    for (const [object, visible, culled, automatic] of saved) {
      object.visible = visible;
      object.frustumCulled = culled;
      if (object.isLOD) object.autoUpdate = automatic;
    }
    boltMeshes.hide(0);
    clear();
  }

  return { camera, context: stage.renderer.getContext(), lens: stage.camera, effects, draw, clear, warmUp, resize, setQuality };
}
