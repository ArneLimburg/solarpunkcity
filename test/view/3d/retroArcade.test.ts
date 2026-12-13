import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  getRetroArcadeLayout,
  getVisitorSpots,
} from "../../../src/view/3d/retroArcade";

describe("the retro arcade model", () => {
  const parts = () => getRetroArcadeLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("timber building with a green roof and solar panels", () => {
    expect(byColor("wood").length).toBeGreaterThanOrEqual(4);
    expect(byColor("moss")).toHaveLength(1);
    expect(byColor("solar").length).toBeGreaterThanOrEqual(1);
  });

  test("glass front", () => {
    expect(byColor("glass")).toHaveLength(1);
  });

  test("four arcade cabinets lie behind the glass", () => {
    const glass = byColor("glass")[0];
    const cabinets = byColor("darkGlass").filter((p) => p.height > 0.2);
    expect(cabinets).toHaveLength(4);
    for (const cabinet of cabinets) {
      expect(cabinet.z).toBeLessThan(glass.z);
    }
    expect(byColor("lavender")).toHaveLength(4);
  });

  test("the glowing sign with six letters sits above the entrance", () => {
    const glow = byColor("glow");
    expect(glow).toHaveLength(1);
    const glass = byColor("glass")[0];
    expect(glow[0].y).toBeGreaterThan(glass.y + glass.height / 2);
    const letters = byColor("darkGlass").filter((p) => p.y === glow[0].y);
    expect(letters).toHaveLength(6);
    for (const letter of letters) {
      expect(letter.z).toBeGreaterThan(glow[0].z);
      expect(Math.abs(letter.x)).toBeLessThan(glow[0].width / 2);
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
    expect(getRetroArcadeLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("the visitor spots lie on the ground in front and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots.length).toBeGreaterThan(0);
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
      expect(spot.z).toBeGreaterThan(byColor("glass")[0].z);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
