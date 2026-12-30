import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, OctahedronGeometry, Quaternion, Vector3 } from 'three';
import { SLOT_COLORS } from '../shared/constants.js';
import { readPoint } from './stage.js';

export function createBolts(scene, max) {
  const geometry = new OctahedronGeometry(1, 1);
  geometry.scale(0.17, 0.17, 2.7);
  const mesh = new InstancedMesh(geometry, new MeshBasicMaterial({ color: 0xffffff }), max);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.name = 'bolts';
  const colors = SLOT_COLORS.map(hex => new Color(hex).lerp(new Color(1, 1, 1), 0.25).multiplyScalar(3.2));
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const live = new Uint8Array(max);
  let dirty = true;
  for (let i = 0; i < max; i++) {
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, colors[0]);
  }
  mesh.count = 0;
  scene.add(mesh);
  return {
    set(index, p, q, slot = 0) {
      readPoint(p, position);
      if (Array.isArray(q) || ArrayBuffer.isView(q)) quaternion.set(q[0], q[1], q[2], q[3]);
      else quaternion.copy(q);
      mesh.setMatrixAt(index, matrix.compose(position, quaternion, scale));
      if (!live[index]) {
        mesh.setColorAt(index, colors[slot % colors.length]);
        mesh.instanceColor.needsUpdate = true;
      }
      live[index] = 1;
      dirty = true;
    },
    hide(index) {
      if (!live[index]) return;
      live[index] = 0;
      mesh.setMatrixAt(index, hidden);
      dirty = true;
    },
    flush() {
      if (!dirty) return;
      dirty = false;
      let count = 0;
      for (let i = 0; i < max; i++) if (live[i]) count = i + 1;
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
