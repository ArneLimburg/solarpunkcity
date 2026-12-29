import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { getFarParts } from "../../../src/view/3d/farModel";
import {
  EMISSIVE_COLORS,
  FarmPalette,
  rotateY,
  type FarmPart,
} from "../../../src/view/3d/farms";
import {
  BLOCK_HEIGHT,
  EXTENDED_FLOORS,
  FLOOR_HEIGHT,
  FLOORS,
  getVerticalFarmLayout,
  TILE_CENTERS,
} from "../../../src/view/3d/verticalFarm";

const parts = () => getVerticalFarmLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

// the points of a part on the ground plane that must lie on the footprint
function outline(p: FarmPart) {
  const local =
    p.shape === "log" || p.shape === "cylinder"
      ? Array.from({ length: p.shape === "log" ? 6 : 8 }, (_, i) => {
          const angle = (i * 2 * Math.PI) / (p.shape === "log" ? 6 : 8);
          return {
            x: (p.width / 2) * Math.cos(angle),
            z: (p.depth / 2) * Math.sin(angle),
          };
        })
      : [-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => ({
            x: (sx * p.width) / 2,
            z: (sz * p.depth) / 2,
          })),
        );
  return local.map((point) => {
    const turned = rotateY(point, p.rotation);
    return { x: p.x + turned.x, z: p.z + turned.z };
  });
}

describe("the vertical farm model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("ten floors of the same size, about 3 units high", () => {
    expect(FLOORS).toBe(10);
    expect(BLOCK_HEIGHT).toBeCloseTo(3);
    const glass = byColor("glass");
    expect(glass).toHaveLength(7);
    for (const p of glass) {
      expect(p.height).toBeCloseTo(BLOCK_HEIGHT);
    }
    const levels = new Set(
      byColor("glowPink").map((p) => Math.floor(p.y / FLOOR_HEIGHT)),
    );
    expect([...levels].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    // 18 outer edges, a plant row and a light strip on each floor
    expect(byColor("glowPink")).toHaveLength(18 * FLOORS);
    expect(byColor("plant").filter((p) => p.shape === "prism")).toHaveLength(
      18 * FLOORS,
    );
    expect(byColor("wood").filter((p) => p.shape === "log")).toHaveLength(
      7 * FLOORS,
    );
  });

  test("a green strip, a roof with solar panels and planting, ground level details", () => {
    expect(byColor("moss").filter((p) => p.shape === "log")).toHaveLength(14);
    expect(byColor("solar")).toHaveLength(14);
    expect(byColor("plant").filter((p) => p.shape === "sphere")).toHaveLength(
      1,
    );
    expect(byColor("darkWood").filter((p) => p.height < 1)).toHaveLength(1);
    expect(byColor("plank")).toHaveLength(3);
    expect(byColor("white").filter((p) => p.shape === "cylinder")).toHaveLength(
      1,
    );
  });

  test("the light is the only glowing part", () => {
    for (const p of parts().filter((q) => EMISSIVE_COLORS.includes(q.color))) {
      expect(p.color).toBe("glowPink");
    }
  });

  test("every part lies on the seven tiles", () => {
    for (const p of parts()) {
      for (const point of outline(p)) {
        expect(inFootprint(point.x, point.z)).toBe(true);
      }
    }
  });

  test("the model stays below 7,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(7000);
    expect(getVerticalFarmLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  describe("extended with 20 floors", () => {
    const extended = () => getVerticalFarmLayout(1, EXTENDED_FLOORS);
    const height = EXTENDED_FLOORS * FLOOR_HEIGHT;

    test("twice the floors and twice as high with the same outline", () => {
      expect(EXTENDED_FLOORS).toBe(20);
      const glass = extended().filter((p) => p.color === "glass");
      expect(glass).toHaveLength(7);
      for (const p of glass) {
        expect(p.height).toBeCloseTo(2 * BLOCK_HEIGHT);
        expect(p.width).toBeCloseTo(byColor("glass")[0].width);
      }
      const levels = new Set(
        extended()
          .filter((p) => p.color === "glowPink")
          .map((p) => Math.floor(p.y / FLOOR_HEIGHT)),
      );
      expect(levels.size).toBe(20);
      expect(extended().filter((p) => p.color === "glowPink")).toHaveLength(
        18 * EXTENDED_FLOORS,
      );
      expect(
        extended().filter((p) => p.color === "wood" && p.shape === "log"),
      ).toHaveLength((7 * EXTENDED_FLOORS) / 2);
    });

    test("the solar roof sits on top", () => {
      const solar = extended().filter((p) => p.color === "solar");
      expect(solar).toHaveLength(14);
      for (const p of solar) {
        expect(p.y).toBeGreaterThan(height);
      }
    });

    test("every part lies on the seven tiles", () => {
      for (const p of extended()) {
        for (const point of outline(p)) {
          expect(inFootprint(point.x, point.z)).toBe(true);
        }
      }
    });

    test("at most 7,000 triangles, the far model shows the full height", () => {
      expect(buildGeometry(extended()).indices.length / 3).toBeLessThanOrEqual(
        7000,
      );
      const far = getFarParts(extended(), 1);
      expect(Math.max(...far.map((p) => p.y + p.height / 2))).toBeGreaterThan(
        height - 1e-9,
      );
    });
  });

  describe("scaffold", () => {
    const scaffolded = () => getVerticalFarmLayout(1, FLOORS, true);

    test("stands on the roof of the ten floors inside the footprint", () => {
      const added = scaffolded().length - parts().length;
      // a post and two rails on each of the 18 outer edges
      expect(added).toBe(18 * 3);
      for (const p of scaffolded()) {
        for (const point of outline(p)) {
          expect(inFootprint(point.x, point.z)).toBe(true);
        }
      }
      const rails = scaffolded().filter((p) => p.color === "plank" && p.y > 1);
      expect(rails).toHaveLength(18 * 2);
      for (const p of rails) {
        expect(p.y).toBeGreaterThan(BLOCK_HEIGHT);
      }
    });
  });

  test("the far model shows the full height and stays a glass block", () => {
    const far = getFarParts(parts(), 1);
    expect(Math.max(...far.map((p) => p.y + p.height / 2))).toBeGreaterThan(
      BLOCK_HEIGHT - 1e-9,
    );
    expect(far.filter((p) => p.color === "farGlass")).toHaveLength(7);
    expect(far.some((p) => EMISSIVE_COLORS.includes(p.color))).toBe(false);
  });
});
