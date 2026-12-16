import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  getMusicSchoolLayout,
  getVisitorSpots,
} from "../../../src/view/3d/musicSchool";

describe("the music school model", () => {
  const parts = () => getMusicSchoolLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("timber building with a glass front", () => {
    expect(byColor("wood").length).toBeGreaterThanOrEqual(3);
    expect(byColor("glass").length).toBeGreaterThanOrEqual(1);
  });

  test("green roof with solar panels", () => {
    expect(byColor("moss")).toHaveLength(1);
    expect(byColor("solar")).toHaveLength(2);
  });

  test("a piano and music stands stand behind the glass", () => {
    const glass = byColor("glass")[0];
    expect(byColor("darkWood").length).toBeGreaterThanOrEqual(4);
    expect(byColor("canvas").length).toBeGreaterThanOrEqual(3);
    for (const p of byColor("canvas")) {
      expect(p.z).toBeLessThan(glass.z);
    }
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
    expect(getMusicSchoolLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("four visitor spots lie inside the tile and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots).toHaveLength(4);
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
