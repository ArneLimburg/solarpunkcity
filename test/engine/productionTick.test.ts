import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let resources: typeof import("../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  resources = await import("../../src/engine/resources");
});

const noPopulation = {
  countOccupants: () => 0,
  isIdleCinema: () => false,
  isIdleBikeWorkshop: () => false,
  isIdleVenue: () => false,
  isVenue: () => false,
  hasAudience: () => false,
  isSchool: () => false,
};
const SUNNY = { type: "sunny", sun: 1, wind: 1 } as never;

function place(type: keyof typeof definitions.BuildingDefinition, q: number) {
  board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding({ q, r: 0 })!;
}

test("distributeEnergy leaves the surplus and applyEnergy keeps the figures", () => {
  place("SolarField", 2);
  const energy = tick.distributeEnergy(SUNNY, noPopulation);
  expect(energy.produced).toBeGreaterThan(0);
  expect(tick.applyEnergy(energy)).toBe(energy.surplus);
  expect(tick.getEnergyFigures()).toEqual({
    produced: energy.produced,
    used: energy.used,
    buildingsWithoutEnergy: 0,
  });
});

test("an electrolyzer finished after the distribution has no surplus", () => {
  place("SolarField", 1);
  tick.applyEnergy(tick.distributeEnergy(SUNNY, noPopulation));
  const late = place("Electrolyzer", 2);
  const stock = {
    ...resources.emptyResources,
    energy: 100,
    water: 100,
    labor: 10,
  };
  const capacity = { ...resources.emptyResources, hydrogen: 50 };
  tick.runOtherProductions(stock, capacity, 1, noPopulation);
  expect(tick.getReport(late)?.status).toBe("missing-resources");
});

test("produceFood staffs the farms and reports them", () => {
  const farm = place("Farm", 2);
  const { food, workers } = tick.produceFood(10, 1000, 1, 1, 0);
  expect(workers).toBeGreaterThan(0);
  expect(food).toBeGreaterThan(0);
  expect(tick.getReport(farm)?.workers).toBe(workers);
  expect(tick.getWorkSlots()).toHaveLength(1);
});

test("produceFood marks unpowered farms and farms that are not needed", () => {
  const farm = place("Farm", 2);
  const energy = tick.distributeEnergy(SUNNY, noPopulation);
  if (farm.building.consumes.energy > 0) {
    tick.applyEnergy(energy);
    tick.produceFood(10, 1000, 1, 1, 0);
    expect(tick.getReport(farm)?.status).toBe("missing-resources");
  }
  tick.startWeek();
  tick.applyEnergy({ ...energy, unpowered: new Set() });
  tick.produceFood(10, 0, 1, 1, 0);
  expect(tick.getReport(farm)?.status).toBe("not-needed");
});

test("construct delivers wood to a site and reports the builders", () => {
  board.placeBuilding(
    { q: 3, r: 0 },
    definitions.BuildingDefinition.WoodenHouse,
    2,
    0,
  );
  const site = board.getConstructionSites()[0];
  // the orders delivered the wood to the site; construct uses only that
  site.siteWood = site.remainingWood!;
  const stock = { ...resources.emptyResources, wood: 100 };
  const { workers, resources: after } = tick.construct(5, stock);
  expect(workers).toBeGreaterThan(0);
  expect(tick.getBuilders(site)).toBe(workers);
  expect(site.siteWood).toBeLessThan(site.remainingWood! + 1e-9);
  expect(after.wood).toBe(100); // the stock is not touched
  expect(stock.wood).toBe(100);
  expect(tick.getSitesWaitingForWood()).toBe(0);
});

test("deliver fills sites first, then the stock up to the capacity", () => {
  const stock = { ...resources.emptyResources, wood: 1 };
  const after = tick.deliver(stock, [], [], "wood", 10, 5);
  expect(after.wood).toBe(5);
  expect(stock.wood).toBe(1);
});

test("runWoodProductions lets a sawmill saw and reports it", () => {
  const sawmill = place("Sawmill", 2);
  sawmill.sawmillWood = 4;
  const energy = tick.distributeEnergy(SUNNY, noPopulation);
  tick.applyEnergy({ ...energy, unpowered: new Set() });
  const stock = { ...resources.emptyResources, labor: 5, energy: 10 };
  const result = tick.runWoodProductions(
    stock,
    { ...resources.emptyResources, planks: 100, wood: 100 },
    1,
    0,
  );
  expect(result.production).toBe(sawmill.building.consumes.labor);
  expect(result.resources.planks).toBeGreaterThan(0);
  expect(tick.getReport(sawmill)?.workers).toBe(result.production);
});

test("runOtherProductions reports an idle cinema and skips schools", () => {
  const cinema = place("Cinema", 2);
  place("School", 5);
  const result = tick.runOtherProductions(
    { ...resources.emptyResources },
    resources.emptyResources,
    1,
    {
      ...noPopulation,
      isIdleCinema: (placed) => placed === cinema,
      isSchool: (type) => type === "School",
    },
  );
  expect(result.forestry).toBe(0);
  expect(tick.getReport(cinema)?.status).toBe("not-needed");
});

test("runOtherProductions staffs a bike workshop with one worker unless it is not needed", () => {
  const workshop = place("BikeWorkshop", 2);
  const run = (labor: number, idle: boolean) =>
    tick.runOtherProductions(
      { ...resources.emptyResources, labor },
      resources.emptyResources,
      0.5,
      { ...noPopulation, isIdleBikeWorkshop: () => idle },
    );
  expect(run(5, true).forestry).toBe(0);
  expect(tick.getReport(workshop)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(run(5, false).forestry).toBe(1);
  expect(tick.getReport(workshop)).toMatchObject({
    workers: 1,
    consumed: { labor: 1 },
  });
  expect(run(0, false).forestry).toBe(0);
  expect(tick.getReport(workshop)?.workers).toBe(0);
});

test("reportStaffing, workforce and home reports", () => {
  const school = place("School", 2);
  tick.reportStaffing([
    { school, workers: 0, needed: 0 },
    { school: place("School", 5), workers: 0, needed: 2 },
  ]);
  expect(tick.getReport(school)?.status).toBe("not-needed");
  expect(tick.getWorkforce()).toBeUndefined();
  const workforce = {
    food: 1,
    construction: 2,
    maintenance: 1,
    production: 3,
    forestry: 4,
    education: 5,
    transport: 7,
    atHome: 2,
    free: 6,
  };
  tick.setWorkforce(workforce);
  expect(tick.getWorkforce()).toEqual(workforce);
  expect(tick.getHomeReport(school)).toBeUndefined();
  expect(tick.getBuilders(school)).toBe(0);
  expect(tick.getMaterial(definitions.BuildingDefinition.Sawmill)).toBe("wood");
});
