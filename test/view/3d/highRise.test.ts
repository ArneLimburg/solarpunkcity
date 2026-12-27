import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { getFarParts } from "../../../src/view/3d/farModel";
import { FarmPalette } from "../../../src/view/3d/farms";
import {
  FLOORS,
  FLOOR_HEIGHT,
  TILE_CENTERS,
  TOWER_HEIGHT,
  TOWER_WIDTH,
  WING_HEIGHT,
  getHighRiseLayout,
} from "../../../src/view/3d/highRise";

const parts = () => getHighRiseLayout(1);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the high-rise model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("the tower has 15 floors of the apartment floor height and is 1.5 wide", () => {
    expect(FLOORS).toBe(15);
    expect(FLOOR_HEIGHT).toBe(0.3);
    expect(TOWER_HEIGHT).toBeCloseTo(4.5);
    const body = parts().find((p) => p.color === "white");
    expect(body?.height).toBeCloseTo(4.5);
    expect(body?.width).toBe(TOWER_WIDTH);
    expect(body?.depth).toBe(TOWER_WIDTH);
  });

  test("one wing with a large window front on each of the six outer tiles", () => {
    const wings = parts().filter(
      (p) => p.color === "plank" && p.height === WING_HEIGHT,
    );
    expect(wings).toHaveLength(6);
    for (const center of TILE_CENTERS.slice(1)) {
      expect(wings.filter((w) => inHex(w.x, w.z, center))).toHaveLength(1);
    }
    const windows = parts().filter(
      (p) => p.color === "darkGlass" && p.y === 0.22,
    );
    expect(windows).toHaveLength(6);
  });

  test("the roofs, balconies and terraces are planted and the roof has solar panels", () => {
    expect(parts().filter((p) => p.color === "solar")).toHaveLength(2);
    expect(parts().filter((p) => p.color === "moss").length).toBeGreaterThan(6);
    expect(
      parts().filter((p) => p.color === "plant" && p.shape === "sphere").length,
    ).toBeGreaterThan(10);
  });

  test("every part lies on the seven tiles", () => {
    for (const p of parts()) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          expect(
            inFootprint(p.x + (sx * p.width) / 2, p.z + (sz * p.depth) / 2),
          ).toBe(true);
        }
      }
    }
  });

  test("the model stays below 4,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(4000);
    expect(getHighRiseLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("the far model shows the full height of the tower", () => {
    const far = getFarParts(parts(), 1);
    const top = Math.max(...far.map((p) => p.y + p.height / 2));
    expect(top).toBeGreaterThanOrEqual(TOWER_HEIGHT);
  });
});
