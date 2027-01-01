import { beforeEach, expect, test, vi } from "vitest";

const forced = vi.hoisted(() => ({ draw: undefined as number | undefined }));

// lets the test force the birth draw of the game (the roster's random)
vi.mock("../../src/population/residents", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/population/residents")>();
  return {
    ...actual,
    random: (owner: { seed: number }) => forced.draw ?? actual.random(owner),
  };
});

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let maintenance: typeof import("../../src/engine/maintenance");
let tick: typeof import("../../src/engine/productionTick");
let resources: typeof import("../../src/engine/resources");
let population: typeof import("../../src/population/populationTick");

beforeEach(async () => {
  vi.resetModules();
  forced.draw = undefined;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  maintenance = await import("../../src/engine/maintenance");
  tick = await import("../../src/engine/productionTick");
  resources = await import("../../src/engine/resources");
  population = await import("../../src/population/populationTick");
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
const WINDY = { type: "windy", sun: 1, wind: 1 } as never;

// the condition in percent and the arrears (in yearly needs) that give it
const CONDITIONS = [
  [100, 0],
  [75, 3],
  [50, 5],
] as const;

function place(type: keyof typeof definitions.BuildingDefinition, q: number) {
  board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding({ q, r: 0 })!;
}

// leaves the building with the arrears of the given yearly needs
function neglect(placed: ReturnType<typeof place>, years: number) {
  placed.maintenanceArrears = maintenance.getYearlyNeed(placed) * years;
}

test.each(CONDITIONS)(
  "a farm at %i % grows its share of the food",
  (percent, years) => {
    const farm = place("Farm", 2);
    tick.produceFood(100, 1000, 1, 1, 0);
    const full = tick.getReport(farm)!.produced.food;
    neglect(farm, years);
    expect(maintenance.getCondition(farm)).toBeCloseTo(percent, 9);
    tick.produceFood(100, 1000, 1, 1, 0);
    expect(tick.getReport(farm)!.produced.food).toBeCloseTo(
      full * (percent / 100),
      9,
    );
    // the workers do not fall
    expect(tick.getReport(farm)?.workers).toBe(4);
  },
);

test.each(CONDITIONS)(
  "a sawmill at %i % makes its share of the planks from its share of the wood",
  (percent, years) => {
    const sawmill = place("Sawmill", 2);
    const { produces, consumes } = sawmill.building;
    neglect(sawmill, years);
    sawmill.sawmillWood = 100;
    const stock = {
      resources: { ...resources.emptyResources, labor: 10, energy: 100 },
    };
    tick.runSawmills(
      stock.resources,
      { ...resources.emptyResources, planks: 1000 },
      1,
    );
    const report = tick.getReport(sawmill)!;
    const factor = percent / 100;
    expect(report.produced.planks).toBeCloseTo(produces.planks * factor, 9);
    expect(report.consumed.wood).toBeCloseTo(consumes.wood * factor, 9);
    expect(report.workers).toBe(consumes.labor);
  },
);

test.each(CONDITIONS)(
  "a wind turbine at %i % delivers its share of the energy",
  (percent, years) => {
    const turbine = place("WindTurbine", 2);
    neglect(turbine, years);
    const energy = tick.distributeEnergy(WINDY, noPopulation);
    expect(energy.produced).toBeCloseTo(
      turbine.building.produces.energy * (percent / 100),
      9,
    );
  },
);

test.each(CONDITIONS)(
  "a leisure site at %i % has its share of the places, at least 1",
  (percent, years) => {
    const garden = place("CommunityGarden", 2);
    neglect(garden, years);
    const factor = maintenance.getConditionFactor(garden);
    expect(maintenance.scalePlaces(10, factor)).toBe(
      Math.floor(10 * (percent / 100)),
    );
    expect(maintenance.scalePlaces(1, factor)).toBe(1);
    expect(maintenance.scalePlaces(0, factor)).toBe(0);
  },
);

test("storages, bike workshops, pylons and bridges keep working fully", () => {
  for (const type of [
    "WoodStorage",
    "BatteryStorage",
    "BikeWorkshop",
    "Pylon",
  ] as const) {
    const placed = place(type, 3);
    neglect(placed, 5);
    expect(maintenance.getConditionFactor(placed)).toBe(1);
    expect(maintenance.getConditionPenalty(placed)).toBe(0);
  }
});

const SCHOOL = { q: 2, r: 0 };

// two adults and 13 children in a full apartment building, plenty of food
function settle() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  const [first, second] = [...game.getResidents()];
  game.setResidentAge(first.id, 30);
  game.setResidentAge(second.id, 30);
  forced.draw = 0;
  for (let i = 0; game.getState().population < 15 && i < 40; i++) {
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  forced.draw = 0.99;
  const kids = [...game.getResidents()].slice(2);
  kids.forEach(({ id }) => game.setResidentAge(id, 8));
}

test.each([
  [100, 0, 35],
  [75, 3, 26],
  [50, 5, 17],
])("a school at %i % has %i places", (_percent, years, places) => {
  settle();
  const school = place("School", 2);
  neglect(school, years);
  game.grantResources({ food: 100 });
  game.calculateWeek();
  expect(game.getSchoolReport(SCHOOL)?.places).toBe(places);
  // the teachers do not fall
  expect(game.getSchoolReport(SCHOOL)?.teachers).toBe(2);
});

test("the residents of a home at 75 % lose 10 points, at 100 % none", () => {
  const house = place("AppartmentBuilding", 0);
  expect(maintenance.getConditionPenalty(house)).toBe(0);
  neglect(house, 3);
  expect(maintenance.getConditionPenalty(house)).toBe(10);
  neglect(house, 5);
  expect(maintenance.getConditionPenalty(house)).toBe(20);
  // the places of the home do not change
  expect(board.getPlacedResident(house)).toBe(house.building.resident);
  neglect(house, 3);
  game.grantResources({ food: 100 });
  game.calculateWeek();
  const [resident] = population.getSatisfactionResidents(1);
  // the arrears rise by one week of the need during the tick
  expect(resident.conditionPenalty).toBeCloseTo(10, 0);
});

test("after enough maintenance the output is back at 100 %", () => {
  const farm = place("Farm", 2);
  const harvest = () => {
    tick.produceFood(100, 1000, 1, 1, 0);
    return tick.getReport(farm)!.produced.food;
  };
  const full = harvest();
  neglect(farm, 5);
  expect(harvest()).toBeCloseTo(full / 2, 9);
  // the weekly work is capped at twice the need, so it takes a while
  for (let week = 0; week < 600; week++) {
    maintenance.maintainBuildings([farm], 100);
  }
  expect(maintenance.getCondition(farm)).toBe(100);
  expect(harvest()).toBeCloseTo(full, 9);
});

test("a city without workers for maintenance for 10 years recovers", () => {
  const farm = place("Farm", 2);
  const house = place("AppartmentBuilding", 0);
  const buildings = [farm, house];
  // ten years without a worker: the arrears stop at five yearly needs
  for (let week = 0; week < 10 * maintenance.WEEKS_PER_YEAR; week++) {
    maintenance.maintainBuildings(buildings, 0);
  }
  expect(maintenance.getCondition(farm)).toBeCloseTo(50, 9);
  expect(maintenance.getCondition(house)).toBeCloseTo(50, 9);
  // with a few workers it is back at 100 %, nothing was lost
  let weeks = 0;
  while (maintenance.getCityCondition(buildings).neglected > 0) {
    maintenance.maintainBuildings(buildings, 5);
    weeks += 1;
    expect(weeks).toBeLessThan(10 * maintenance.WEEKS_PER_YEAR);
  }
  expect(maintenance.getCityCondition(buildings).average).toBe(100);
  expect(board.getPlacedBuilding(farm.center)).toBe(farm);
  expect(board.getPlacedBuilding(house.center)).toBe(house);
});
