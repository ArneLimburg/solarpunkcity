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

// a farm with solar panels over the given number of fields (true: all)
function farm(type: "Farm" | "AgroIndustrial", withFields: number | boolean) {
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition[type]);
  const placed = board.getPlacedBuilding({ q: 2, r: 5 })!;
  setFields(placed, withFields);
  return placed;
}

function setFields(
  placed: ReturnType<typeof farm>,
  withFields: number | boolean,
) {
  const count =
    withFields === true
      ? extensions.getFieldCount(placed.building.type)
      : Number(withFields);
  if (count > 0) {
    placed.fields = Array.from({ length: count }, (_, field) => field);
    placed.extensions = placed.fields.map((): "FieldSolar" => "FieldSolar");
  }
}

// the food the farm itself produces with the given labor (the settlers camp
// of the starting board produces some too)
function farmFood(
  placed: ReturnType<typeof farm>,
  labor: number,
  week = SPRING,
) {
  tick.produceFood(labor, 1000, 1, 1, week);
  return tick.getReport(placed)!.produced.food;
}

// a week in the middle of each season (week 0 is 1 January 2030)
const SPRING = 12;
const SUMMER = 26;
const AUTUMN = 39;
const WINTER = 0;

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
  ["Farm", 20, SPRING, 17],
  ["Farm", 20, SUMMER, 22],
  ["Farm", 20, AUTUMN, 17],
  ["Farm", 20, WINTER, 16],
  ["AgroIndustrial", 60, SPRING, 51],
  ["AgroIndustrial", 60, SUMMER, 66],
  ["AgroIndustrial", 60, AUTUMN, 51],
  ["AgroIndustrial", 60, WINTER, 48],
] as const)(
  "a staffed %s produces %s, with the extension %s in week %s",
  (type, plain, week, shaded) => {
    const placed = farm(type, false);
    expect(farmFood(placed, 100, week)).toBeCloseTo(plain);
    setFields(placed, true);
    expect(farmFood(placed, 100, week)).toBeCloseTo(shaded);
    placed.extensions = [];
    expect(farmFood(placed, 100, week)).toBeCloseTo(plain);
  },
);

test.each([
  [SPRING, 18.5],
  [SUMMER, 21],
  [AUTUMN, 18.5],
  [WINTER, 18],
] as const)(
  "a farm with half of the fields in week %s gives %s",
  (week, food) => {
    const placed = farm("Farm", 3);
    expect(farmFood(placed, 100, week)).toBeCloseTo(food);
  },
);

test("the season changes exactly at the borders of the months", () => {
  // the last and first week of the months before and after each border
  const seasonOf = (week: number) =>
    extensions.getExtensionFoodFactor(
      [
        "FieldSolar",
        "FieldSolar",
        "FieldSolar",
        "FieldSolar",
        "FieldSolar",
        "FieldSolar",
      ],
      "Farm",
      week,
    );
  const changes: number[] = [];
  for (let week = 1; week < 52; week++) {
    if (seasonOf(week) !== seasonOf(week - 1)) changes.push(week);
  }
  // the weeks of 5 March, 4 June, 3 September and 3 December; the weeks
  // before start on 26 February, 28 May, 27 August and 26 November
  expect(changes).toEqual([9, 22, 35, 48]);
});

test("the mean factor over ten years is about 0.9", () => {
  const all = Array.from({ length: 6 }, (): "FieldSolar" => "FieldSolar");
  let sum = 0;
  const weeks = 52 * 10 + 2;
  for (let week = 0; week < weeks; week++) {
    sum += extensions.getExtensionFoodFactor(all, "Farm", week);
  }
  expect(sum / weeks).toBeGreaterThan(0.89);
  expect(sum / weeks).toBeLessThan(0.91);
});

test.each([
  ["Farm", 0, 0, 20],
  ["Farm", 1, 1, 20 * (1 - 0.15 / 6)],
  ["Farm", 3, 3, 20 * 0.925],
  ["Farm", 6, 6, 17],
  ["AgroIndustrial", 0, 0, 60],
  ["AgroIndustrial", 1, 1, 60 * (1 - 0.15 / 12)],
  ["AgroIndustrial", 12, 12, 51],
] as const)(
  "a %s with %s finished fields gives %s energy and %s food",
  (type, fields, energy, food) => {
    const placed = farm(type, fields);
    expect(tick.distributeEnergy(weather(1), population, 0).produced).toBe(
      energy,
    );
    expect(farmFood(placed, 100)).toBeCloseTo(food);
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

test("the food output of the week decides who gets workers first", () => {
  const first = farm("Farm", true);
  board.placeBuilding({ q: 6, r: 5 }, definitions.BuildingDefinition.Farm);
  const second = board.getPlacedBuilding({ q: 6, r: 5 })!;
  tick.produceFood(4, 1000, 1, 1, SPRING);
  expect(tick.getReport(second)!.workers).toBe(4);
  expect(tick.getReport(first)!.workers).toBe(0);
  tick.produceFood(4, 1000, 1, 1, SUMMER);
  expect(tick.getReport(first)!.workers).toBe(4);
  expect(tick.getReport(second)!.workers).toBe(0);
});

test("a farm has 6 fields, an agro-industrial farm 12, other buildings none", () => {
  expect(extensions.getFieldCount("Farm")).toBe(6);
  expect(extensions.getFieldCount("AgroIndustrial")).toBe(12);
  expect(extensions.getFieldCount("OrganicHomestead")).toBe(0);
});

test("extension effects are neutral without extensions", () => {
  expect(
    extensions.getExtensionSolarEnergy(undefined, "OrganicHomestead"),
  ).toBe(0);
  expect(extensions.getExtensionFoodFactor(undefined, "Farm", 0)).toBe(1);
  expect(extensions.getExtensionSolarEnergy(["FieldSolar"], "Sawmill")).toBe(0);
});
