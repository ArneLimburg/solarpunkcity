import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette } from "../../../src/view/3d/farms";
import { getSchoolLayout } from "../../../src/view/3d/school";

const parts = () => getSchoolLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = ({ x, z }: { x: number; z: number }) =>
  Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;
const house = () => byColor("wood").find((p) => p.width === 1)!;

describe("the school model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("the schoolhouse takes about 60 % of the tile width", () => {
    expect(house().width / Math.sqrt(3)).toBeCloseTo(0.6, 1);
    expect(byColor("moss").some((p) => p.shape === "prism")).toBe(true);
  });

  test("two solar panels lie on one roof side", () => {
    const panels = byColor("solar");
    expect(panels).toHaveLength(2);
    expect(panels.every((p) => p.z > house().z)).toBe(true);
    expect(panels.every((p) => p.tilt > 0)).toBe(true);
  });

  test("a bell turret with a bell stands above the entrance", () => {
    const door = byColor("darkWood").find((p) => p.height === 0.16)!;
    const bell = byColor("ochre")[0];
    expect(bell.shape).toBe("cylinder");
    expect(bell.x).toBe(door.x);
    expect(bell.y).toBeGreaterThan(house().height);
    expect(byColor("moss").some((p) => p.shape === "cone")).toBe(true);
  });

  test("a row of windows and a door on the long side", () => {
    const windows = byColor("glass");
    expect(windows).toHaveLength(4);
    expect(new Set(windows.map((p) => p.z)).size).toBe(1);
    expect(windows.every((p) => p.depth < 0.05 && p.shape === "box")).toBe(
      true,
    );
    const door = byColor("darkWood").find((p) => p.height === 0.16)!;
    expect(door.z).toBeCloseTo(windows[0].z);
    for (const w of windows) {
      expect(Math.abs(w.x - door.x)).toBeGreaterThan(
        (w.width + door.width) / 2,
      );
    }
  });

  test("the schoolyard in front of the entrance holds the playground parts", () => {
    const yard = byColor("gravel")[0];
    const door = byColor("darkWood").find((p) => p.height === 0.16)!;
    expect(yard.z).toBeGreaterThan(door.z);
    expect(byColor("bark")).toHaveLength(1); // trunk
    expect(byColor("plant").some((p) => p.shape === "sphere")).toBe(true); // crown
    expect(byColor("plank").length).toBeGreaterThanOrEqual(3); // bench, seat
    // swing: two ropes and a seat
    expect(byColor("canvas")).toHaveLength(2);
    // sandbox: sand and four edge beams
    expect(byColor("sawdust")).toHaveLength(1);
    expect(byColor("wood").filter((p) => p.height === 0.04)).toHaveLength(4);
  });

  test("every part lies within the hex", () => {
    for (const p of parts()) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          expect(
            inHex({ x: p.x + (sx * p.width) / 2, z: p.z + (sz * p.depth) / 2 }),
          ).toBe(true);
        }
      }
    }
  });

  test("the model stays below 1,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(1000);
    expect(getSchoolLayout(2)[0].width).toBe(parts()[0].width * 2);
  });
});
