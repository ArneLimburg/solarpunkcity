import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { getFarParts } from "../../../src/view/3d/farModel";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import {
  FLOORS,
  FLOOR_HEIGHT,
  TILE_CENTERS,
  TOWER_HEIGHT,
  TOWER_WIDTH,
  WING_HEIGHT,
  HIGH_RISE_FACILITIES,
  getHighRiseFrontLayout,
  getHighRiseFrontPlacement,
  getHighRiseLayout,
  getHighRiseVisitorSpots,
  getHighRiseWingTile,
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

describe("the fronts of the facilities", () => {
  const tileOf = getHighRiseWingTile;
  const tiles = [0, 1, 2, 3, 4, 5];
  const triangles = (list: ReturnType<typeof parts>) =>
    buildGeometry(list).indices.length / 3;
  // the front of a facility on the wing of a tile index, relative to the center
  const placed = (
    facility: (typeof HIGH_RISE_FACILITIES)[number],
    tile: number,
  ) => {
    const { x, z, angle } = getHighRiseFrontPlacement(tile);
    return getHighRiseFrontLayout(1, facility).map((p) => {
      const moved = rotateY(p, angle);
      return { ...p, x: x + moved.x, z: z + moved.z };
    });
  };

  test("every tile index has its own outer tile", () => {
    const keys = tiles.map((tile) => `${tileOf(tile).x},${tileOf(tile).z}`);
    expect(new Set(keys).size).toBe(6);
    for (const tile of tiles) {
      const { x, z } = tileOf(tile);
      expect(
        TILE_CENTERS.slice(1).some(
          (center) =>
            Math.abs(center.x - x) < 1e-9 && Math.abs(center.z - z) < 1e-9,
        ),
      ).toBe(true);
    }
  });

  test("each facility fits each wing and stays inside its tile", () => {
    for (const facility of HIGH_RISE_FACILITIES) {
      for (const tile of tiles) {
        const front = placed(facility, tile);
        expect(front.length).toBeGreaterThan(0);
        for (const p of front) {
          expect(inHex(p.x, p.z, tileOf(tile))).toBe(true);
          expect(p.y + p.height / 2).toBeLessThan(WING_HEIGHT + 0.03);
        }
      }
    }
  });

  test("the fronts differ from each other and scale with the hex size", () => {
    const keys = HIGH_RISE_FACILITIES.map((facility) =>
      getHighRiseFrontLayout(1, facility)
        .map((p) => [p.color, p.x, p.z].join())
        .join(),
    );
    expect(new Set(keys).size).toBe(6);
    expect(getHighRiseFrontLayout(2, "Club")[0].width).toBe(
      getHighRiseFrontLayout(1, "Club")[0].width * 2,
    );
  });

  test("each front covers the plain window of its wing", () => {
    for (const tile of tiles) {
      const backing = placed("Club", tile)[0];
      const window = parts().find(
        (p) =>
          p.color === "darkGlass" &&
          Math.hypot(p.x - backing.x, p.z - backing.z) < 0.05,
      );
      expect(window).toBeDefined();
      const along = (p: { width: number; depth: number }) =>
        Math.max(p.width, p.depth);
      expect(along(backing)).toBeGreaterThan(along(window!));
      expect(backing.y - backing.height / 2).toBeLessThanOrEqual(
        window!.y - window!.height / 2,
      );
      expect(backing.y + backing.height / 2).toBeGreaterThanOrEqual(
        window!.y + window!.height / 2,
      );
    }
  });

  test("the cinema has a canopy, a glowing sign and posters", () => {
    const colors = getHighRiseFrontLayout(1, "Cinema").map((p) => p.color);
    expect(colors).toContain("plank");
    expect(colors).toContain("glow");
    expect(colors).toContain("poppy");
    expect(colors).toContain("sunflower");
  });

  test("the high-rise with all six fronts has at most 7,000 triangles", () => {
    const all = [
      ...parts(),
      ...HIGH_RISE_FACILITIES.flatMap((facility, tile) =>
        placed(facility, tile),
      ),
    ];
    expect(triangles(all)).toBeLessThanOrEqual(7000);
  });

  test("the visitors stand in front of their wing, inside its tile, and face it", () => {
    for (const tile of tiles) {
      const { spots, heading } = getHighRiseVisitorSpots(tile);
      expect(spots).toHaveLength(5);
      for (const { x, z } of spots) {
        expect(inHex(x, z, tileOf(tile))).toBe(true);
      }
      // the figure looks from the spot towards the front
      const wing = placed("Club", tile)[0];
      const toFront = Math.atan2(wing.x - spots[1].x, wing.z - spots[1].z);
      expect(Math.cos(heading - toFront)).toBeGreaterThan(0.9);
    }
  });
});
