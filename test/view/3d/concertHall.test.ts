import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  getConcertHallLayout,
  getVisitorSpots,
} from "../../../src/view/3d/concertHall";

describe("the concert hall model", () => {
  const parts = () => getConcertHallLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("timber hall with a green roof and solar panels", () => {
    expect(byColor("wood").length).toBeGreaterThanOrEqual(4);
    expect(byColor("moss").length).toBeGreaterThanOrEqual(1);
    expect(byColor("solar").length).toBeGreaterThanOrEqual(1);
  });

  test("tall arched windows of glass", () => {
    const glass = byColor("glass");
    expect(glass.length).toBeGreaterThanOrEqual(6);
    expect(Math.max(...glass.map((p) => p.height))).toBeGreaterThan(0.2);
  });

  test("an entrance with a canopy in front of the hall", () => {
    expect(byColor("barn")).toHaveLength(1);
    const canopy = byColor("moss").find((p) => p.z > 0.1);
    expect(canopy).toBeDefined();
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
    expect(getConcertHallLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("six visitor spots lie in front of the canopy and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots).toHaveLength(6);
    const canopy = byColor("moss").find((p) => p.z > 0.1)!;
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
      expect(spot.z).toBeGreaterThan(canopy.z + canopy.depth / 2);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
