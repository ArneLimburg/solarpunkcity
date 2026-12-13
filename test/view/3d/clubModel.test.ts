import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { getClubLayout, getVisitorSpots } from "../../../src/view/3d/club";

describe("the club model", () => {
  const parts = () => getClubLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("dark timber building with a green roof and solar panels", () => {
    expect(byColor("darkWood").length).toBeGreaterThanOrEqual(4);
    expect(byColor("moss")).toHaveLength(1);
    expect(byColor("solar").length).toBeGreaterThanOrEqual(1);
  });

  test("glass entrance", () => {
    expect(byColor("glass")).toHaveLength(1);
  });

  test("colorful light strips and lamps run along the facade", () => {
    const glass = byColor("glass")[0];
    const strips = parts().filter((p) => /^glow.+/.test(p.color));
    expect(strips.length).toBeGreaterThanOrEqual(2);
    expect(new Set(strips.map((p) => p.color)).size).toBeGreaterThanOrEqual(2);
    for (const strip of strips) {
      expect(strip.z).toBeGreaterThanOrEqual(glass.z);
    }
    for (const color of ["poppy", "sunflower", "lavender", "plant"]) {
      expect(byColor(color).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("the glowing sign with four letters sits above the entrance", () => {
    const sign = byColor("glow").filter((p) => p.width >= 0.4);
    expect(sign).toHaveLength(1);
    const glass = byColor("glass")[0];
    expect(sign[0].y).toBeGreaterThan(glass.y + glass.height / 2);
    const letters = byColor("darkGlass").filter((p) => p.y === sign[0].y);
    expect(letters).toHaveLength(4);
    for (const letter of letters) {
      expect(letter.z).toBeGreaterThan(sign[0].z);
      expect(Math.abs(letter.x)).toBeLessThan(sign[0].width / 2);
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
    expect(getClubLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("six visitor spots lie on the ground in front and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots).toHaveLength(6);
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
      expect(spot.z).toBeGreaterThan(byColor("glass")[0].z);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
