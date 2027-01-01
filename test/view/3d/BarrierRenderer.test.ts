import { expect, test } from "vitest";
import { NullEngine, Scene } from "@babylonjs/core";
import type { BarrierPlacement } from "../../../src/view/3d/barriers";
import { createBarrierRenderer } from "../../../src/view/3d/BarrierRenderer";

const placement = (tile: number): BarrierPlacement => ({
  key: `1,1/Supermarket/${tile}`,
  host: "1,1",
  extension: "Supermarket",
  tile,
  x: tile,
  z: 2,
  angle: 0.5,
});

function setup() {
  const scene = new Scene(new NullEngine());
  const lod = { level: "full" as "full" | "far" | undefined };
  const renderer = createBarrierRenderer(scene, () => lod.level);
  return { scene, lod, renderer };
}

test("one set of boards per order is an instance of one template", () => {
  const { scene, renderer } = setup();
  expect(renderer.triangles).toBeLessThanOrEqual(100);
  renderer.sync([placement(0), placement(1)]);
  expect(renderer.getBarriers().map(({ tile }) => tile)).toEqual([0, 1]);
  expect(scene.meshes.filter((m) => m.name === "barriers")).toHaveLength(1);
  // the same order is not shown twice
  renderer.sync([placement(0), placement(1)]);
  expect(renderer.getBarriers()).toHaveLength(2);
  // one is finished or cancelled: only its boards go
  renderer.sync([placement(1)]);
  expect(renderer.getBarriers().map(({ tile }) => tile)).toEqual([1]);
  renderer.sync([]);
  expect(renderer.getBarriers()).toEqual([]);
});

test("the boards are hidden while the house shows its far model", () => {
  const { scene, lod, renderer } = setup();
  renderer.sync([placement(0)]);
  expect(renderer.getBarriers()[0].enabled).toBe(true);
  lod.level = "far";
  scene.onBeforeRenderObservable.notifyObservers(scene);
  expect(renderer.getBarriers()[0].enabled).toBe(false);
  // a set that appears while the far model is shown starts hidden
  renderer.sync([placement(0), placement(1)]);
  expect(renderer.getBarriers()[1].enabled).toBe(false);
  lod.level = "full";
  scene.onBeforeRenderObservable.notifyObservers(scene);
  expect(renderer.getBarriers().every(({ enabled }) => enabled)).toBe(true);
  // nothing changes without a change of the level
  scene.onBeforeRenderObservable.notifyObservers(scene);
  expect(renderer.getBarriers()[0].enabled).toBe(true);
});
