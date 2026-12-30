import { BatchedMesh, Group } from 'three';
import { sightTarget } from './sightline.js';

const ORDER = { stone: -1, bronze: -1, land: 0, meadow: 0 };

export function createBatches(materials) {
  const group = new Group();
  const queues = new Map();
  const items = [];

  function add(kind, geometries, matrix, { cast = false, near = true, probes, spot, radius = 0 }) {
    const key = `${kind}${cast ? '-cast' : ''}`;
    if (!queues.has(key)) queues.set(key, { kind, material: materials[kind], cast, entries: [] });
    const item = { near, cast, target: sightTarget(probes), spot, radius, level: 0, batch: null, id: 0, shapes: null, visible: true };
    queues.get(key).entries.push({ geometries, matrix, item });
    items.push(item);
    return item;
  }

  function build() {
    for (const [name, { kind, material, cast, entries }] of queues) {
      const unique = new Set(entries.flatMap(entry => entry.geometries));
      let vertices = 0;
      let indices = 0;
      for (const geometry of unique) {
        vertices += geometry.attributes.position.count;
        indices += geometry.index.count;
      }
      const batch = new BatchedMesh(entries.length, vertices, indices, material);
      const ids = new Map();
      for (const geometry of unique) ids.set(geometry, batch.addGeometry(geometry));
      for (const { geometries, matrix, item } of entries) {
        item.shapes = geometries.map(geometry => ids.get(geometry));
        item.batch = batch;
        item.id = batch.addInstance(item.shapes[0]);
        batch.setMatrixAt(item.id, matrix);
      }
      for (const geometry of unique) geometry.dispose();
      batch.name = `batch-${name}`;
      batch.frustumCulled = false;
      batch.renderOrder = cast ? -1 : ORDER[kind];
      batch.receiveShadow = true;
      batch.castShadow = cast;
      batch.userData.cast = cast;
      group.add(batch);
    }
    queues.clear();
  }

  return {
    group,
    items,
    add,
    build,
    setLevel(item, level) {
      if (item.level === level) return;
      item.level = level;
      item.batch.setGeometryIdAt(item.id, item.shapes[level]);
    },
    show(item, visible) {
      if (item.visible === visible) return;
      item.visible = visible;
      item.batch.setVisibleAt(item.id, visible);
    },
    setQuality(quality) {
      for (const batch of group.children) {
        batch.castShadow = batch.userData.cast && quality !== 'low';
        batch.receiveShadow = quality !== 'low';
      }
    }
  };
}
