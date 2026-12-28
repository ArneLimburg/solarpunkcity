import { beforeEach, expect, test, vi } from "vitest";
import { emptyResources } from "../../../src/engine/resources";

// neutral weather: these tests check the storage and construction rules
vi.mock("../../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../../src/engine/board");
let game: typeof import("../../../src/game/game");
let production: typeof import("../../../src/engine/productionTick");
let definitions: typeof import("../../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  game = await import("../../../src/game/game");
  production = await import("../../../src/engine/productionTick");
  definitions = await import("../../../src/engine/gameDefinitions");
});

// the second row: the ring of the plant reaches the mountain edge row
const EDGE_CENTER = { q: 0, r: -29 };

// finished buildings that unlock the plant (planks, concrete and energy)
function unlock() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Sawmill);
  board.setBuilding({ q: 11, r: 0 }, BuildingDefinition.ConcretePlant);
  board.setBuilding({ q: 12, r: 0 }, BuildingDefinition.SolarField);
  board.setBuilding({ q: 13, r: 0 }, BuildingDefinition.Steelworks);
}

// the buildings of these tests are at (1, 5) and (2, 5), next to the plant
function solar(energy: number, q: number) {
  const { SolarField } = definitions.BuildingDefinition;
  board.placeBuilding(
    { q: q + 1, r: 5 },
    {
      ...SolarField,
      produces: { ...emptyResources, energy },
      recycling: undefined,
    },
  );
}

function place() {
  board.placeBuilding(
    { q: 1, r: 7 },
    { ...definitions.BuildingDefinition.PumpedStorage, recycling: undefined },
  );
  return board.getPlacedBuilding({ q: 1, r: 7 })!;
}

const total = () => production.getEnergyStorage().total;

function week(labor?: number) {
  const distribution = game.distributeEnergy(undefined, labor);
  production.applyEnergy(distribution);
  return distribution;
}

test("the pumped storage plant is an energy building in the build menu on seven tiles", () => {
  const plant = definitions.BuildingDefinition.PumpedStorage;
  expect(definitions.BuildingTypes.PumpedStorage.category).toBe("ENERGY");
  expect(definitions.isInBuildMenu("PumpedStorage")).toBe(true);
  expect(plant.size).toBe(7);
  expect(plant.ecology).toBe(-2);
  expect(plant.cost).toEqual({
    ...emptyResources,
    planks: 100,
    concrete: 400,
    steel: 40,
    labor: 2000,
  });
  expect(plant.consumes).toEqual({ ...emptyResources, labor: 2 });
  expect(plant.energyStorage).toEqual({
    capacity: 500,
    charge: 150,
    discharge: 150,
    efficiency: 0.78,
  });
});

test("the plant is only allowed with its center on the second row", () => {
  unlock();
  expect(game.canBuild("PumpedStorage", EDGE_CENTER)).toBe(true);
  expect(game.canBuild("PumpedStorage", { q: 0, r: -28 })).toBe(false);
  expect(game.canBuild("PumpedStorage", { q: 0, r: 0 })).toBe(false);
  // the edge row itself is not the second row
  expect(game.canBuild("PumpedStorage", { q: 0, r: -30 })).toBe(false);
});

test("the construction site takes concrete from the stock", () => {
  unlock();
  game.build("PumpedStorage", EDGE_CENTER);
  const [site] = board.getConstructionSites();
  expect(site.remainingConcrete).toBe(400);
  site.siteWood = 100; // the planks are in the supply of the site
  site.remainingWood = 100;
  site.remainingSteel = 0; // the steel is checked in siteMissing.test.ts
  // without concrete there is no work
  let result = production.construct(20, { ...emptyResources });
  expect(result.workers).toBe(0);
  expect(site.remainingWork).toBe(2000);
  expect(site.remainingConcrete).toBe(400);
  // 20 workers use 20 * 400 / 2000 = 4 concrete
  result = production.construct(20, { ...emptyResources, concrete: 10 });
  expect(result.workers).toBe(20);
  expect(result.resources.concrete).toBe(6);
  expect(site.remainingConcrete).toBe(396);
  // 6 concrete are enough for 30 worker-weeks: 20 builders at most, still 6
  // left for the next week
  result = production.construct(20, { ...emptyResources, concrete: 2 });
  expect(result.workers).toBe(10);
  expect(result.resources.concrete).toBe(0);
  expect(site.remainingWork).toBe(2000 - 20 - 10);
});

test("the plant is finished once all concrete is used", () => {
  unlock();
  game.build("PumpedStorage", EDGE_CENTER);
  const [site] = board.getConstructionSites();
  site.siteWood = 100;
  site.remainingWork = 20;
  site.remainingWood = 100;
  site.remainingConcrete = 4;
  site.remainingSteel = 0;
  const result = production.construct(20, { ...emptyResources, concrete: 4 });
  expect(result.workers).toBe(20);
  expect(result.resources.concrete).toBe(0);
  expect(site.remainingConcrete).toBe(0);
  board.completeSites();
  expect(board.getConstructionSites()).toEqual([]);
  expect(board.getPlacedBuilding(EDGE_CENTER)!.remainingConcrete).toBe(
    undefined,
  );
});

test("it charges 78 % of the surplus up to 150 per week and 500 in total", () => {
  solar(1000, 0);
  place();
  week();
  expect(total().charged).toBe(150);
  expect(total().stored).toBeCloseTo(117);
  for (let i = 0; i < 4; i++) {
    week();
  }
  expect(total().stored).toBeCloseTo(500, 0);
  expect(total().capacity).toBe(500);
  week();
  expect(total().stored).toBe(500);
  expect(total().charged).toBe(0);
});

test("it discharges up to 150 in a deficit week", () => {
  solar(1000, 0);
  place();
  for (let i = 0; i < 6; i++) {
    week();
  }
  board.setBuilding({ q: 1, r: 5 }, definitions.BuildingDefinition.Forest);
  const { BuildingDefinition } = definitions;
  board.placeBuilding(
    { q: 2, r: 5 },
    {
      ...BuildingDefinition.Sawmill,
      consumes: { ...emptyResources, energy: 400 },
      recycling: undefined,
    },
  );
  const consumer = board.getPlacedBuilding({ q: 2, r: 5 })!;
  const distribution = week();
  // 400 are needed, at most 150 come from the plant
  expect(distribution.unpowered.has(consumer)).toBe(true);
  expect(total().discharged).toBe(0);
  board.setBuilding({ q: 2, r: 5 }, BuildingDefinition.Forest);
  board.placeBuilding(
    { q: 2, r: 5 },
    {
      ...BuildingDefinition.Sawmill,
      consumes: { ...emptyResources, energy: 120 },
      recycling: undefined,
    },
  );
  const storedBefore = total().stored;
  week();
  expect(total().discharged).toBe(120);
  expect(total().stored).toBeCloseTo(storedBefore - 120);
  board.setBuilding({ q: 2, r: 5 }, BuildingDefinition.Forest);
  board.placeBuilding(
    { q: 2, r: 5 },
    {
      ...BuildingDefinition.Sawmill,
      consumes: { ...emptyResources, energy: 150 },
      recycling: undefined,
    },
  );
  week();
  expect(total().discharged).toBe(150);
});

test("without its labor it neither charges nor discharges", () => {
  solar(100, 0);
  const placed = place();
  const distribution = week(1); // it needs 2
  expect(distribution.staffed.has(placed)).toBe(false);
  expect(distribution.storageWorkers).toBe(0);
  expect(distribution.surplus).toBe(100);
  expect(total().charged).toBe(0);
  expect(total().stored).toBe(0);
  expect(production.getReport(placed)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  // with its labor it charges
  const staffed = week(2);
  expect(staffed.staffed.has(placed)).toBe(true);
  expect(staffed.storageWorkers).toBe(2);
  expect(total().charged).toBe(100);
  expect(production.getReport(placed)).toMatchObject({ workers: 2 });
  // the stored energy stays without labor
  board.setBuilding({ q: 1, r: 5 }, definitions.BuildingDefinition.Forest);
  week(0);
  expect(total().stored).toBeCloseTo(78);
  expect(total().discharged).toBe(0);
});

test("a weekly tick staffs the plant from the labor of the adults", () => {
  solar(100, 0);
  place();
  const state = game.calculateWeek();
  expect(total().charged).toBe(100);
  expect(state.workforce!.production).toBe(2);
});
