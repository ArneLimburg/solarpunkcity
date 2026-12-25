import { beforeEach, expect, test, vi } from "vitest";
import { emptyResources } from "../../src/engine/resources";
import { getWeather } from "../../src/engine/weather";

// Math.random() = 0.5 gives the game seed 2 ** 31
const SEED = 2 ** 31;

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const findWeek = (matches: (week: number) => boolean) =>
  Array.from({ length: 2000 }, (_, week) => week).find(matches)!;

test("the geothermal power plant has the figures of the ticket and is in the menu", () => {
  const { BuildingDefinition, BuildingTypes, isInBuildMenu } = definitions;
  expect(BuildingTypes.GeothermalPowerPlant.category).toBe("ENERGY");
  expect(isInBuildMenu("GeothermalPowerPlant")).toBe(true);
  expect(BuildingDefinition.GeothermalPowerPlant).toEqual({
    type: "GeothermalPowerPlant",
    size: 7,
    resident: 0,
    ecology: -1,
    cost: { ...emptyResources, steel: 100, concrete: 200, labor: 2000 },
    maxBuilders: 20,
    produces: { ...emptyResources, energy: 150 },
    consumes: emptyResources,
  });
});

test.each(["Sunny", "Fog", "Storm"] as const)(
  "a finished geothermal power plant produces exactly 150 energy in a %s week",
  (type) => {
    const week = findWeek((w) => getWeather(SEED, w).type === type);
    board.placeBuilding(
      { q: 1, r: 1 },
      definitions.BuildingDefinition.GeothermalPowerPlant,
    );
    expect(game.distributeEnergy(week).produced).toBe(150);
  },
);

test("a geothermal power plant site uses 100 steel and 200 concrete in total", () => {
  const center = { q: 1, r: 5 };
  const building = definitions.BuildingDefinition.GeothermalPowerPlant;
  board.placeBuilding(center, building, building.cost.labor);
  game.grantResources({ steel: 300, concrete: 500, food: 100 });
  game.setPopulation(60);
  for (let week = 0; week < 400; week++) {
    if (!board.isUnderConstruction(center)) {
      break;
    }
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  expect(board.isUnderConstruction(center)).toBe(false);
  const { resources } = game.getState();
  expect(resources.steel).toBeCloseTo(200);
  expect(resources.concrete).toBeCloseTo(300);
}, 60000);

test("a geothermal power plant cannot be placed off the board or on the river", () => {
  const edge = { q: board.GRID_RADIUS, r: 0 };
  expect(game.canPlace("GeothermalPowerPlant", edge)).toBe(false);
  const river = board.getRiverCourse(board.GRID_RADIUS)[10];
  expect(game.canPlace("GeothermalPowerPlant", river)).toBe(false);
  expect(game.canPlace("GeothermalPowerPlant", { q: 1, r: 1 })).toBe(true);
});
