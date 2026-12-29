import { describe, expect, test } from "vitest";
import { getTriangle, type Orientation } from "../../../src/engine/board";
import { HEX_SIZE, hexToPixel } from "../../../src/engine/hexGeometry";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { getFarParts } from "../../../src/view/3d/farModel";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { HIGH_RISE_FACILITIES } from "../../../src/view/3d/highRise";
import {
  getTowerFrontLayout,
  getTowerFrontPlacement,
  getTowerTileOffset,
  getTowerVisitorSpots,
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

describe("the fronts of the ground-floor facilities", () => {
  const triangles = (list: ReturnType<typeof parts>) =>
    buildGeometry(list).indices.length / 3;
  const wings = [0, 1, 2];

  // the corners of a front part on the board after the front is moved to its
  // wing and the model is turned
  function corners(
    p: ReturnType<typeof parts>[number],
    tile: number,
    orientation: Orientation,
  ) {
    const { x, z, angle } = getTowerFrontPlacement(tile);
    return [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => {
        const local = {
          x: p.x + (sx * p.width) / 2,
          z: p.z + (sz * p.depth) / 2,
        };
        const moved = rotateY(local, angle);
        return turn(x + moved.x, z + moved.z, orientation);
      }),
    );
  }

  test.each<Orientation>(["down", "up"])(
    "every front fits every wing and stays inside its tile (%s)",
    (orientation) => {
      const tiles = tilesOf(orientation);
      for (const facility of HIGH_RISE_FACILITIES) {
        const front = getTowerFrontLayout(1, facility);
        expect(front.length).toBeGreaterThan(0);
        for (const tile of wings) {
          const center = turn(
            TILE_CENTERS[tile].x,
            TILE_CENTERS[tile].z,
            orientation,
          );
          const own = tiles.find(
            (t) => Math.hypot(t.x - center.x, t.z - center.z) < 1e-9,
          )!;
          for (const p of front) {
            for (const { x, z } of corners(p, tile, orientation)) {
              expect(inHex(x, z, own)).toBe(true);
            }
            expect(p.y + p.height / 2).toBeLessThan(WING_HEIGHT + 0.03);
          }
        }
      }
    },
  );

  test("the front covers the plain window of its wing", () => {
    for (const tile of wings) {
      const { x, z, angle } = getTowerFrontPlacement(tile);
      const backing = getTowerFrontLayout(1, "Club")[0];
      const window = parts().find(
        (p) =>
          p.color === "darkGlass" &&
          p.y < WING_HEIGHT &&
          Math.hypot(p.x - x, p.z - z) < 0.1,
      )!;
      expect(window).toBeDefined();
      const along =
        Math.abs(Math.cos(angle)) > 0.5 ? window.width : window.depth;
      expect(backing.width).toBeGreaterThan(along);
      expect(backing.y - backing.height / 2).toBeLessThanOrEqual(
        window.y - window.height / 2,
      );
      expect(backing.y + backing.height / 2).toBeGreaterThanOrEqual(
        window.y + window.height / 2,
      );
    }
  });

  test("the fronts differ and scale with the hex size", () => {
    const keys = HIGH_RISE_FACILITIES.map((facility) =>
      getTowerFrontLayout(1, facility)
        .map((p) => [p.color, p.x, p.z].join())
        .join(),
    );
    expect(new Set(keys).size).toBe(6);
    expect(getTowerFrontLayout(2, "Club")[0].width).toBe(
      getTowerFrontLayout(1, "Club")[0].width * 2,
    );
  });

  test("the tower with any three fronts has at most 3,000 triangles", () => {
    const list = HIGH_RISE_FACILITIES;
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        for (let c = b + 1; c < list.length; c++) {
          expect(
            triangles([
              ...parts(),
              ...getTowerFrontLayout(1, list[a]),
              ...getTowerFrontLayout(1, list[b]),
              ...getTowerFrontLayout(1, list[c]),
            ]),
          ).toBeLessThanOrEqual(3000);
        }
      }
    }
  });

  test.each<Orientation>(["down", "up"])(
    "the visitors stand in front of their wing, inside its tile, and face it (%s)",
    (orientation) => {
      const tiles = tilesOf(orientation);
      for (const tile of wings) {
        const { spots, heading } = getTowerVisitorSpots(tile, orientation);
        expect(spots).toHaveLength(5);
        const center = getTowerTileOffset(tile, orientation);
        const own = tiles.find(
          (t) => Math.hypot(t.x - center.x, t.z - center.z) < 1e-9,
        )!;
        for (const { x, z } of spots) {
          expect(inHex(x, z, own)).toBe(true);
        }
        // the figure looks from the spot towards the wall of its wing
        const { x, z } = getTowerFrontPlacement(tile);
        const wall = turn(x, z, orientation);
        const toWall = Math.atan2(wall.x - spots[1].x, wall.z - spots[1].z);
        expect(Math.cos(heading - toWall)).toBeGreaterThan(0.9);
      }
    },
  );
});
