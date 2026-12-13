import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getWaterworksLayout } from "../../../src/view/3d/waterworks";

test("the waterworks has a non-empty, deterministic layout", () => {
  const layout = getWaterworksLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getWaterworksLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("a timber building with a green roof and solar panels", () => {
  const layout = getWaterworksLayout(1);
  expect(layout.some((p) => p.color === "wood" && p.height > 0.2)).toBe(true);
  expect(layout.filter((p) => p.color === "moss")).toHaveLength(1);
  expect(layout.filter((p) => p.color === "solar")).toHaveLength(2);
});

test("two round clarifier basins stand side by side", () => {
  const layout = getWaterworksLayout(1);
  const rims = layout.filter(
    (p) => p.shape === "cylinder" && p.color === "stone",
  );
  expect(rims).toHaveLength(2);
  expect(rims[0].x).toBeLessThan(0);
  expect(rims[1].x).toBeGreaterThan(0);
  expect(layout.filter((p) => p.color === "foam")).toHaveLength(2);
});

test("the intake pipe points to the left side", () => {
  const layout = getWaterworksLayout(1);
  const pipes = layout.filter((p) => p.color === "concrete" && p.tilt > 0);
  expect(pipes).toHaveLength(2);
  const intake = pipes.reduce((a, b) => (a.x < b.x ? a : b));
  expect(intake.x).toBeLessThan(-0.4);
});

test("no part leaves the hex", () => {
  for (const part of getWaterworksLayout(1)) {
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
  const layout = getWaterworksLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getWaterworksLayout(1);
  getWaterworksLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
