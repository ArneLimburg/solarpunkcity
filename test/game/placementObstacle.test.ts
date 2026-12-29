import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let areas: typeof import("../../src/engine/areas");
let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  areas = await import("../../src/engine/areas");
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const def = (type: import("../../src/engine/gameDefinitions").BuildingType) =>
  definitions.BuildingDefinition[type];
const at = (q: number, r: number): HexCoordinates => ({ q, r });
const river = () =>
  board.getRiverCourse(board.GRID_RADIUS).find((tile) => tile.r === 0)!;
const sea = () => {
  const q = Array.from({ length: 31 }, (_, i) => i - 15).find(
    (candidate) => areas.getArea(at(candidate, 40)) === "sea",
  )!;
  return at(q, 40);
};
const bigLandType = () =>
  (
    Object.keys(
      definitions.BuildingDefinition,
    ) as (keyof typeof definitions.BuildingDefinition)[]
  ).find((type) => def(type).size === 7 && !def(type).area)!;

test("a land building needs all its tiles on land", () => {
  expect(game.getPlacementObstacle("Well", sea())).toEqual({
    kind: "area",
    area: "land",
    count: 1,
  });
  expect(
    game.getPlacementObstacle(bigLandType(), at(0, board.GRID_RADIUS)),
  ).toEqual({ kind: "area", area: "land", count: 7 });
});

test("a sea building needs the sea, a mountain building the mountains", () => {
  expect(game.getPlacementObstacle("OffshoreWindTurbine", at(0, 0))).toEqual({
    kind: "area",
    area: "sea",
    count: 1,
  });
  expect(game.getPlacementObstacle("Mine", at(0, 0))).toEqual({
    kind: "area",
    area: "mountain",
    count: 1,
  });
  expect(game.getPlacementObstacle("PumpedStorage", at(0, 0))).toEqual({
    kind: "area",
    area: "mountain",
    count: 7,
  });
  expect(game.getPlacementObstacle("OffshoreWindTurbine", sea())).toBe(
    undefined,
  );
});

test("a hydro power plant needs the river", () => {
  expect(game.getPlacementObstacle("HydroPowerPlant", at(1, 1))).toEqual({
    kind: "riverOnly",
  });
  expect(game.getPlacementObstacle("HydroPowerPlant", river())).toBe(undefined);
  board.setBuilding(river(), def("HydroPowerPlant"));
  expect(game.getPlacementObstacle("HydroPowerPlant", river())).toEqual({
    kind: "occupied",
    buildings: [{ type: "HydroPowerPlant", site: false }],
  });
});

test("a bridge needs a bridge site", () => {
  expect(game.getPlacementObstacle("Bridge", at(1, 1))).toEqual({
    kind: "bridgeSite",
  });
  expect(game.getPlacementObstacle("Bridge", river())).toBe(undefined);
  board.placeBuilding(river(), def("Bridge"), 5);
  expect(game.getPlacementObstacle("Bridge", river())).toEqual({
    kind: "occupied",
    buildings: [{ type: "Bridge", site: true }],
  });
});

test("a mine needs the first row or a finished mine next to it", () => {
  expect(game.getPlacementObstacle("Mine", at(5, -31))).toBe(undefined);
  expect(game.getPlacementObstacle("Mine", at(12, -32))).toEqual({
    kind: "mineSite",
    type: "Mine",
  });
  board.setBuilding(at(12, -31), def("Mine"));
  expect(game.getPlacementObstacle("Mine", at(12, -32))).toBe(undefined);
  expect(game.getPlacementObstacle("Mine", at(12, -31))).toEqual({
    kind: "occupied",
    buildings: [{ type: "Mine", site: false }],
  });
});

test("a waterworks stands next to the river, also on a farm", () => {
  const beside = at(river().q + 1, river().r);
  expect(game.getPlacementObstacle("Waterworks", beside)).toBe(undefined);
  expect(game.getPlacementObstacle("Waterworks", at(1, 1))).toEqual({
    kind: "waterworksSite",
  });
  board.setBuilding(at(1, 1), def("OrganicHomestead"));
  expect(game.getPlacementObstacle("Waterworks", at(1, 1))).toEqual({
    kind: "waterworksSite",
  });
});

test("the footprint names every blocking building once, sites marked", () => {
  const center = at(0, -10);
  const footprint = board.getBuildingFootprint(7, center);
  board.setBuilding(footprint[0], def("HydroPowerPlant"));
  board.setBuilding(footprint[1], def("HydroPowerPlant"));
  board.setBuilding(footprint[2], def("Bridge"));
  board.placeBuilding(footprint[3], def("Well"), 5);
  expect(game.getPlacementObstacle(bigLandType(), center)).toEqual({
    kind: "occupied",
    buildings: [
      { type: "HydroPowerPlant", site: false },
      { type: "Bridge", site: false },
      { type: "Well", site: true },
    ],
  });
  expect(game.canPlace(bigLandType(), center)).toBe(false);
});

test("the river is in the way of other buildings", () => {
  expect(game.getPlacementObstacle("Well", river())).toEqual({ kind: "river" });
  const footprint = board.getBuildingFootprint(7, river());
  expect(game.getPlacementObstacle(bigLandType(), river())).toEqual({
    kind: "river",
  });
  board.setBuilding(footprint[footprint.length - 1], def("HydroPowerPlant"));
  expect(game.getPlacementObstacle(bigLandType(), river())?.kind).toBe(
    "occupied",
  );
});

test("large wind turbines keep their distance", () => {
  const { LARGE_WIND_TURBINE_MIN_DISTANCE: distance } = definitions;
  board.setBuilding(at(-4, 0), def("LargeWindTurbine"));
  expect(game.getPlacementObstacle("LargeWindTurbine", at(1, 0))).toEqual({
    kind: "distance",
    distance,
  });
  expect(game.getPlacementObstacle("LargeWindTurbine", at(2, 0))).toBe(
    undefined,
  );
  // on top of another one the reason is the building, not the distance
  expect(game.getPlacementObstacle("LargeWindTurbine", at(-4, 0))?.kind).toBe(
    "occupied",
  );
});

test("offshore wind turbines keep their distance, on top is occupied", () => {
  const start = sea();
  board.placeBuilding(start, def("OffshoreWindTurbine"));
  expect(
    game.getPlacementObstacle("OffshoreWindTurbine", at(start.q, 42)),
  ).toEqual({
    kind: "distance",
    distance: definitions.OFFSHORE_WIND_TURBINE_MIN_DISTANCE,
  });
  expect(game.getPlacementObstacle("OffshoreWindTurbine", start)).toEqual({
    kind: "occupied",
    buildings: [{ type: "OffshoreWindTurbine", site: false }],
  });
});

test("a free land tile has no obstacle", () => {
  expect(game.getPlacementObstacle("Well", at(1, 1))).toBe(undefined);
});
