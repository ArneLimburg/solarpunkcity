import { beforeEach, expect, test, vi } from "vitest";
import { hexToPixel } from "../../src/engine/hexGeometry";
import { getHighRiseWingTile } from "../../src/view/3d/highRise";
import { getTowerTileOffset } from "../../src/view/3d/residentialTower";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let wings: typeof import("../../src/engine/wings");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  wings = await import("../../src/engine/wings");
});

const center = { q: 2, r: 5 };
type House =
  | "AppartmentBuilding"
  | "HighRise"
  | "Skyscraper"
  | "ResidentialTower";

// a finished house, or a construction site of it
function house(type: House, site = false, orientation?: "up" | "down") {
  const building = definitions.BuildingDefinition[type];
  board.placeBuilding(
    center,
    building,
    site ? building.cost.labor : 0,
    0,
    1,
    orientation,
  );
  return board.getPlacedBuilding(center)!;
}

// the tile of a wing of a high-rise or skyscraper
function wingTile(index: number) {
  const offsets = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [-1, 1],
    [1, -1],
    [0, 1],
  ];
  return { q: center.q + offsets[index][0], r: center.r + offsets[index][1] };
}

const obstacle = (reason: string) => ({ kind: "extension", reason });

test("the wings of the axial offsets lie where the models put them", () => {
  const middle = hexToPixel(center.q, center.r);
  for (const type of ["HighRise", "Skyscraper"] as const) {
    const host = house(type);
    for (let index = 0; index < 6; index++) {
      const tile = wingTile(index);
      expect(wings.getWingIndex(host, tile)).toBe(index);
      const point = hexToPixel(tile.q, tile.r);
      const expected = getHighRiseWingTile(index);
      expect(point.x - middle.x).toBeCloseTo(expected.x);
      expect(point.z - middle.z).toBeCloseTo(expected.z);
    }
    board.clearTile(center);
  }
});

test("the wing of a residential tower is its tile, for both orientations", () => {
  for (const orientation of ["down", "up"] as const) {
    const host = house("ResidentialTower", false, orientation);
    const footprint = board.getPlacedFootprint(host);
    const points = footprint.map((tile) => hexToPixel(tile.q, tile.r));
    const corner = {
      x: points.reduce((sum, p) => sum + p.x, 0) / 3,
      z: points.reduce((sum, p) => sum + p.z, 0) / 3,
    };
    const indexes = footprint.map((tile) => wings.getWingIndex(host, tile));
    expect([...indexes].sort()).toEqual([0, 1, 2]);
    footprint.forEach((_, i) => {
      const offset = getTowerTileOffset(indexes[i]!, orientation);
      expect(points[i].x - corner.x).toBeCloseTo(offset.x);
      expect(points[i].z - corner.z).toBeCloseTo(offset.z);
    });
    board.clearTile(center);
  }
});

test("no wing on the center, outside and on other buildings", () => {
  const tower = house("HighRise");
  expect(wings.getWingIndex(tower, center)).toBeUndefined();
  expect(wings.getWingIndex(tower, { q: 0, r: 0 })).toBeUndefined();
  board.clearTile(center);
  const small = house("ResidentialTower");
  expect(wings.getWingIndex(small, { q: 0, r: 0 })).toBeUndefined();
  board.clearTile(center);
  const apartment = house("AppartmentBuilding");
  expect(wings.getWingIndex(apartment, center)).toBeUndefined();
});

test("the order takes the wing of the tapped tile in every house", () => {
  game.unlockAll();
  for (const type of ["HighRise", "Skyscraper"] as const) {
    const host = house(type);
    expect(game.getPlacementObstacle("Supermarket", wingTile(5))).toBe(
      undefined,
    );
    expect(game.getExtensionTarget("Supermarket", wingTile(5))).toEqual({
      host,
      extension: "Supermarket",
      field: 5,
    });
    game.build("Supermarket", wingTile(5));
    game.build("Club", wingTile(2));
    expect(board.getPlacedBuilding(center)).toBe(host);
    expect(
      board.getExtensionSites().map(({ extension, tile }) => [extension, tile]),
    ).toEqual([
      ["Supermarket", 5],
      ["Club", 2],
    ]);
    board.clearTile(center);
  }
  for (const orientation of ["down", "up"] as const) {
    const host = house("ResidentialTower", false, orientation);
    const footprint = board.getPlacedFootprint(host);
    const facilities = ["Supermarket", "Club", "RetroArcade"] as const;
    footprint.forEach((tile, i) => game.build(facilities[i], tile));
    expect(
      board
        .getExtensionSites()
        .map(({ extension, tile }) => [extension, tile])
        .sort(),
    ).toEqual(
      footprint
        .map((tile, i) => [facilities[i], wings.getWingIndex(host, tile)])
        .sort(),
    );
    board.clearTile(center);
  }
});

test("the center tile of a high-rise takes the first free wing", () => {
  game.unlockAll();
  const host = house("HighRise");
  game.build("Supermarket", wingTile(0));
  expect(game.getPlacementObstacle("Club", center)).toBeUndefined();
  game.build("Club", center);
  expect(board.getExtensionSites().map(({ tile }) => tile)).toEqual([0, 1]);
  expect(board.getPlacedBuilding(center)).toBe(host);
});

test("ordering without a tile (panel) takes the first free wing", () => {
  game.unlockAll();
  const host = house("HighRise");
  expect(game.startExtension(host, "Supermarket", 3)).toBe(true);
  expect(game.startExtension(host, "Club")).toBe(true);
  expect(game.startExtension(host, "RetroArcade")).toBe(true);
  expect(board.getExtensionSites().map(({ tile }) => tile)).toEqual([3, 0, 1]);
  // the wing is taken
  expect(game.startExtension(host, "BikeWorkshop", 3)).toBe(false);
});

test("the reasons why a facility does not go into a house", () => {
  game.unlockAll();
  house("HighRise", true);
  expect(game.getPlacementObstacle("Supermarket", wingTile(0))).toEqual(
    obstacle("underConstruction"),
  );
  expect(game.canBuild("Supermarket", wingTile(0))).toBe(false);
  board.clearTile(center);

  const host = house("HighRise");
  game.build("Supermarket", wingTile(0));
  expect(game.getPlacementObstacle("Club", wingTile(0))).toEqual(
    obstacle("wingTaken"),
  );
  expect(game.getPlacementObstacle("Supermarket", wingTile(1))).toEqual(
    obstacle("hasFacility"),
  );
  expect(game.getPlacementObstacle("Supermarket", center)).toEqual(
    obstacle("hasFacility"),
  );
  // a finished facility holds its wing as well
  host.facilities = [
    {
      building: definitions.BuildingDefinition.Club,
      center,
      sequence: 1,
      tile: 1,
      facilityOf: host,
    },
  ];
  expect(game.getPlacementObstacle("RetroArcade", wingTile(1))).toEqual(
    obstacle("wingTaken"),
  );
  board.clearTile(center);

  const tower = house("ResidentialTower");
  const [first, second, third] = board.getPlacedFootprint(tower);
  game.build("Supermarket", first);
  game.build("Club", second);
  game.build("RetroArcade", third);
  expect(game.getPlacementObstacle("MusicSchool", first)).toEqual(
    obstacle("wingTaken"),
  );
  expect(game.startExtension(tower, "MusicSchool")).toBe(false);
  board.clearTile(center);

  const small = house("AppartmentBuilding");
  expect(game.getPlacementObstacle("Cinema", center)).toEqual(
    obstacle("noCinema"),
  );
  expect(game.canBuild("Cinema", center)).toBe(false);
  game.build("Supermarket", center);
  expect(game.getPlacementObstacle("Club", center)).toEqual(
    obstacle("floorFull"),
  );
  expect(small.facilities).toBeUndefined();
});

test("without the resources the order is locked", () => {
  house("HighRise");
  // the cinema needs concrete
  expect(game.getPlacementObstacle("Cinema", wingTile(0))).toEqual(
    obstacle("locked"),
  );
  expect(game.buildExtension("Cinema", wingTile(0))).toBe(false);
});

test("the cinema goes into a high-rise", () => {
  game.unlockAll();
  house("HighRise");
  expect(game.getPlacementObstacle("Cinema", wingTile(4))).toBeUndefined();
});

test("a facility on a building that is no house is built as before", () => {
  game.unlockAll();
  board.placeBuilding(center, definitions.BuildingDefinition.Well);
  expect(game.getExtensionTarget("Supermarket", center)).toBeUndefined();
  expect(
    game.getExtensionTarget("Supermarket", { q: 8, r: 8 }),
  ).toBeUndefined();
});
