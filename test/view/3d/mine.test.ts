import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../../src/engine/board");
let tick: typeof import("../../../src/engine/productionTick");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let resources: typeof import("../../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  tick = await import("../../../src/engine/productionTick");
  definitions = await import("../../../src/engine/gameDefinitions");
  resources = await import("../../../src/engine/resources");
});

const population = {
  countOccupants: () => 0,
  isIdleCinema: () => false,
  isIdleVenue: () => false,
  isIdleBikeWorkshop: () => false,
  isVenue: () => false,
  hasAudience: () => false,
  isSchool: () => false,
};

function placeMine(q: number) {
  board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition.Mine);
  return board.getPlacedBuilding({ q, r: 0 })!;
}

// one week of the other productions with the given labor and ore
function run(labor: number, ore: number, capacity: number) {
  return tick.runOtherProductions(
    { ...resources.emptyResources, labor, ore },
    { ...resources.emptyResources, ore: capacity },
    1,
    population,
  );
}

test("the mine is a production building in the menu with its figures", () => {
  const { Mine } = definitions.BuildingDefinition;
  expect(definitions.BuildingTypes.Mine.category).toBe("MATERIALS");
  expect(definitions.isInBuildMenu("Mine")).toBe(true);
  expect(Mine).toMatchObject({ size: 1, resident: 0, ecology: -4 });
  expect(Mine.cost).toEqual({
    ...resources.emptyResources,
    planks: 30,
    labor: 300,
  });
  expect(Mine.produces).toEqual({ ...resources.emptyResources, ore: 30 });
  expect(Mine.consumes).toEqual({
    ...resources.emptyResources,
    labor: 6,
    energy: 2,
  });
  expect(Mine.storage).toEqual({ ...resources.emptyResources, ore: 100 });
});

test("a mine produces 30 ore per week with labor and energy", () => {
  const mine = placeMine(2);
  const result = run(6, 0, 100);
  expect(result.resources.ore).toBe(30);
  expect(result.resources.labor).toBe(0);
  expect(tick.getReport(mine)).toMatchObject({
    workers: 6,
    produced: { ore: 30 },
    consumed: { labor: 6, energy: 2 },
  });
});

test("a mine without labor produces nothing", () => {
  const mine = placeMine(2);
  const result = run(5, 0, 100);
  expect(result.resources.ore).toBe(0);
  expect(result.resources.labor).toBe(5);
  expect(tick.getReport(mine)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
});

test("a mine without energy produces nothing", () => {
  const mine = placeMine(2);
  tick.applyEnergy({
    networks: [],
    produced: 0,
    used: 0,
    surplus: 0,
    deficit: 2,
    unpowered: new Set([mine]),
    homes: new Map(),
    storages: new Map(),
    stored: new Map(),
    staffed: new Set(),
    storageWorkers: 0,
    fuelCells: new Map(),
    fuelCellWorkers: 0,
    hydrogenUsed: 0,
    electrolyzerSurplus: new Map(),
    verticalFarms: new Map(),
    weather: { type: "Sunny", sun: 1, wind: 1 },
    sources: { solar: 0, wind: 0, hydrogen: 0, pumpedStorage: 0, other: 0 },
  });
  const result = run(6, 0, 100);
  expect(result.resources.ore).toBe(0);
  expect(result.resources.labor).toBe(6);
  expect(tick.getReport(mine)?.status).toBe("missing-resources");
});

test("a partly full ore storage takes only what fits", () => {
  const mine = placeMine(2);
  mine.stock = { ore: 90 };
  const result = run(6, 90, 100);
  expect(result.resources.ore).toBe(100);
  expect(tick.getReport(mine)?.produced.ore).toBe(10);
});

test("a mine with a full ore storage is not needed and keeps its labor", () => {
  const mine = placeMine(2);
  mine.stock = { ore: 100 };
  const result = run(6, 100, 100);
  expect(result.resources.ore).toBe(100);
  expect(result.resources.labor).toBe(6);
  expect(tick.getReport(mine)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});

test("a full stock pauses only its own mine", () => {
  const full = placeMine(2);
  const other = placeMine(3);
  full.stock = { ore: 100 };
  const result = run(12, 100, 200);
  expect(tick.getReport(full)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(tick.getReport(other)).toMatchObject({
    workers: 6,
    produced: { ore: 30 },
  });
  expect(other.stock?.ore).toBe(30);
  expect(full.stock?.ore).toBe(100);
  expect(result.resources.ore).toBe(130);
  expect(result.resources.labor).toBe(6);
});

test("two mines add their storage and work one after the other", async () => {
  placeMine(2);
  placeMine(3);
  const game = await import("../../../src/game/game");
  expect(game.getCapacity().ore).toBe(200);
  const result = run(12, 0, 200);
  expect(result.resources.ore).toBe(60);
});

test("the ore that does not fit elsewhere is lost when a mine is demolished", async () => {
  const game = await import("../../../src/game/game");
  game.grantResources({ planks: 30, ore: 50 });
  expect(game.getCapacity().ore).toBe(0);
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.Mine);
  expect(game.getCapacity().ore).toBe(100);
  const preview = game.getDemolitionPreview(
    board.getPlacedBuilding({ q: 2, r: 0 })!,
  );
  expect(preview.lost.ore).toBe(50);
});
