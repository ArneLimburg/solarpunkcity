import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// neutral weather: these tests check the concrete rules, not the weather
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

// full work efficiency: the output is exactly 20 concrete
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  // a food source near the camp and enough settlers for all buildings
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(20);
});

function place(q: number, building: Building) {
  const center = { q, r: 5 };
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

// a quarry (storage for the stone), a well and a power plant around the plant
function setUpSupply({
  water = true,
  energy = true,
  quarry = true,
}: { water?: boolean; energy?: boolean; quarry?: boolean } = {}) {
  const { Quarry, Well, HydroPowerPlant } = definitions.BuildingDefinition;
  if (quarry) {
    // the quarry stands in the first mountain row, solar fields next to it give
    // its energy
    board.setBuilding({ q: 12, r: -31 }, Quarry);
    if (energy) {
      for (const q of [11, 12, 13]) {
        board.setBuilding(
          { q, r: -30 },
          definitions.BuildingDefinition.SolarField,
        );
      }
    }
  }
  if (water) {
    place(2, Well);
  }
  if (energy) {
    // pylons connect the plant and the power plant (the well needs no power)
    board.placeBuilding({ q: 2, r: 4 }, definitions.BuildingDefinition.Pylon);
    board.placeBuilding({ q: 3, r: 4 }, definitions.BuildingDefinition.Pylon);
    board.placeBuilding({ q: 4, r: 4 }, HydroPowerPlant);
  }
  return place(3, definitions.BuildingDefinition.ConcretePlant);
}

test("the concrete plant has the specified figures", () => {
  const { ConcretePlant } = definitions.BuildingDefinition;
  expect(ConcretePlant).toMatchObject({
    size: 1,
    ecology: -4,
    cost: { planks: 40, labor: 400 },
    produces: { concrete: 20 },
    consumes: { stone: 46, energy: 7, water: 4, labor: 6 },
    storage: { concrete: 100 },
  });
  expect(definitions.BuildingTypes.ConcretePlant.category).toBe("MATERIALS");
  expect(definitions.isInBuildMenu("ConcretePlant")).toBe(true);
});

test("a concrete plant can be built on any free land tile", () => {
  expect(game.canPlace("ConcretePlant", { q: 1, r: 1 })).toBe(true);
});

test("a concrete plant turns 46 stone into 20 concrete per week", () => {
  const plant = setUpSupply();
  plant.plantStone = 46;
  game.calculateWeek();
  const { resources } = game.getState();
  expect(resources.concrete).toBe(20);
  expect(plant.plantStone).toBe(0);
  // the quarry delivers 50 stone in the same week, into its own stock
  expect(resources.stone).toBe(50);
  expect(game.getBuildingReport(plant.center)).toMatchObject({
    workers: 6,
    produced: { concrete: 20 },
    consumed: { stone: 46, energy: 7, water: 4, labor: 6 },
  });
});

test("a concrete plant without stone produces nothing", () => {
  // without a quarry no stone arrives
  const plant = setUpSupply({ quarry: false });
  game.calculateWeek();
  expect(game.getState().resources.concrete).toBe(0);
  expect(game.getBuildingReport(plant.center)?.status).toBe(
    "missing-resources",
  );
});

test("a concrete plant without water produces nothing and keeps its stone", () => {
  const plant = setUpSupply({ water: false });
  plant.plantStone = 46;
  game.calculateWeek();
  const { resources } = game.getState();
  expect(resources.concrete).toBe(0);
  expect(plant.plantStone).toBe(46);
  expect(game.getBuildingReport(plant.center)?.status).toBe(
    "missing-resources",
  );
});

test("a concrete plant without energy produces nothing and keeps its stone", () => {
  const plant = setUpSupply({ energy: false });
  plant.plantStone = 46;
  game.calculateWeek();
  const { resources } = game.getState();
  expect(resources.concrete).toBe(0);
  expect(game.getBuildingReport(plant.center)?.status).toBe(
    "missing-resources",
  );
  expect(plant.plantStone).toBe(46);
  // the unpowered quarry delivers nothing either
  expect(resources.stone).toBe(0);
});

test("a concrete plant without labor produces nothing and keeps its stone", () => {
  const plant = setUpSupply();
  plant.plantStone = 46;
  game.setPopulation(0);
  game.calculateWeek();
  const { resources } = game.getState();
  expect(resources.concrete).toBe(0);
  expect(plant.plantStone).toBe(46);
  expect(resources.stone).toBe(0);
  expect(game.getBuildingReport(plant.center)?.status).toBe(
    "missing-resources",
  );
});

test("a concrete plant stops at its storage cap", () => {
  const plant = setUpSupply();
  plant.plantStone = 46;
  game.grantResources({ concrete: 90 });
  game.calculateWeek();
  // only 10 of its 20 concrete fit into its own stock
  expect(game.getState().resources.concrete).toBe(100);
  plant.plantStone = 46;
  game.calculateWeek();
  expect(game.getState().resources.concrete).toBe(100);
  expect(game.getBuildingReport(plant.center)?.status).toBe("not-needed");
});

test("a concrete plant lowers the ecology by 4 per tile", () => {
  const tiles = board.getTileBuildings(0).length;
  const before = game.getState().ecology;
  place(3, definitions.BuildingDefinition.ConcretePlant);
  const forest = definitions.BuildingDefinition.Forest.ecology;
  // the plant replaces a forest tile: from +1 to -4
  expect(before - game.getState().ecology).toBeCloseTo(
    ((forest + 4) / (tiles * forest)) * 100,
    5,
  );
});
