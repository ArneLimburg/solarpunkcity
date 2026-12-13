import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getBikeWorkshopLayout } from "../../../src/view/3d/bikeWorkshop";

test("the bike workshop has a non-empty, deterministic layout", () => {
  const layout = getBikeWorkshopLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getBikeWorkshopLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("the workshop has a green roof with two solar panels", () => {
  const layout = getBikeWorkshopLayout(1);
  expect(layout.filter((part) => part.color === "solar")).toHaveLength(2);
  expect(layout.filter((part) => part.color === "plant")).toHaveLength(2);
});

test("five bikes stand in the model: one on the stand, four in the rack", () => {
  const layout = getBikeWorkshopLayout(1);
  const wheels = layout.filter((part) => part.shape === "log");
  expect(wheels).toHaveLength(10);
  const colors = ["poppy", "sunflower", "lavender", "moss"];
  for (const color of colors) {
    expect(layout.some((part) => part.color === color)).toBe(true);
  }
});

test("the model needs no glass and no glow, so it stays one opaque mesh", () => {
  for (const part of getBikeWorkshopLayout(1)) {
    expect(["glass", "glow", "glowCyan", "glowYellow"]).not.toContain(
      part.color,
    );
  }
});

test("no part leaves the hex", () => {
  for (const part of getBikeWorkshopLayout(1)) {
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
  const layout = getBikeWorkshopLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getBikeWorkshopLayout(1);
  getBikeWorkshopLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
