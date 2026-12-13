import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getHydrogenPowerPlantLayout } from "../../../src/view/3d/hydrogenPowerPlant";

test("the hydrogen power plant has a non-empty, deterministic layout", () => {
  const layout = getHydrogenPowerPlantLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getHydrogenPowerPlantLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("two rows of four cabinets stand behind a glass front under a green roof", () => {
  const layout = getHydrogenPowerPlantLayout(1);
  const cabinets = layout.filter((p) => p.color === "white");
  expect(cabinets).toHaveLength(8);
  expect(new Set(cabinets.map((c) => c.z)).size).toBe(2);
  expect(layout.filter((p) => p.color === "glass")).toHaveLength(1);
  const roof = layout.filter((p) => p.color === "moss");
  expect(roof).toHaveLength(1);
  const cabinetTop = Math.max(...cabinets.map((c) => c.y + c.height / 2));
  expect(roof[0].y - roof[0].height / 2).toBeGreaterThan(cabinetTop);
  expect(layout.some((p) => p.color === "solar")).toBe(true);
});

test("a slim stack rises next to the hall", () => {
  const stack = getHydrogenPowerPlantLayout(1).filter(
    (p) => p.shape === "cylinder",
  );
  expect(stack.length).toBeGreaterThan(0);
  expect(Math.max(...stack.map((p) => p.width))).toBeLessThan(0.15);
});

test("no part leaves the hex", () => {
  for (const part of getHydrogenPowerPlantLayout(1)) {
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
  const layout = getHydrogenPowerPlantLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getHydrogenPowerPlantLayout(1);
  getHydrogenPowerPlantLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
