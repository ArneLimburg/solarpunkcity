import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");
let weather: typeof import("../../src/engine/weather");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
  weather = await import("../../src/engine/weather");
});

type Type = "Farm" | "AgroIndustrial";

function farm(type: Type, q: number, fields: number) {
  board.placeBuilding({ q, r: 5 }, definitions.BuildingDefinition[type]);
  const placed = board.getPlacedBuilding({ q, r: 5 })!;
  setFields(placed, fields);
  return placed;
}

function setFields(placed: ReturnType<typeof farm>, count: number) {
  placed.fields = Array.from({ length: count }, (_, field) => field);
  placed.extensions = placed.fields.map((): "FieldSolar" => "FieldSolar");
}

// the drought factor of the farm, as the game applies it
const drought = () => (placed: ReturnType<typeof farm>) =>
  extensions.getExtensionDroughtFactor(placed.extensions, placed.building.type);

function harvest(
  placed: ReturnType<typeof farm>,
  factor: (placed: ReturnType<typeof farm>) => number,
) {
  tick.produceFood(1000, 1000, factor, 1, SUMMER);
  return tick.getReport(placed)!.produced.food;
}

// a summer week (2 July 2030) and a spring week (26 March 2030)
const SUMMER = 26;
const SPRING = 12;

test.each([
  ["Farm", 0, 14],
  ["Farm", 3, 16.275],
  ["Farm", 6, 18.7],
  ["AgroIndustrial", 0, 42],
  ["AgroIndustrial", 6, 48.825],
  ["AgroIndustrial", 12, 56.1],
] as const)(
  "a drought harvest of a %s with %s fields is %s",
  (type, n, food) => {
    const placed = farm(type, 2, n);
    expect(harvest(placed, drought())).toBeCloseTo(food);
  },
);

test("fields under construction give no protection and removed panels end it", () => {
  const placed = farm("Farm", 2, 0);
  board.placeExtension(placed, "FieldSolar");
  expect(
    extensions.getExtensionDroughtFactor(placed.extensions, "Farm"),
  ).toBeCloseTo(0.7);
  setFields(placed, 6);
  expect(
    extensions.getExtensionDroughtFactor(placed.extensions, "Farm"),
  ).toBeCloseTo(0.85);
  placed.extensions = [];
  expect(
    extensions.getExtensionDroughtFactor(placed.extensions, "Farm"),
  ).toBeCloseTo(0.7);
  expect(extensions.getExtensionDroughtFactor(undefined, "Farm")).toBe(0.7);
  // an extension without a drought factor changes nothing
  expect(extensions.getExtensionDroughtFactor(["ExtraFloors"], "Farm")).toBe(
    0.7,
  );
});

test("without a drought and with frost only the panels change nothing", () => {
  const seed = 1;
  // a week that is neither drought nor frost, and a frost week
  const find = (test: (week: number) => boolean) => {
    for (let week = 0; week < 2000; week++) if (test(week)) return week;
    throw new Error("no such week");
  };
  const calm = find(
    (w) => !weather.isDrought(seed, w) && !weather.isFrost(seed, w),
  );
  const frost = find(
    (w) => !weather.isDrought(seed, w) && weather.isFrost(seed, w),
  );
  const soften = extensions.getExtensionDroughtFactor(
    ["FieldSolar", "FieldSolar", "FieldSolar"],
    "Farm",
  );
  for (const week of [calm, frost]) {
    expect(weather.getHarvestWeatherFactor(seed, week, soften)).toBe(
      weather.getHarvestWeatherFactor(seed, week),
    );
  }
  expect(weather.getHarvestWeatherFactor(seed, frost)).toBe(0.8);
});

test("the vertical farms plan with the harvest of the farms with and without panels", () => {
  const plain = farm("Farm", 2, 0);
  const shaded = farm("Farm", 6, 6);
  board.placeBuilding(
    { q: 10, r: 5 },
    definitions.BuildingDefinition.VerticalFarm,
  );
  const factor = drought();
  const { missingFood } = tick.getMissingFood(1000, 100, factor, 1, SUMMER);
  const { food } = tick.produceFood(1000, 100, factor, 1, SUMMER);
  expect(tick.getReport(plain)!.produced.food).toBeCloseTo(14);
  expect(tick.getReport(shaded)!.produced.food).toBeCloseTo(18.7);
  expect(missingFood).toBeCloseTo(100 - food);
});

test.each([
  ["summer", 26],
  ["winter", 0],
])(
  "the missing food planned for the vertical farms matches the farms in %s",
  (_, week) => {
    farm("Farm", 2, 6);
    farm("Farm", 6, 3);
    board.placeBuilding(
      { q: 10, r: 5 },
      definitions.BuildingDefinition.VerticalFarm,
    );
    const { missingFood } = tick.getMissingFood(1000, 100, 1, 1, week);
    const { food } = tick.produceFood(1000, 100, 1, 1, week);
    // the vertical farm is not counted in the food of the other farms
    const vertical = board.getPlacedBuilding({ q: 10, r: 5 })!;
    expect(missingFood).toBeGreaterThan(0);
    expect(missingFood).toBeCloseTo(
      100 - (food - tick.getReport(vertical)!.produced.food),
    );
  },
);

test.each([22, 35])(
  "the food shown for week %s does not exceed the maximum of that week",
  (week) => {
    const shaded = farm("Farm", 2, 6);
    tick.produceFood(1000, 1000, 1, 1, week);
    expect(tick.getReport(shaded)!.produced.food).toBeCloseTo(
      tick.getFarmMaximums(shaded, week).food,
    );
  },
);

test("in a drought farms with panels get workers first, in spring the others", () => {
  const plain = farm("Farm", 2, 0);
  const shaded = farm("Farm", 6, 6);
  tick.produceFood(4, 1000, drought(), 1, SUMMER);
  expect(tick.getReport(shaded)!.workers).toBe(4);
  expect(tick.getReport(plain)!.workers).toBe(0);
  tick.produceFood(4, 1000, 1, 1, SPRING);
  expect(tick.getReport(plain)!.workers).toBe(4);
  expect(tick.getReport(shaded)!.workers).toBe(0);
});

test("a farm without labor demand uses its own factor", () => {
  board.placeBuilding(
    { q: 2, r: 5 },
    definitions.BuildingDefinition.OrganicHomestead,
  );
  const homestead = board.getPlacedBuilding({ q: 2, r: 5 })!;
  const { food } = definitions.BuildingDefinition.OrganicHomestead.produces;
  tick.produceFood(10, 1000, () => 0.5, 1, SUMMER);
  expect(tick.getReport(homestead)!.produced.food).toBeCloseTo(food * 0.5);
});
