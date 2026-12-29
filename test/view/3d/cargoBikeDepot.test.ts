import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getCargoBikeDepotLayout } from "../../../src/view/3d/cargoBikeDepot";

test("the depot has a non-empty, deterministic layout", () => {
  const layout = getCargoBikeDepotLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getCargoBikeDepotLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("the hall has a green roof with two solar panels", () => {
  const layout = getCargoBikeDepotLayout(1);
  expect(layout.filter((part) => part.color === "solar")).toHaveLength(2);
  expect(layout.filter((part) => part.color === "plant")).toHaveLength(2);
});

test("four cargo bikes stand in the rack", () => {
  const layout = getCargoBikeDepotLayout(1);
  expect(layout.filter((part) => part.shape === "log")).toHaveLength(8);
  for (const color of ["poppy", "sunflower", "lavender", "moss"]) {
    expect(layout.some((part) => part.color === color)).toBe(true);
  }
});

test("the model needs no glass and no glow, so it stays one opaque mesh", () => {
  for (const part of getCargoBikeDepotLayout(1)) {
    expect(["glass", "glow", "glowCyan", "glowYellow"]).not.toContain(
      part.color,
    );
  }
});

test("no part leaves the hex", () => {
  for (const part of getCargoBikeDepotLayout(1)) {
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
  const layout = getCargoBikeDepotLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getCargoBikeDepotLayout(1);
  getCargoBikeDepotLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
