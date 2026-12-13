import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { EMISSIVE_COLORS } from "../../../src/view/3d/farms";
import { getCinemaLayout, getVisitorSpots } from "../../../src/view/3d/cinema";

describe("the cinema model", () => {
  const parts = () => getCinemaLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("a flat timber building with solar panels on the roof", () => {
    expect(byColor("wood").some((p) => p.width > 0.8)).toBe(true);
    const panels = byColor("solar");
    expect(panels).toHaveLength(3);
    for (const panel of panels) {
      expect(panel.tilt).not.toBe(0);
    }
  });

  test("a large emissive sign above the entrance", () => {
    const [sign] = byColor("neon");
    expect(byColor("neon")).toHaveLength(1);
    expect(sign.width).toBeGreaterThan(0.5);
    expect(EMISSIVE_COLORS).toContain("neon");
  });

  test("a canopy with a row of light bulbs", () => {
    const bulbs = byColor("bulb");
    expect(bulbs.length).toBeGreaterThanOrEqual(5);
    expect(new Set(bulbs.map((p) => p.z)).size).toBe(1);
    expect(EMISSIVE_COLORS).toContain("bulb");
    expect(byColor("darkWood").some((p) => p.width > 0.8 && p.z > 0.2)).toBe(
      true,
    );
  });

  test("glass doors and four colored film posters", () => {
    expect(byColor("glass")).toHaveLength(2);
    const posters = ["poppy", "lavender", "sunflower", "plant"].flatMap(
      byColor,
    );
    expect(posters).toHaveLength(4);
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
    expect(getCinemaLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("six visitor spots lie under the canopy and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots).toHaveLength(6);
    const canopy = byColor("darkWood").find((p) => p.width > 0.8 && p.z > 0.2)!;
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
      expect(Math.abs(spot.x - canopy.x)).toBeLessThan(canopy.width / 2);
      expect(Math.abs(spot.z - canopy.z)).toBeLessThan(canopy.depth / 2);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
