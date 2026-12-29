import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getCareCenterLayout } from "../../../src/view/3d/careCenter";

test("the care center has a non-empty, deterministic layout", () => {
  const layout = getCareCenterLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getCareCenterLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("the house has a green roof, two solar panels and a glass door", () => {
  const layout = getCareCenterLayout(1);
  expect(layout.filter((part) => part.color === "solar")).toHaveLength(2);
  expect(layout.filter((part) => part.color === "glass").length).toBe(3);
});

test("the sign shows a red heart and no cross", () => {
  const layout = getCareCenterLayout(1);
  expect(layout.filter((part) => part.color === "poppy")).toHaveLength(5);
  expect(layout.some((part) => part.color === "awning")).toBe(false);
});

test("two cargo bikes stand in the rack", () => {
  const layout = getCareCenterLayout(1);
  expect(layout.filter((part) => part.shape === "log")).toHaveLength(4);
});

test("the ramp rises to the door", () => {
  const ramp = getCareCenterLayout(1).filter(
    (part) => part.color === "plank" && part.tilt > 0,
  );
  expect(ramp).toHaveLength(1);
});

test("no part leaves the hex", () => {
  for (const part of getCareCenterLayout(1)) {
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
  const layout = getCareCenterLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getCareCenterLayout(1);
  getCareCenterLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
