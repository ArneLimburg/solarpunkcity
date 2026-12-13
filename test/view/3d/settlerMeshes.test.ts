import { expect, test } from "vitest";
import { NullEngine, Scene, type Mesh } from "@babylonjs/core";
import { createSettlerRenderer } from "../../../src/view/3d/SettlerRenderer";
import { createRoster, syncRoster } from "../../../src/population/residents";

// with the real Babylon meshes (no GPU needed)
test("a figure has at most 250 triangles with its hair cap and 1,000 figures need three meshes", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const renderer = createSettlerRenderer(scene, 1);
  expect(renderer.getTriangleCount()).toBeGreaterThan(0);
  expect(renderer.getTriangleCount()).toBeLessThanOrEqual(250);

  renderer.sync(syncRoster(createRoster(1), 1000));
  expect(renderer.getSettlers()).toHaveLength(1000);
  const meshes = scene.meshes.filter((mesh) =>
    mesh.name.startsWith("settler"),
  ) as Mesh[];
  // body, head, hair caps and the bicycles
  expect(meshes).toHaveLength(4);
  const [body, head, hair, bicycle] = meshes;
  expect(bicycle.getTotalIndices() / 3).toBeLessThanOrEqual(150);
  expect(bicycle.isEnabled()).toBe(false);
  // every settler cycling: one bicycle each, still one more draw call only
  for (const { id } of renderer.getSettlers()) {
    renderer.setCycling(id, true);
  }
  expect(bicycle.thinInstanceCount).toBe(1000);
  expect(bicycle.isEnabled()).toBe(true);
  expect(renderer.getBicycleCount()).toBe(1000);
  const retirees = renderer
    .getSettlers()
    .filter(({ appearance }) => appearance.hair).length;
  for (const mesh of [body, head]) {
    expect(mesh.thinInstanceCount).toBe(1000);
    expect(mesh.isEnabled()).toBe(true);
  }
  // the caps only exist for retirees
  expect(hair.thinInstanceCount).toBe(retirees);
  expect(hair.isEnabled()).toBe(retirees > 0);
  for (const mesh of meshes) {
    expect(mesh.isPickable).toBe(false);
  }

  renderer.sync(syncRoster(createRoster(1), 3));
  expect([body, head].map((mesh) => mesh.thinInstanceCount)).toEqual([3, 3]);
  renderer.sync([]);
  expect(meshes.every((mesh) => !mesh.isEnabled())).toBe(true);
  scene.dispose();
  engine.dispose();
});
