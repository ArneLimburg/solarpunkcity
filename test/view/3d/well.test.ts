import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getWellLayout } from "../../../src/view/3d/well";

test("the well has a non-empty, deterministic layout", () => {
  const layout = getWellLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getWellLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("a stone curb, a green roof, a solar panel and a trough", () => {
  const layout = getWellLayout(1);
  expect(
    layout.some((p) => p.shape === "cylinder" && p.color === "stone"),
  ).toBe(true);
  expect(layout.some((p) => p.shape === "prism" && p.color === "moss")).toBe(
    true,
  );
  expect(layout.some((p) => p.color === "solar")).toBe(true);
  expect(layout.some((p) => p.shape === "openBox")).toBe(true);
});

test("no part leaves the hex", () => {
  for (const part of getWellLayout(1)) {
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
  const layout = getWellLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getWellLayout(1);
  getWellLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
