import { expect, test } from "vitest";
import { NullEngine, Scene, type Mesh } from "@babylonjs/core";
import { createSettlerRenderer } from "../../../src/view/3d/SettlerRenderer";
import { createRoster, syncRoster } from "../../../src/population/residents";

// with the real Babylon meshes (no GPU needed)
test(
  "a figure has at most 250 triangles with its hair cap and 1,000 figures need three meshes",
  { timeout: 30_000 },
  () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const renderer = createSettlerRenderer(scene, 1);
    expect(renderer.getTriangleCount()).toBeGreaterThan(0);
    expect(renderer.getTriangleCount()).toBeLessThanOrEqual(250);
    expect(renderer.getMeshCount()).toBe(3);

    renderer.sync(syncRoster(createRoster(1), 1000));
    expect(renderer.getSettlers()).toHaveLength(1000);
    const meshes = scene.meshes.filter((mesh) =>
      mesh.name.startsWith("settler"),
    ) as Mesh[];
    // body, head and the accessories (hair caps and bicycles)
    expect(meshes).toHaveLength(3);
    const [body, head, accessory] = meshes;
    // the hair cap, the bicycle (at most 150 triangles), the cargo bike (at
    // most 200) and the crate (12) share the mesh: one draw call for all
    expect(accessory.getTotalIndices() / 3).toBeLessThanOrEqual(
      150 + 200 + 12 + 100,
    );
    const retirees = renderer
      .getSettlers()
      .filter(({ appearance }) => appearance.hair).length;
    expect(accessory.thinInstanceCount).toBe(retirees);
    expect(accessory.isEnabled()).toBe(retirees > 0);
    // every settler cycling: one bicycle each, still three meshes
    for (const { id } of renderer.getSettlers()) {
      renderer.setCycling(id, true);
    }
    expect(accessory.thinInstanceCount).toBe(retirees + 1000);
    expect(accessory.isEnabled()).toBe(true);
    expect(renderer.getBicycleCount()).toBe(1000);
    for (const mesh of [body, head]) {
      expect(mesh.thinInstanceCount).toBe(1000);
      expect(mesh.isEnabled()).toBe(true);
    }
    for (const mesh of meshes) {
      expect(mesh.isPickable).toBe(false);
    }

    renderer.sync(syncRoster(createRoster(1), 3));
    expect([body, head].map((mesh) => mesh.thinInstanceCount)).toEqual([3, 3]);
    renderer.sync([]);
    expect(meshes.every((mesh) => !mesh.isEnabled())).toBe(true);
    scene.dispose();
    engine.dispose();
  },
);
