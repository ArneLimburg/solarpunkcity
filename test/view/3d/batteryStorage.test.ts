import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getBatteryStorageLayout } from "../../../src/view/3d/batteryStorage";

test("the battery storage has a non-empty, deterministic layout", () => {
  const layout = getBatteryStorageLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getBatteryStorageLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("two rows of three containers stand under a green roof on six posts", () => {
  const layout = getBatteryStorageLayout(1);
  const containers = layout.filter((p) => p.color === "white");
  expect(containers).toHaveLength(6);
  expect(new Set(containers.map((c) => c.z)).size).toBe(2);
  const posts = layout.filter((p) => p.color === "wood" && p.height > 0.3);
  expect(posts).toHaveLength(6);
  const roof = layout.filter((p) => p.color === "moss");
  expect(roof).toHaveLength(1);
  const containerTop = Math.max(...containers.map((c) => c.y + c.height / 2));
  expect(roof[0].y - roof[0].height / 2).toBeGreaterThan(containerTop);
  expect(layout.some((p) => p.color === "solar")).toBe(true);
});

test("a transformer and a fence belong to the yard", () => {
  const layout = getBatteryStorageLayout(1);
  expect(layout.some((p) => p.color === "stone")).toBe(true);
  const rails = layout.filter((p) => p.color === "wood" && p.height <= 0.1);
  expect(rails).toHaveLength(3);
});

test("no part leaves the hex", () => {
  for (const part of getBatteryStorageLayout(1)) {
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
  const layout = getBatteryStorageLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getBatteryStorageLayout(1);
  getBatteryStorageLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
