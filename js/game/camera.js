import { Quaternion, Vector3 } from 'three';
import { locate, pointOnPath } from '../shared/canyon.js';
import { BOOST_SPEED, CRUISE_SPEED } from '../shared/constants.js';
import { getObstacles } from '../sim/flight.js';
import { approach, clamp } from '../sim/math.js';

const UP = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const WALL_GAP = 2.5;

export function createChaseCamera(camera) {
  const facing = new Quaternion();
  const wanted = new Quaternion();
  const roll = new Quaternion();
  const shift = new Vector3();
  const focus = new Vector3();
  const look = new Vector3();
  let trauma = 0;
  let stretch = 0;
  let lean = 0;
  let fov = 68;
  let orbit = 0;
  let clock = 0;

  function keepInside(position) {
    const place = locate(position.x, position.z);
    if (place.clearance < WALL_GAP) {
      const { outward } = pointOnPath(place.angle);
      const push = (WALL_GAP - place.clearance) * Math.sign(place.lateral);
      position.x -= outward.x * push;
      position.z -= outward.z * push;
    }
    for (const { p, r } of getObstacles()) {
      const reach = r + WALL_GAP;
      if (Math.abs(p[0] - position.x) > reach || Math.abs(p[2] - position.z) > reach) continue;
      shift.fromArray(p);
      const gap = position.distanceTo(shift);
      if (gap < reach) position.sub(shift).multiplyScalar(reach / (gap || 1)).add(shift);
    }
    position.y = clamp(position.y, 1.6, 150);
  }

  function applyShake(dt) {
    trauma = Math.max(0, trauma - dt * 1.7);
    if (trauma <= 0) return;
    const power = trauma * trauma;
    camera.position.x += Math.sin(clock * 71) * power * 0.9;
    camera.position.y += Math.sin(clock * 83 + 1) * power * 0.9;
    roll.setFromAxisAngle(AXIS_Z, Math.sin(clock * 59 + 2) * power * 0.06);
    camera.quaternion.multiply(roll);
  }

  function setFov(value, dt) {
    fov += (value - fov) * approach(4, dt);
    if (Math.abs(camera.fov - fov) < 0.02) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function chase(craft, dt) {
    clock += dt;
    wanted.fromArray(craft.q);
    facing.slerp(wanted, approach(6.5, dt));
    const pace = clamp((craft.speed - CRUISE_SPEED) / (BOOST_SPEED - CRUISE_SPEED), 0, 1);
    stretch += (pace - stretch) * approach(3, dt);
    lean += (craft.bank - lean) * approach(5, dt);
    focus.fromArray(craft.p);
    shift.set(0, 5.4, 12.8 + stretch * 3.5).applyQuaternion(facing);
    camera.position.copy(focus).add(shift);
    keepInside(camera.position);
    look.set(0, 3, -34).applyQuaternion(facing).add(focus);
    camera.up.copy(UP);
    camera.lookAt(look);
    roll.setFromAxisAngle(AXIS_Z, -lean * 0.09);
    camera.quaternion.multiply(roll);
    setFov(68 + stretch * 11, dt);
    applyShake(dt);
  }

  function circle(craft, dt, aside = 0, distance = 17) {
    clock += dt;
    orbit += dt * 0.22;
    focus.lerp(look.fromArray(craft.p), craft.alive ? 1 : approach(3, dt));
    shift.set(Math.sin(orbit) * distance, 3.5 + Math.sin(orbit * 0.7) * 2, Math.cos(orbit) * distance);
    camera.position.copy(focus).add(shift);
    keepInside(camera.position);
    camera.up.copy(UP);
    camera.lookAt(focus);
    if (aside) camera.translateX(-aside);
    setFov(58, dt);
    applyShake(dt);
  }

  function snap(craft) {
    facing.fromArray(craft.q);
    focus.fromArray(craft.p);
    lean = 0;
    stretch = 0;
  }

  return { chase, circle, snap, shake: (amount) => (trauma = Math.min(1, trauma + amount)) };
}
