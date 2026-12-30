import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import { emptyResources } from "../../src/engine/resources";

// neutral weather: these tests check the storage rules, not the weather
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let production: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  production = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
  game.unlockAll();
});

const CENTER = { q: 12, r: -32 };
const NEIGHBOR = { q: 12, r: -30 };

// a plant with a building next to it that produces and consumes energy
function setup() {
  board.placeBuilding(CENTER, definitions.BuildingDefinition.PumpedStorage);
  const plant = board.getPlacedBuilding(CENTER)!;
  const grid: Building = {
    ...definitions.BuildingDefinition.SolarField,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: undefined,
  };
  board.placeBuilding(NEIGHBOR, grid);
  return { plant, grid: board.getPlacedBuilding(NEIGHBOR)!.building };
}

function week() {
  production.applyEnergy(game.distributeEnergy());
  return production.getEnergyStorage().total;
}

function finish(plant: ReturnType<typeof setup>["plant"]) {
  expect(game.startExtension(plant, "LargeBasin")).toBe(true);
  const [site] = board.getExtensionSites();
  site.remainingWork = 0;
  game.finishConstruction();
  expect(plant.extensions).toEqual(["LargeBasin"]);
}

test("the large basin costs 2,000 concrete, 200 steel and 10,000 labor", () => {
  expect(extensions.getExtensionCost("LargeBasin", "PumpedStorage")).toEqual({
    wood: 0,
    planks: 0,
    concrete: 2000,
    steel: 200,
    labor: 10000,
    maxBuilders: 200,
  });
  expect(extensions.getExtensionCost("LargeBasin", "Farm")).toBeUndefined();
  expect(
    extensions.getExtensionRequiredResources("LargeBasin", "PumpedStorage"),
  ).toEqual(["concrete", "steel", "labor"]);
  expect(extensions.isGroundFloorExtension("LargeBasin")).toBe(false);
});

test("an extension without its own storage values leaves those of the building", () => {
  const own = { capacity: 5, charge: 1, discharge: 1, efficiency: 1 };
  expect(extensions.getExtendedEnergyStorage(own, ["FieldSolar"], "Farm")).toBe(
    own,
  );
  expect(
    extensions.getExtendedEnergyStorage(undefined, undefined, "Farm"),
  ).toBeUndefined();
});

test("the plant keeps its values during construction and has the large ones afterwards", () => {
  const { plant, grid } = setup();
  grid.produces.energy = 100;
  expect(week()).toMatchObject({ stored: 78, capacity: 500, charged: 100 });
  expect(game.startExtension(plant, "LargeBasin")).toBe(true);
  expect(week()).toMatchObject({ capacity: 500, charged: 100 });
  const stored = production.getEnergyStorage().total.stored;
  expect(stored).toBeCloseTo(156);
  const [site] = board.getExtensionSites();
  site.remainingWork = 0;
  game.finishConstruction();
  const total = week();
  expect(total.capacity).toBe(8500);
  // the stored energy is kept
  expect(total.stored).toBeCloseTo(stored + 78);
  expect(plant.building.energyStorage!.capacity).toBe(500);
});

test("an empty extended plant is full after one week and covers 8,500 the week after", () => {
  const { plant, grid } = setup();
  finish(plant);
  grid.produces.energy = 10900;
  const distribution = game.distributeEnergy();
  expect(distribution.produced).toBe(10900);
  production.applyEnergy(distribution);
  const full = production.getEnergyStorage().total;
  expect(full.stored).toBe(8500);
  expect(full.charged).toBeGreaterThan(10897);
  expect(full.charged).toBeLessThanOrEqual(10900);
  grid.produces.energy = 0;
  grid.consumes.energy = 8500;
  const second = game.distributeEnergy();
  expect(second.unpowered.size).toBe(0);
  production.applyEnergy(second);
  expect(production.getEnergyStorage().total).toMatchObject({
    stored: 0,
    discharged: 8500,
  });
});

test("after a removal at most 500 energy is left", () => {
  const { plant, grid } = setup();
  finish(plant);
  grid.produces.energy = 10900;
  expect(week().stored).toBe(8500);
  grid.produces.energy = 0;
  expect(game.removeExtension(plant, "LargeBasin")).toBe(true);
  expect(week()).toMatchObject({ stored: 500, capacity: 500 });
});

test("the concrete and steel of the site come from its supply, missing concrete stops the work", () => {
  const { plant } = setup();
  game.setPopulation(40);
  game.grantResources({ food: 100, steel: 200, concrete: 0 });
  expect(game.startExtension(plant, "LargeBasin")).toBe(true);
  const [site] = board.getExtensionSites();
  game.calculateWeek();
  expect(production.getSiteProgress(site)).toMatchObject({
    status: "waitingForMaterials",
    missing: "concrete",
  });
  expect(site.remainingWork).toBe(10000);
  game.grantResources({ concrete: 100, food: 100 });
  game.calculateWeek();
  expect(site.remainingWork).toBeLessThan(10000);
  expect(site.remainingConcrete).toBeLessThan(2000);
  // the granted concrete moved into the supply of the site and was used there
  expect(game.getState().resources.concrete).toBeCloseTo(0);
  expect(2000 - site.remainingConcrete! + site.siteConcrete!).toBeCloseTo(100);
});

test("cancelling gives back the concrete that was not used", () => {
  const { plant } = setup();
  expect(game.startExtension(plant, "LargeBasin")).toBe(true);
  const [site] = board.getExtensionSites();
  // room for the concrete: three concrete plants
  for (const q of [2, 4, 6]) {
    board.placeBuilding(
      { q, r: 5 },
      definitions.BuildingDefinition.ConcretePlant,
    );
  }
  // 300 of 2,000 concrete used or delivered
  site.remainingConcrete = 1700;
  const before = game.getState().resources.concrete;
  expect(game.getCancelExtensionPreview(site).recovered.concrete).toBe(300);
  expect(game.cancelExtension(site)).toBe(true);
  expect(game.getState().resources.concrete).toBe(
    before + Math.min(300, game.getState().capacity.concrete - before),
  );
});

test("the rubble of the concrete comes back when the extension is removed", () => {
  const { plant } = setup();
  finish(plant);
  board.placeBuilding(
    { q: 2, r: 5 },
    definitions.BuildingDefinition.RecyclingYard,
  );
  // 3,220 rubble come back, the yard holds 2,500
  const preview = game.getRemoveExtensionPreview(plant, "LargeBasin");
  expect(preview.recovered).toMatchObject({ rubble: 2500, scrap: 180 });
  expect(preview.lost.rubble).toBe(720);
});
