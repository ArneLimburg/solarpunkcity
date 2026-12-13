import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getSteelworksLayout } from "../../../src/view/3d/steelworks";

test("the steelworks has a non-empty, deterministic layout", () => {
  const layout = getSteelworksLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getSteelworksLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("a tall shaft, a hall with three electrodes and a stack of slabs", () => {
  const layout = getSteelworksLayout(1);
  expect(layout.some((p) => p.shape === "cylinder" && p.height >= 0.8)).toBe(
    true,
  );
  expect(layout.filter((p) => p.color === "darkWood")).toHaveLength(3);
  expect(layout.filter((p) => p.color === "moss")).toHaveLength(1);
  expect(layout.filter((p) => p.color === "solar")).toHaveLength(1);
  expect(
    layout.filter((p) => p.shape === "box" && p.color === "stone").length,
  ).toBeGreaterThanOrEqual(4);
});

test("no part leaves the hex", () => {
  for (const part of getSteelworksLayout(1)) {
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
  const layout = getSteelworksLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getSteelworksLayout(1);
  getSteelworksLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
