import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import type { PlacedBuilding } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let resources: typeof import("../../src/engine/resources");
let extensions: typeof import("../../src/engine/extensions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  resources = await import("../../src/engine/resources");
  extensions = await import("../../src/engine/extensions");
  game.unlockAll();
  // the settlers' camp grows food of its own
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
  // plenty of water without workers or energy; the oldest building
  board.placeBuilding(
    { q: -10, r: 0 },
    {
      ...definitions.BuildingDefinition.Well,
      produces: { ...resources.emptyResources, water: 1000 },
      consumes: { ...resources.emptyResources },
      recycling: undefined,
    },
  );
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

function place(center: { q: number; r: number }, building: Building) {
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

function farm(q = 0, r = 5) {
  return place({ q, r }, definitions.BuildingDefinition.VerticalFarm);
}

function extended(q = 0, r = 5) {
  const placed = farm(q, r);
  placed.extensions = ["ExtraFloors"];
  return placed;
}

function generator(q: number, r: number, energy: number) {
  return place(
    { q, r },
    {
      ...definitions.BuildingDefinition.SolarField,
      produces: { ...resources.emptyResources, energy },
      recycling: undefined,
    },
  );
}

// plan, distribute energy and produce food like the weekly tick
function run(target: number, labor = 500) {
  tick.startWeek();
  const plan = tick.planVerticalFarms(labor, target, 1, 1, 0);
  const first = tick.distributeEnergy(SUNNY, noPopulation, labor, 0, plan);
  const demand = tick.capVerticalDemand(
    plan,
    first.verticalFarms,
    tick.getMissingFood(labor, target, 1, 1, 0).missingFood,
  );
  const energy = tick.distributeEnergy(SUNNY, noPopulation, labor, 0, demand);
  tick.applyEnergy(energy);
  return tick.produceFood(labor, target, 1, 1, 0);
}

const report = (placed: PlacedBuilding) => tick.getReport(placed)!;

test("the extra floors cost 500 concrete, 300 steel and 4,000 labor, at most 100 builders", () => {
  expect(extensions.getExtensionCost("ExtraFloors", "VerticalFarm")).toEqual({
    wood: 0,
    planks: 0,
    concrete: 500,
    steel: 300,
    labor: 4000,
    maxBuilders: 100,
  });
  expect(extensions.getExtensionCost("ExtraFloors", "Farm")).toBeUndefined();
  expect(extensions.isGroundFloorExtension("ExtraFloors")).toBe(false);
  expect(
    extensions.getExtensionRequiredResources("ExtraFloors", "VerticalFarm"),
  ).toEqual(["concrete", "steel", "labor"]);
});

test("the maximums are 300 food, 20 workers, 300 energy and 20 water before, during and after, and again after the removal", () => {
  const vertical = farm();
  const normal = {
    food: 300,
    workers: 20,
    energy: 300,
    water: 20,
  };
  expect(tick.getFarmMaximums(vertical, 0)).toEqual(normal);
  expect(game.startExtension(vertical, "ExtraFloors")).toBe(true);
  expect(tick.getFarmMaximums(vertical, 0)).toEqual(normal);
  const [site] = board.getExtensionSites();
  site.remainingWork = 0;
  game.finishConstruction();
  expect(vertical.extensions).toEqual(["ExtraFloors"]);
  expect(tick.getFarmMaximums(vertical, 0)).toEqual({
    food: 600,
    workers: 40,
    energy: 600,
    water: 40,
  });
  expect(game.removeExtension(vertical, "ExtraFloors")).toBe(true);
  expect(tick.getFarmMaximums(vertical, 0)).toEqual(normal);
});

test("a finished extension doubles the harvest of a full week", () => {
  const vertical = extended();
  generator(2, 5, 1000);
  const { food, workers } = run(1000);
  expect(food).toBe(600);
  expect(workers).toBe(40);
  expect(report(vertical)).toEqual({
    workers: 40,
    produced: { ...resources.emptyResources, food: 600 },
    consumed: {
      ...resources.emptyResources,
      labor: 40,
      energy: 600,
      water: 40,
    },
  });
});

test("with a gap of 450 food it uses 30 workers, 450 energy and 30 water", () => {
  const vertical = extended();
  generator(2, 5, 1000);
  run(450);
  expect(report(vertical)).toEqual({
    workers: 30,
    produced: { ...resources.emptyResources, food: 450 },
    consumed: {
      ...resources.emptyResources,
      labor: 30,
      energy: 450,
      water: 30,
    },
  });
});

test("with 300 energy it produces 300 food with 20 workers", () => {
  const vertical = extended();
  generator(2, 5, 300);
  run(1000);
  expect(report(vertical)).toMatchObject({
    workers: 20,
    produced: { food: 300 },
    consumed: { energy: 300, water: 20 },
  });
});

test("an extended and a normal farm together cover a gap of 900, oldest first", () => {
  const first = extended();
  const second = farm(5, 5);
  generator(2, 5, 1000);
  generator(3, 5, 1000);
  generator(7, 5, 1000);
  const { food } = run(900);
  expect(food).toBe(900);
  expect(report(first).produced.food).toBe(600);
  expect(report(first).workers).toBe(40);
  expect(report(second).produced.food).toBe(300);
  expect(report(second).workers).toBe(20);
});

test("a normal farm placed first is used first", () => {
  const first = farm();
  const second = extended(5, 5);
  generator(2, 5, 1000);
  generator(3, 5, 1000);
  generator(7, 5, 1000);
  run(500);
  expect(report(first).produced.food).toBe(300);
  expect(report(second).produced.food).toBe(200);
});
