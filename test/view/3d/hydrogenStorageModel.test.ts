import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getHydrogenStorageLayout } from "../../../src/view/3d/hydrogenStorage";

test("the hydrogen storage has a non-empty, deterministic layout", () => {
  const layout = getHydrogenStorageLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getHydrogenStorageLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("two horizontal white tanks on saddles and a hut with a green roof", () => {
  const layout = getHydrogenStorageLayout(1);
  const tanks = layout.filter((p) => p.shape === "log" && p.color === "white");
  expect(tanks).toHaveLength(2);
  for (const tank of tanks) {
    expect(tank.tilt).toBeGreaterThan(0);
  }
  expect(layout.filter((p) => p.color === "stone").length).toBeGreaterThan(4);
  expect(layout.filter((p) => p.color === "wood")).toHaveLength(1);
  expect(layout.filter((p) => p.color === "moss")).toHaveLength(1);
  expect(layout.filter((p) => p.color === "solar")).toHaveLength(1);
});

test("no part leaves the hex", () => {
  for (const part of getHydrogenStorageLayout(1)) {
    for (const [sx, sz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const corner = rotateY(
        { x: (sx * part.width) / 2, z: (sz * part.depth) / 2 },
        part.rotation,
      );
      expect(Math.hypot(part.x + corner.x, part.z + corner.z)).toBeLessThan(
        0.8,
      );
    }
  }
});

test("the geometry stays below 1,000 triangles", () => {
  const layout = getHydrogenStorageLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getHydrogenStorageLayout(1);
  getHydrogenStorageLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
