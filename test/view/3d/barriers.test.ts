import { expect, test } from "vitest";
import {
  getPlacedFootprint,
  type PlacedBuilding,
} from "../../../src/engine/board";
import { BuildingDefinition } from "../../../src/engine/gameDefinitions";
import type { ExtensionType } from "../../../src/engine/extensions";
import {
  HEX_SIZE,
  hexToPixel,
  pixelToHex,
  tileKey,
} from "../../../src/engine/hexGeometry";
import {
  getBarrierLayout,
  getBarrierPlacements,
} from "../../../src/view/3d/barriers";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { rotateY } from "../../../src/view/3d/farms";
import { getHighRiseWingTile } from "../../../src/view/3d/highRise";
import { getTowerTileOffset } from "../../../src/view/3d/residentialTower";

const center = { q: 3, r: -2 };

function house(
  type: "AppartmentBuilding" | "HighRise" | "Skyscraper" | "ResidentialTower",
  orientation?: "up" | "down",
): PlacedBuilding {
  return {
    building: BuildingDefinition[type],
    center,
    sequence: 1,
    ...(orientation && { orientation }),
  };
}

function order(
  host: PlacedBuilding,
  extension: ExtensionType,
  tile: number,
  sequence = 2,
): PlacedBuilding {
  return {
    building: BuildingDefinition.Supermarket,
    center: host.center,
    sequence,
    extension,
    host,
    tile,
  };
}

// the corners of the boards on the ground, turned and moved like the set
function getCorners(placement: { x: number; z: number; angle: number }) {
  return getBarrierLayout(HEX_SIZE).flatMap((p) =>
    [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => {
        const moved = rotateY(
          { x: p.x + (sx * p.width) / 2, z: p.z + (sz * p.depth) / 2 },
          placement.angle,
        );
        return { x: placement.x + moved.x, z: placement.z + moved.z };
      }),
    ),
  );
}

function expectInside(host: PlacedBuilding, placement: BarrierPlacementLike) {
  const footprint = getPlacedFootprint(host).map(tileKey);
  for (const corner of getCorners(placement)) {
    expect(footprint).toContain(tileKey(pixelToHex(corner)));
  }
}

type BarrierPlacementLike = { x: number; z: number; angle: number };

test("the boards are two striped boards on two posts within the budget", () => {
  const parts = getBarrierLayout(HEX_SIZE);
  expect(parts.filter(({ color }) => color === "awning")).toHaveLength(3);
  expect(parts.filter(({ color }) => color === "white")).toHaveLength(5);
  expect(buildGeometry(parts).indices.length / 3).toBeLessThanOrEqual(100);
  // scaled with the hex size
  expect(getBarrierLayout(2)[0].height).toBe(2 * parts[0].height);
});

test("the boards of the apartment building stand in front of its ground floor", () => {
  const host = house("AppartmentBuilding");
  const [placement] = getBarrierPlacements([order(host, "Supermarket", 0)]);
  const middle = hexToPixel(center.q, center.r);
  expect(placement.host).toBe("3,-2");
  expect(placement.x).toBeCloseTo(middle.x);
  // the wall face; the boards stand in front of it
  expect(placement.z).toBeCloseTo(middle.z + 0.4);
  expect(placement.angle).toBe(0);
  expectInside(host, placement);
});

for (const type of ["HighRise", "Skyscraper"] as const) {
  test(`the boards stand in front of every wing of the ${type}`, () => {
    const host = house(type);
    const middle = hexToPixel(center.q, center.r);
    const tiles = new Set<string>();
    for (let wing = 0; wing < 6; wing++) {
      const [placement] = getBarrierPlacements([
        order(host, "RetroArcade", wing),
      ]);
      expectInside(host, placement);
      // the boards stand on the tile of their wing
      const offset = getHighRiseWingTile(wing);
      const wingTile = pixelToHex({
        x: middle.x + offset.x,
        z: middle.z + offset.z,
      });
      expect(pixelToHex(placement)).toEqual(wingTile);
      tiles.add(tileKey(wingTile));
    }
    expect(tiles.size).toBe(6);
  });
}

for (const orientation of ["down", "up"] as const) {
  test(`the boards stand in front of every wing of the residential tower (${orientation})`, () => {
    const host = house("ResidentialTower", orientation);
    const points = getPlacedFootprint(host).map((t) => hexToPixel(t.q, t.r));
    const corner = {
      x: points.reduce((sum, p) => sum + p.x, 0) / 3,
      z: points.reduce((sum, p) => sum + p.z, 0) / 3,
    };
    const tiles = new Set<string>();
    for (let wing = 0; wing < 3; wing++) {
      const [placement] = getBarrierPlacements([order(host, "Club", wing)]);
      expectInside(host, placement);
      const offset = getTowerTileOffset(wing, orientation);
      const wingTile = pixelToHex({
        x: corner.x + offset.x,
        z: corner.z + offset.z,
      });
      expect(pixelToHex(placement)).toEqual(wingTile);
      tiles.add(tileKey(wingTile));
    }
    expect(tiles.size).toBe(3);
  });
}

test("two facilities under construction have their own boards and finishing one removes only its boards", () => {
  const host = house("HighRise");
  const first = order(host, "Supermarket", 0, 2);
  const second = order(host, "Club", 4, 3);
  const both = getBarrierPlacements([first, second]);
  expect(both.map(({ tile }) => tile)).toEqual([0, 4]);
  expect(new Set(both.map(({ key }) => key)).size).toBe(2);
  expect(both[0].x).not.toBeCloseTo(both[1].x);
  // the first is finished: its site is gone, the boards of the second stay
  const rest = getBarrierPlacements([second]);
  expect(rest).toEqual([both[1]]);
});

test("extensions that are no ground-floor facilities get no boards", () => {
  const host = house("HighRise");
  expect(getBarrierPlacements([order(host, "ExtraFloors", 0)])).toEqual([]);
});
