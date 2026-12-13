import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getConcretePlantLayout } from "../../../src/view/3d/concretePlant";

test("the concrete plant has a non-empty, deterministic layout", () => {
  const layout = getConcretePlantLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getConcretePlantLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("two silos, a kiln, a mixing tower and a hall with green roof and solar", () => {
  const layout = getConcretePlantLayout(1);
  expect(
    layout.filter((p) => p.shape === "cylinder" && p.color === "concrete"),
  ).toHaveLength(2);
  expect(
    layout.some((p) => p.shape === "cylinder" && p.height > 0.8 && p.tilt > 1),
  ).toBe(true);
  expect(layout.some((p) => p.shape === "prism" && p.color === "moss")).toBe(
    true,
  );
  expect(layout.filter((p) => p.color === "solar").length).toBeGreaterThan(0);
});

test("no part leaves the hex", () => {
  for (const part of getConcretePlantLayout(1)) {
    // a part tilted around X stretches its height along Z
    const halfDepth =
      Math.abs((part.height / 2) * Math.sin(part.tilt)) +
      Math.abs((part.depth / 2) * Math.cos(part.tilt));
    for (const [sx, sz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const corner = rotateY(
        { x: (sx * part.width) / 2, z: sz * halfDepth },
        part.rotation,
      );
      expect(Math.hypot(part.x + corner.x, part.z + corner.z)).toBeLessThan(
        0.8,
      );
    }
  }
});

test("the geometry stays within 1,000 triangles", () => {
  const layout = getConcretePlantLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getConcretePlantLayout(1);
  getConcretePlantLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
