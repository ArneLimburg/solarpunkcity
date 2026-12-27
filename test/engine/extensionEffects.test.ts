import { beforeEach, expect, test, vi } from "vitest";
import type { Weather } from "../../src/engine/weather";

let board: typeof import("../../src/engine/board");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
});

const population = {
  countOccupants: () => 0,
  isIdleCinema: () => false,
  isIdleBikeWorkshop: () => false,
  isIdleVenue: () => false,
  isVenue: () => false,
  hasAudience: () => false,
  isSchool: () => false,
};

const weather = (sun: number): Weather => ({ type: "Cloudy", sun, wind: 1 });

function farm(type: "Farm" | "AgroIndustrial", withExtension: boolean) {
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition[type]);
  const placed = board.getPlacedBuilding({ q: 2, r: 5 })!;
  if (withExtension) {
    placed.extensions = ["FieldSolar"];
  }
  return placed;
}

// the food the farm itself produces with the given labor (the settlers camp
// of the starting board produces some too)
function farmFood(placed: ReturnType<typeof farm>, labor: number) {
  tick.produceFood(labor, 1000, 1, 1);
  return tick.getReport(placed)!.produced.food;
}

test.each([
  ["Farm", 1, 6],
  ["Farm", 0.5, 3],
  ["AgroIndustrial", 1, 12],
  ["AgroIndustrial", 0.5, 6],
] as const)(
  "the extension of a %s at sun %s adds %s solar energy",
  (type, sun, energy) => {
    farm(type, true);
    const result = tick.distributeEnergy(weather(sun), population, 0);
    expect(result.produced).toBeCloseTo(energy);
    expect(result.sources.solar).toBeCloseTo(energy);
  },
);

test("a farm without the extension adds no energy", () => {
  farm("Farm", false);
  const result = tick.distributeEnergy(weather(1), population, 0);
  expect(result.produced).toBe(0);
  expect(result.sources.solar).toBe(0);
});

test.each([
  ["Farm", 20, 18],
  ["AgroIndustrial", 60, 54],
] as const)(
  "a staffed %s produces %s, with the extension %s",
  (type, plain, reduced) => {
    const placed = farm(type, false);
    expect(farmFood(placed, 100)).toBeCloseTo(plain);
    placed.extensions = ["FieldSolar"];
    expect(farmFood(placed, 100)).toBeCloseTo(reduced);
    placed.extensions = [];
    expect(farmFood(placed, 100)).toBeCloseTo(plain);
  },
);

test("an extension under construction has no effect", () => {
  const placed = farm("Farm", false);
  board.placeExtension(placed, "FieldSolar");
  expect(tick.distributeEnergy(weather(1), population, 0).produced).toBe(0);
  expect(farmFood(placed, 100)).toBeCloseTo(20);
});

test("the panels of a farm without workers still deliver energy", () => {
  const placed = farm("Farm", true);
  expect(tick.distributeEnergy(weather(1), population, 0).produced).toBe(6);
  expect(farmFood(placed, 0)).toBe(0);
});

test("the reduced food output decides who gets workers first", () => {
  const first = farm("Farm", true);
  board.placeBuilding({ q: 6, r: 5 }, definitions.BuildingDefinition.Farm);
  const second = board.getPlacedBuilding({ q: 6, r: 5 })!;
  tick.produceFood(4, 1000, 1, 1);
  expect(tick.getReport(second)!.workers).toBe(4);
  expect(tick.getReport(first)!.workers).toBe(0);
});

test("extension effects are neutral without extensions", () => {
  expect(
    extensions.getExtensionSolarEnergy(undefined, "OrganicHomestead"),
  ).toBe(0);
  expect(extensions.getExtensionFoodFactor(undefined)).toBe(1);
  expect(extensions.getExtensionSolarEnergy(["FieldSolar"], "Sawmill")).toBe(0);
});
