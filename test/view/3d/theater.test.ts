import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  getTheaterLayout,
  getVisitorSpots,
} from "../../../src/view/3d/theater";

describe("the theater model", () => {
  const parts = () => getTheaterLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("timber building with a tall front and a gable", () => {
    expect(byColor("wood").length).toBeGreaterThanOrEqual(4);
    const front = byColor("wood").reduce((a, b) =>
      a.height > b.height ? a : b,
    );
    expect(front.height).toBeGreaterThan(0.4);
    expect(byColor("roof").filter((p) => p.shape === "prism")).toHaveLength(1);
  });

  test("a red curtain motif sits above the entrance", () => {
    const door = byColor("darkGlass")[0];
    const curtain = byColor("awning");
    expect(curtain.length).toBeGreaterThanOrEqual(2);
    for (const p of curtain) {
      expect(p.y).toBeGreaterThan(door.y + door.height / 2);
    }
  });

  test("two lanterns", () => {
    expect(byColor("sunflower")).toHaveLength(2);
  });

  test("green roof with solar panels", () => {
    expect(byColor("moss")).toHaveLength(1);
    expect(byColor("solar").length).toBeGreaterThanOrEqual(1);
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
    expect(getTheaterLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("six visitor spots lie on the forecourt and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots).toHaveLength(6);
    const door = byColor("darkGlass")[0];
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
      expect(spot.z).toBeGreaterThan(door.z);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
