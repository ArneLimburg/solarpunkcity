import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getQuarryLayout } from "../../../src/view/3d/quarry";

test("the quarry has a non-empty, deterministic layout", () => {
  const layout = getQuarryLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getQuarryLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("the quarry has a rock face, heaps, a belt and an excavator", () => {
  const layout = getQuarryLayout(1);
  expect(layout.filter((part) => part.color === "stone")).not.toHaveLength(0);
  expect(layout.filter((part) => part.color === "gravel")).not.toHaveLength(0);
  expect(
    layout.some((part) => part.color === "darkWood" && part.tilt > 0),
  ).toBe(true);
  expect(layout.filter((part) => part.shape === "sphere")).not.toHaveLength(0);
  expect(layout.some((part) => part.color === "solar")).toBe(true);
  expect(layout.some((part) => part.color === "moss")).toBe(true);
});

test("no part leaves the hex", () => {
  for (const part of getQuarryLayout(1)) {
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

test("the geometry stays within 1,000 triangles", () => {
  const layout = getQuarryLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getQuarryLayout(1);
  getQuarryLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
