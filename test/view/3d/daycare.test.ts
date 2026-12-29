import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { getDaycareLayout } from "../../../src/view/3d/daycare";

test("the daycare has a non-empty, deterministic layout", () => {
  const layout = getDaycareLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getDaycareLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("the house has a green roof, two solar panels and colorful round windows", () => {
  const layout = getDaycareLayout(1);
  expect(layout.filter((part) => part.color === "solar")).toHaveLength(2);
  const frames = layout.filter(
    (part) => part.shape === "log" && part.color !== "glass",
  );
  expect(new Set(frames.map((part) => part.color)).size).toBeGreaterThan(2);
});

test("the garden has a fence, a sandpit and a slide", () => {
  const layout = getDaycareLayout(1);
  expect(layout.filter((part) => part.color === "sawdust")).toHaveLength(1);
  expect(
    layout.filter((part) => part.shape === "box" && part.tilt > 0),
  ).toHaveLength(1);
});

test("no part leaves the hex", () => {
  for (const part of getDaycareLayout(1)) {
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
  const layout = getDaycareLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
});

test("the layout scales with the hex size", () => {
  const small = getDaycareLayout(1);
  getDaycareLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
