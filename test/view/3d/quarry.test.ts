import { beforeEach, expect, test, vi } from "vitest";
import {
  BuildingDefinition,
  BuildingTypes,
  isInBuildMenu,
} from "../../../src/engine/gameDefinitions";
import { emptyResources } from "../../../src/engine/resources";

// neutral weather: these tests check the quarry, not the weather
vi.mock("../../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

// full work efficiency: the output of the quarry is exactly 50 stone
vi.mock("../../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../../src/engine/board");
let game: typeof import("../../../src/game/game");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  game = await import("../../../src/game/game");
  // a food source near the camp and enough settlers for the quarries
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(10);
});

const stone = () => game.getState().resources.stone;

function placeHydro() {
  const tile = board
    .getRiverCourse(board.GRID_RADIUS)
    .find(({ r }) => r === -10)!;
  board.placeBuilding(tile, BuildingDefinition.HydroPowerPlant);
}

function placeQuarry(q: number) {
  const center = { q, r: 5 };
  board.placeBuilding(center, BuildingDefinition.Quarry);
  return board.getPlacedBuilding(center)!;
}

test("the definition of the quarry", () => {
  expect(BuildingTypes.Quarry.category).toBe("PRODUCTION");
  expect(isInBuildMenu("Quarry")).toBe(true);
  expect(BuildingDefinition.Quarry).toEqual({
    type: "Quarry",
    size: 1,
    resident: 0,
    ecology: -3,
    cost: { ...emptyResources, planks: 20, labor: 200 },
    maxBuilders: 4,
    produces: { ...emptyResources, stone: 50 },
    consumes: { ...emptyResources, labor: 4, energy: 1 },
    storage: { ...emptyResources, stone: 100 },
  });
});

test("a quarry produces 50 stone per week with labor and energy", () => {
  placeHydro();
  const quarry = placeQuarry(-5);
  expect(game.getState().capacity.stone).toBe(100);
  game.calculateWeek();
  expect(stone()).toBe(50);
  expect(game.getBuildingReport(quarry.center)).toEqual({
    workers: 4,
    produced: { ...emptyResources, stone: 50 },
    consumed: { ...emptyResources, labor: 4, energy: 1 },
  });
});

test("a quarry without energy produces nothing", () => {
  const quarry = placeQuarry(-5);
  game.calculateWeek();
  expect(stone()).toBe(0);
  expect(game.getBuildingReport(quarry.center)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
});

test("a quarry without labor produces nothing", () => {
  placeHydro();
  const quarry = placeQuarry(-5);
  game.setPopulation(0);
  game.calculateWeek();
  expect(stone()).toBe(0);
  expect(game.getBuildingReport(quarry.center)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
});

test("a quarry stops at its storage cap and takes only what fits", () => {
  placeHydro();
  const quarry = placeQuarry(-5);
  game.calculateWeek();
  game.calculateWeek();
  expect(stone()).toBe(100);
  game.calculateWeek();
  expect(stone()).toBe(100);
  expect(game.getBuildingReport(quarry.center)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  game.grantResources({ stone: -30 });
  game.calculateWeek();
  expect(stone()).toBe(100);
  expect(game.getBuildingReport(quarry.center)?.produced.stone).toBe(30);
});

test("two quarries add their storage", () => {
  placeHydro();
  placeQuarry(-5);
  placeQuarry(-4);
  expect(game.getState().capacity.stone).toBe(200);
});
