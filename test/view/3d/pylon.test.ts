import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette } from "../../../src/view/3d/farms";
import { PYLON_ARM_Y, getPylonLayout } from "../../../src/view/3d/pylon";

test("the pylon has a non-empty, deterministic layout", () => {
  const layout = getPylonLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getPylonLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("a timber mast with a cross arm, insulators and a flower meadow", () => {
  const layout = getPylonLayout(1);
  expect(layout.some((p) => p.color === "wood" && p.height > 1)).toBe(true);
  expect(
    layout.some((p) => p.color === "darkWood" && p.width > p.depth * 2),
  ).toBe(true);
  expect(layout.filter((p) => p.color === "white")).toHaveLength(3);
  expect(layout.some((p) => p.color === "plant")).toBe(true);
  expect(layout.some((p) => p.color === "poppy")).toBe(true);
  expect(layout.some((p) => p.color === "sunflower")).toBe(true);
  expect(layout.some((p) => p.color === "lavender")).toBe(true);
});

test("the cables hang from the top of the mast, above trees", () => {
  expect(PYLON_ARM_Y).toBeGreaterThan(1);
});

test("the geometry stays within 1,000 triangles", () => {
  const layout = getPylonLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getPylonLayout(1);
  getPylonLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
