import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import { birthTime } from "../../src/engine/calendar";

// the distance in steps is the Manhattan distance of the centers: the tests
// say how far a home is
vi.mock("../../src/population/reach", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/population/reach")>()),
  getReachDistance: (a: HexCoordinates, b: HexCoordinates) =>
    Math.abs(a.q - b.q) + Math.abs(a.r - b.r),
}));
// everybody aged 65 or older needs care
vi.mock("../../src/population/care", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/population/care")>()),
  needsCare: (_seed: number, _id: number, age: number) => age >= 65,
}));

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

const unlocked = () => true;
const CARE = { q: 0, r: 0 };

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(1, 0);
});

// a high-rise at the center with `count` more retirees, the first the oldest
// (one year apart, from `startAge` down)
function settle(
  count: number,
  center: HexCoordinates,
  startAge = 119,
): number[] {
  board.setBuilding(center, BuildingDefinition.HighRise);
  const before = population.getPopulation();
  population.setPopulation(before + count, 0, unlocked);
  const ids = population
    .getResidents()
    .slice(before)
    .map(({ id }) => id);
  ids.forEach((id, i) =>
    population.setResidentBirthDate(id, birthTime(0, startAge - i, 0)),
  );
  population.updateHomes(0);
  return ids;
}

const careCenter = (center: HexCoordinates = CARE) =>
  board.setBuilding(center, BuildingDefinition.CareCenter);

const staff = (labor = 100) => population.staffCareCenters(labor, 0);

// the residents of the roster who get care, by ID
const cared = () =>
  population
    .getResidents()
    .filter(({ id }) => population.getCareStatus(id).cared)
    .map(({ id }) => id);

test.each([
  [1, 1],
  [5, 1],
  [6, 2],
  [50, 10],
])("%i residents need %i workers", (count, workers) => {
  settle(count, { q: 3, r: 0 });
  careCenter();
  const { staffing, workers: used } = staff();
  expect(staffing).toMatchObject([{ residents: count, needed: workers }]);
  expect(staffing[0].workers).toBe(workers);
  expect(used).toBe(workers);
  expect(cared()).toHaveLength(count);
});

test("the 51st resident gets no care without a second care center", () => {
  const ids = settle(51, { q: 3, r: 0 });
  careCenter();
  staff();
  expect(cared()).toEqual(ids.slice(0, 50));
  const youngest = ids[50];
  expect(population.getCareStatus(youngest)).toEqual({
    needed: true,
    cared: false,
  });
  careCenter({ q: 0, r: 2 });
  const { staffing } = staff();
  expect(staffing.map(({ residents }) => residents)).toEqual([50, 1]);
  expect(population.getCareStatus(youngest).cared).toBe(true);
});

test("a home at 8 steps is reached on foot", () => {
  settle(1, { q: 8, r: 0 });
  careCenter();
  staff();
  expect(cared()).toHaveLength(1);
});

test("a home at 9 steps gets no care without a staffed bike workshop", () => {
  const [id] = settle(1, { q: 9, r: 0 });
  careCenter();
  const { staffing } = staff();
  expect(cared()).toHaveLength(0);
  expect(staffing[0]).toMatchObject({ residents: 0, workers: 0, needed: 0 });
  expect(population.getCareStatus(id)).toEqual({
    needed: true,
    cared: false,
  });
});

// a bike workshop within 8 steps of the care center, staffed in the week
function staffBikeWorkshop(isStaffed: boolean) {
  board.setBuilding({ q: 0, r: 1 }, BuildingDefinition.BikeWorkshop);
  population.updateLeisureAccess(
    0,
    () => isStaffed,
    () => true,
  );
}

test.each([
  [16, true],
  [17, false],
])(
  "a home at %i steps gets care with a staffed bike workshop: %s",
  (steps, cares) => {
    settle(1, { q: steps, r: 0 });
    careCenter();
    staffBikeWorkshop(true);
    staff();
    expect(cared()).toHaveLength(cares ? 1 : 0);
  },
);

test("a bike workshop that was not staffed does not extend the reach", () => {
  settle(1, { q: 16, r: 0 });
  careCenter();
  staffBikeWorkshop(false);
  staff();
  expect(cared()).toHaveLength(0);
});

test("a bike workshop beyond 8 steps of the care center does not extend the reach", () => {
  settle(1, { q: 16, r: 0 });
  careCenter();
  board.setBuilding({ q: 0, r: 9 }, BuildingDefinition.BikeWorkshop);
  population.updateLeisureAccess(
    0,
    () => true,
    () => true,
  );
  staff();
  expect(cared()).toHaveLength(0);
});

test("with 1 worker for 12 residents the 5 oldest are looked after", () => {
  const ids = settle(12, { q: 3, r: 0 });
  careCenter();
  const { staffing } = staff(1);
  expect(staffing[0]).toMatchObject({ workers: 1, needed: 3 });
  expect(cared()).toEqual(ids.slice(0, 5));
});

test("the oldest residents are assigned first, to the nearest care center", () => {
  settle(50, { q: 2, r: 0 });
  settle(2, { q: 0, r: 5 }, 69);
  careCenter({ q: 0, r: 3 }); // the older building, near the second home
  careCenter({ q: 0, r: 1 }); // near the first home
  const { staffing } = staff();
  // the 50 oldest fill the nearer center of the first home, the others go to
  // the other one
  expect(staffing.map(({ residents }) => residents)).toEqual([2, 50]);
});

test("ties go to the older building", () => {
  settle(1, { q: 3, r: 0 });
  careCenter({ q: 0, r: 0 });
  careCenter({ q: 6, r: 0 });
  const { staffing } = staff();
  expect(staffing.map(({ residents }) => residents)).toEqual([1, 0]);
});

test("residents without a home get no care, but are known to need it", () => {
  // the camp holds two residents, the third has no home
  population.setPopulation(3, 0, unlocked);
  const ids = population.getResidents().map(({ id }) => id);
  ids.forEach((id) => population.setResidentBirthDate(id, birthTime(0, 80, 0)));
  const unhoused = ids.filter((id) => !population.getHome(id));
  expect(unhoused).toHaveLength(1);
  careCenter();
  staff();
  expect(population.getCareStatus(unhoused[0])).toEqual({
    needed: true,
    cared: false,
  });
});

test("nobody under 65 needs care", () => {
  const [{ id }] = population.getResidents();
  population.setResidentBirthDate(id, birthTime(0, 64, 0));
  staff();
  expect(population.getCareStatus(id)).toEqual({ needed: false, cared: false });
});

test("the care centers are staffed older first, with fewer workers than needed", () => {
  // two houses of five places, each within reach of its own center only
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.WoodenHouse);
  board.setBuilding({ q: -3, r: 0 }, BuildingDefinition.WoodenHouse);
  population.setPopulation(12, 0, unlocked);
  population
    .getResidents()
    .slice(2)
    .forEach(({ id }) =>
      population.setResidentBirthDate(id, birthTime(0, 80, 0)),
    );
  population.updateHomes(0);
  careCenter({ q: 6, r: 0 });
  careCenter({ q: -6, r: 0 });
  const { workers, staffing } = staff(3);
  expect(workers).toBe(2);
  expect(staffing.map((entry) => entry.needed)).toEqual([1, 1]);
  expect(staffing.map((entry) => entry.workers)).toEqual([1, 1]);
  expect(staffing.map((entry) => entry.residents)).toEqual([5, 5]);
  // one worker less: the older center is staffed first
  expect(staff(1).staffing.map((entry) => entry.workers)).toEqual([1, 0]);
});

test("a new game forgets who needed care", () => {
  settle(1, { q: 3, r: 0 });
  careCenter();
  staff();
  population.startPopulation(2, 0);
  expect(population.getCareStatus(1)).toEqual({ needed: false, cared: false });
});
