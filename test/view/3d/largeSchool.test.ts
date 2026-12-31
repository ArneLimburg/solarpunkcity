import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, type FarmPart } from "../../../src/view/3d/farms";
import { getFarParts } from "../../../src/view/3d/farModel";
import {
  EXTENDED_FLOORS,
  FLOORS,
  getLargeSchoolLayout,
  TILE_CENTERS,
} from "../../../src/view/3d/largeSchool";

const parts = () => getLargeSchoolLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));
const timber = () =>
  byColor("wood")
    .filter((p) => p.shape === "box" && p.height > 0.1)
    .sort((a, b) => a.x - b.x);

describe("the large school model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("a main building on the center tile and a wing on each side", () => {
    const [left, main, right] = timber();
    expect(timber()).toHaveLength(3);
    expect(main.x).toBe(0);
    expect(left.x).toBeCloseTo(-right.x);
    expect(right.x).toBeGreaterThan(Math.sqrt(3) / 2);
    expect(main.width).toBeGreaterThan(left.width);
  });

  test("all buildings have a green roof and two solar panels", () => {
    expect(byColor("moss").filter((p) => p.shape === "prism")).toHaveLength(3);
    const panels = byColor("solar");
    expect(panels).toHaveLength(6);
    expect(panels.every((p) => p.tilt > 0)).toBe(true);
  });

  test("a bell turret, a door and windows face the front", () => {
    expect(byColor("moss").some((p) => p.shape === "cone")).toBe(true);
    expect(byColor("ochre")[0].shape).toBe("cylinder");
    expect(byColor("glass")).toHaveLength(10);
    expect(byColor("darkWood").filter((p) => p.height === 0.16)).toHaveLength(
      1,
    );
  });

  test("a sports field with two goals", () => {
    const field = byColor("plant").find((p) => p.shape === "box")!;
    expect(field.width).toBeGreaterThan(1);
    const posts = byColor("white").filter((p) => p.height === 0.16);
    expect(posts).toHaveLength(4);
    const goals = byColor("white").filter((p) => p.depth === 0.32);
    expect(goals).toHaveLength(2);
    expect(Math.min(...goals.map((g) => g.x))).toBeGreaterThan(
      field.x - field.width / 2,
    );
    expect(Math.max(...goals.map((g) => g.x))).toBeLessThan(
      field.x + field.width / 2,
    );
  });

  test("a schoolyard with trees, benches and a sandbox", () => {
    expect(byColor("gravel").length).toBeGreaterThanOrEqual(2);
    expect(byColor("bark").length).toBeGreaterThanOrEqual(4);
    expect(byColor("plant").filter((p) => p.shape === "sphere").length).toBe(
      byColor("bark").length,
    );
    expect(byColor("plank")).toHaveLength(4); // two benches, seat and back
    expect(byColor("sawdust")).toHaveLength(1);
    expect(byColor("wood").filter((p) => p.height === 0.04)).toHaveLength(4);
  });

  test("every part lies on the seven tiles", () => {
    const corners = (p: FarmPart) =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => ({
          x: p.x + (sx * p.width) / 2,
          z: p.z + (sz * p.depth) / 2,
        })),
      );
    for (const p of parts()) {
      for (const { x, z } of corners(p)) {
        expect(inFootprint(x, z)).toBe(true);
      }
    }
  });

  test("the model stays below 7,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(7000);
    expect(getLargeSchoolLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  describe("extended with three floors", () => {
    const extended = () => getLargeSchoolLayout(1, EXTENDED_FLOORS);
    const of = (color: string) => extended().filter((p) => p.color === color);
    const corners = (p: FarmPart) =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => ({
          x: p.x + (sx * p.width) / 2,
          z: p.z + (sz * p.depth) / 2,
        })),
      );

    test("the layout without the extension is unchanged", () => {
      expect(getLargeSchoolLayout(1, FLOORS, false)).toEqual(parts());
      expect(FLOORS).toBe(1);
      expect(EXTENDED_FLOORS).toBe(3);
    });

    test("three rows of windows, the main building higher than the wings", () => {
      expect(of("glass")).toHaveLength(30);
      const rows = new Set(of("glass").map((p) => p.y.toFixed(3)));
      // the ground row is shared; the upper rows of main and wings differ
      expect(rows.size).toBe(5);
      const bodies = of("wood")
        .filter((p) => p.shape === "box" && p.height > 0.1)
        .sort((a, b) => a.x - b.x);
      const [left, main, right] = bodies;
      expect(main.height).toBeCloseTo(3 * 0.26);
      expect(left.height).toBeCloseTo(3 * 0.22);
      expect(right.height).toBeCloseTo(left.height);
      expect(main.height).toBeGreaterThan(left.height);
      expect(main.width).toBe(timber()[1].width);
    });

    test("roofs, solar panels and the turret sit on top of the third floor", () => {
      const mainTop = 3 * 0.26;
      expect(of("solar")).toHaveLength(6);
      for (const p of of("solar")) {
        expect(p.y).toBeGreaterThan(3 * 0.22);
      }
      for (const p of of("moss").filter((q) => q.shape === "prism")) {
        expect(p.y - p.height / 2).toBeGreaterThanOrEqual(3 * 0.22 - 1e-9);
      }
      const cone = of("moss").find((p) => p.shape === "cone")!;
      expect(cone.y).toBeGreaterThan(mainTop);
      expect(of("ochre")[0].y).toBeGreaterThan(mainTop);
    });

    test("everything lies on the seven tiles, also with the scaffolding", () => {
      for (const layout of [
        extended(),
        getLargeSchoolLayout(1, FLOORS, true),
        getLargeSchoolLayout(1, EXTENDED_FLOORS, true),
      ]) {
        for (const p of layout) {
          for (const { x, z } of corners(p)) {
            expect(inFootprint(x, z)).toBe(true);
          }
        }
        expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(
          7000,
        );
      }
    });

    test("the scaffolding stands in front and leaves the entrance free", () => {
      const plain = parts();
      const scaffolded = getLargeSchoolLayout(1, FLOORS, true);
      const added = scaffolded.slice(plain.length);
      expect(scaffolded.slice(0, plain.length)).toEqual(plain);
      expect(added.length).toBeGreaterThan(0);
      for (const p of added) {
        expect(p.z).toBeGreaterThan(0.1 - 0.15);
        expect(Math.abs(p.x) > 0.14 || p.color === "plank").toBe(true);
      }
      const door = plain.find(
        (p) => p.color === "darkWood" && p.height === 0.16,
      )!;
      for (const p of added) {
        expect(
          Math.abs(p.x - door.x) < p.width / 2 + door.width / 2 &&
            p.z - p.depth / 2 < door.z + door.depth / 2,
        ).toBe(false);
      }
    });

    test("the far model shows the full height", () => {
      const far = getFarParts(extended(), 1);
      expect(Math.max(...far.map((p) => p.y + p.height / 2))).toBeGreaterThan(
        3 * 0.26 + 0.18 - 1e-9,
      );
    });
  });
});
