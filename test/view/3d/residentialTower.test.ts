import { describe, expect, test } from "vitest";
import { getTriangle, type Orientation } from "../../../src/engine/board";
import { HEX_SIZE, hexToPixel } from "../../../src/engine/hexGeometry";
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
  getResidentialTowerLayout,
  getResidentialTowerRotation,
} from "../../../src/view/3d/residentialTower";

const parts = () => getResidentialTowerLayout(1);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;

// the tile centers relative to the shared corner, as the rotated model sees
// them
function tilesOf(orientation: Orientation) {
  const points = getTriangle({ q: 0, r: 0 }, orientation).map((t) =>
    hexToPixel(t.q, t.r),
  );
  const cx = points.reduce((sum, p) => sum + p.x, 0) / 3;
  const cz = points.reduce((sum, p) => sum + p.z, 0) / 3;
  return points.map((p) => ({
    x: (p.x - cx) / HEX_SIZE,
    z: (p.z - cz) / HEX_SIZE,
  }));
}

// a model point as it lies on the board after the rotation of the model
function turn(x: number, z: number, orientation: Orientation) {
  const angle = getResidentialTowerRotation(orientation);
  // Babylon rotates around Y: x' = x cos + z sin, z' = -x sin + z cos
  return {
    x: x * Math.cos(angle) + z * Math.sin(angle),
    z: -x * Math.sin(angle) + z * Math.cos(angle),
  };
}

describe("the residential tower model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("the tower has 9 floors of the apartment floor height, 1.1 wide and 2.7 high", () => {
    expect(FLOORS).toBe(9);
    expect(FLOOR_HEIGHT).toBe(0.3);
    expect(TOWER_HEIGHT).toBeCloseTo(2.7);
    const body = parts().find((p) => p.color === "concrete");
    expect(body?.height).toBeCloseTo(2.7);
    expect(body?.width).toBe(TOWER_WIDTH);
    expect(body?.depth).toBe(TOWER_WIDTH);
  });

  test("a window in a timber frame on every floor above the ground floor", () => {
    const windows = parts().filter(
      (p) => p.color === "darkGlass" && p.y > WING_HEIGHT,
    );
    expect(windows).toHaveLength((FLOORS - 1) * 4);
    const frames = parts().filter(
      (p) => p.color === "wood" && p.height === 0.17,
    );
    expect(frames).toHaveLength(windows.length);
  });

  test("one wing with a window front and a green roof on each tile", () => {
    const wings = parts().filter(
      (p) => p.color === "plank" && p.height === WING_HEIGHT,
    );
    expect(wings).toHaveLength(3);
    for (const center of TILE_CENTERS) {
      expect(wings.filter((w) => inHex(w.x, w.z, center))).toHaveLength(1);
      expect(
        parts().filter(
          (p) => p.color === "moss" && p.y < 0.4 && inHex(p.x, p.z, center),
        ),
      ).toHaveLength(1);
    }
    expect(
      parts().filter((p) => p.color === "darkGlass" && p.y < WING_HEIGHT),
    ).toHaveLength(3);
  });

  test("the tower is planted and has solar panels on the roof", () => {
    expect(parts().filter((p) => p.color === "solar")).toHaveLength(2);
    expect(parts().filter((p) => p.color === "plant").length).toBeGreaterThan(
      10,
    );
  });

  test("paths, trees and bike racks surround the wings", () => {
    expect(parts().filter((p) => p.color === "gravel")).toHaveLength(3);
    expect(
      parts().filter((p) => p.shape === "sphere" && p.y > 0.3 && p.y < 0.5),
    ).toHaveLength(3);
    expect(
      parts().filter((p) => p.color === "stone" && p.height === 0.14),
    ).toHaveLength(8);
  });

  test("the model tiles match the tiles of both orientations", () => {
    expect(tilesOf("down")).toEqual(
      TILE_CENTERS.map(({ x, z }) => ({
        x: expect.closeTo(x) as number,
        z: expect.closeTo(z) as number,
      })),
    );
  });

  test.each<Orientation>(["down", "up"])(
    "every part lies on the three tiles (%s)",
    (orientation) => {
      const tiles = tilesOf(orientation);
      for (const p of parts()) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const { x, z } = turn(
              p.x + (sx * p.width) / 2,
              p.z + (sz * p.depth) / 2,
              orientation,
            );
            expect(tiles.some((tile) => inHex(x, z, tile))).toBe(true);
          }
        }
      }
    },
  );

  test("the model turns half a circle on a triangle pointing up", () => {
    expect(getResidentialTowerRotation("down")).toBe(0);
    expect(getResidentialTowerRotation()).toBe(0);
    expect(getResidentialTowerRotation("up")).toBe(Math.PI);
  });

  test("the model has at most 1,800 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(1800);
    expect(getResidentialTowerLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("the far model shows the full height of the tower", () => {
    const far = getFarParts(parts(), 1);
    const top = Math.max(...far.map((p) => p.y + p.height / 2));
    expect(top).toBeGreaterThanOrEqual(TOWER_HEIGHT);
  });
});
