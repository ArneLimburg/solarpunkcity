import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import { birthTime } from "../../src/engine/calendar";

// the distance in steps is the Manhattan distance of the centers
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

// a high-rise with `count` more retirees
function settle(count: number, center: HexCoordinates): number[] {
  board.setBuilding(center, BuildingDefinition.HighRise);
  const before = population.getPopulation();
  population.setPopulation(before + count, 0, unlocked);
  const ids = population
    .getResidents()
    .slice(before)
    .map(({ id }) => id);
  ids.forEach((id) => population.setResidentBirthDate(id, birthTime(0, 80, 0)));
  population.updateHomes(0);
  return ids;
}

const careCenter = () => board.setBuilding(CARE, BuildingDefinition.CareCenter);

test("nothing is missing without residents who need care", () => {
  careCenter();
  population.staffCareCenters(100, 0);
  expect(population.getCareGaps()).toEqual({
    noCenter: 0,
    full: 0,
    unstaffed: 0,
  });
});

test("a home out of reach of every care center has no center", () => {
  settle(3, { q: 9, r: 0 });
  careCenter();
  population.staffCareCenters(100, 0);
  expect(population.getCareGaps()).toEqual({
    noCenter: 3,
    full: 0,
    unstaffed: 0,
  });
});

test("the residents beyond the 50 places of the only center in reach find it full", () => {
  settle(52, { q: 3, r: 0 });
  careCenter();
  population.staffCareCenters(100, 0);
  expect(population.getCareGaps()).toEqual({
    noCenter: 0,
    full: 2,
    unstaffed: 0,
  });
});

test("the residents of a center without enough workers lack workers", () => {
  settle(12, { q: 3, r: 0 });
  careCenter();
  population.staffCareCenters(1, 0); // 1 worker looks after 5 of 12
  expect(population.getCareGaps()).toEqual({
    noCenter: 0,
    full: 0,
    unstaffed: 7,
  });
});

test("the care report of a center and the care of a home", () => {
  settle(12, { q: 3, r: 0 });
  careCenter();
  population.staffCareCenters(1, 0);
  const center = board.getPlacedBuilding(CARE)!;
  expect(population.getCareReport(center)).toEqual({
    residents: 12,
    cared: 5,
    workers: 1,
    needed: 3,
    maxWorkers: 10,
  });
  const home = board.getPlacedBuilding({ q: 3, r: 0 })!;
  expect(population.getNeighborhoodReport(home).care).toEqual({
    needed: 12,
    cared: 5,
  });
  const [care, cared, uncared] = [
    population.getSatisfactionResidents(0).filter(({ care }) => care).length,
    population.getSatisfactionResidents(0).filter(({ care }) => care === true)
      .length,
    population.getSatisfactionResidents(0).filter(({ care }) => care === false)
      .length,
  ];
  expect([care, cared, uncared]).toEqual([5, 5, 7]);
});

test("a new game forgets the reasons", () => {
  settle(3, { q: 9, r: 0 });
  careCenter();
  population.staffCareCenters(100, 0);
  population.startPopulation(2, 0);
  expect(population.getCareGaps().noCenter).toBe(0);
});
