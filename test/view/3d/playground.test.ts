import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  getPlaygroundLayout,
  getVisitorSpots,
} from "../../../src/view/3d/playground";

describe("the playground model", () => {
  const parts = () => getPlaygroundLayout(1);
  const byColor = (color: string) => parts().filter((p) => p.color === color);
  const inHex = ({ x, z }: { x: number; z: number }) =>
    Math.abs(x) <= Math.sqrt(3) / 2 + 1e-9 &&
    Math.abs(x) / Math.sqrt(3) + Math.abs(z) <= 1 + 1e-9;

  test("sand ground covers the tile", () => {
    const ground = byColor("sawdust");
    expect(ground).toHaveLength(1);
    expect(ground[0]).toMatchObject({ x: 0, z: 0 });
  });

  test("slide with platform, ladder and chute", () => {
    expect(byColor("foam")).toHaveLength(1);
    // the chute starts at the platform and ends on the ground on the +Z side
    const chute = buildGeometry(byColor("foam")).positions;
    const vertices: { y: number; z: number }[] = [];
    for (let i = 0; i < chute.length; i += 3) {
      vertices.push({ y: chute[i + 1], z: chute[i + 2] });
    }
    const high = vertices.reduce((a, b) => (b.y > a.y ? b : a));
    const low = vertices.reduce((a, b) => (b.y < a.y ? b : a));
    expect(high.y).toBeCloseTo(0.2, 1);
    expect(high.z).toBeLessThan(-0.1);
    expect(low.y).toBeLessThan(0.05);
    expect(low.z).toBeGreaterThan(0.1);
    expect(byColor("plank")[0].y).toBeGreaterThan(0.1); // the platform
    // two ladder rails and three rungs
    expect(
      byColor("wood").filter((p) => p.height === 0.2 && p.width === 0.015),
    ).toHaveLength(2);
    expect(
      byColor("wood").filter((p) => p.height === 0.015 && p.depth === 0.09),
    ).toHaveLength(3);
  });

  test("climbing frame with four posts", () => {
    expect(
      byColor("darkWood").filter((p) => p.width === 0.02 && p.height === 0.22),
    ).toHaveLength(4);
  });

  test("seesaw with a tilted plank on a base", () => {
    expect(byColor("poppy")).toHaveLength(1);
    // the plank runs along Z and one end is clearly higher than the other
    const plank = buildGeometry(byColor("poppy")).positions;
    let minZ = { y: 0, z: Infinity };
    let maxZ = { y: 0, z: -Infinity };
    for (let i = 0; i < plank.length; i += 3) {
      const v = { y: plank[i + 1], z: plank[i + 2] };
      if (v.z < minZ.z) minZ = v;
      if (v.z > maxZ.z) maxZ = v;
    }
    expect(Math.abs(maxZ.y - minZ.y)).toBeGreaterThan(0.03);
    expect(parts().filter((p) => p.shape === "prism")).toHaveLength(1);
  });

  test("roundabout is a disc with a hub and bars", () => {
    expect(byColor("sunflower")[0].shape).toBe("cylinder");
    expect(byColor("stone").length).toBeGreaterThanOrEqual(3);
  });

  test("bench and a tree with a crown", () => {
    expect(byColor("plank").length).toBeGreaterThanOrEqual(3);
    expect(byColor("bark")).toHaveLength(1);
    expect(byColor("plant")).toHaveLength(1);
    expect(byColor("plant")[0].shape).toBe("sphere");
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
    expect(getPlaygroundLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("the visitor spots lie on the ground and scale with the hex size", () => {
    const spots = getVisitorSpots(1);
    expect(spots.length).toBeGreaterThan(0);
    for (const spot of spots) {
      expect(inHex(spot)).toBe(true);
    }
    expect(getVisitorSpots(2)[0].x).toBe(spots[0].x * 2);
  });
});
