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

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

const unlocked = () => true;
const DAYCARE = { q: 0, r: 0 };

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(1, 0);
});

const age = (years: number) => birthTime(0, years, 0);

// a high-rise at the center; the two first residents are the parents, followed
// by one child per given age
function settle(
  center: HexCoordinates,
  childAges: number[],
  parentAges = [30, 30],
): { parents: number[]; children: number[] } {
  board.setBuilding(center, BuildingDefinition.HighRise);
  population.setPopulation(2 + childAges.length, 0, unlocked);
  const ids = population.getResidents().map(({ id }) => id);
  const parents = ids.slice(0, 2);
  const children = ids.slice(2);
  parents.forEach((id, i) =>
    population.setResidentBirthDate(id, age(parentAges[i])),
  );
  children.forEach((id, i) => {
    population.setResidentBirthDate(id, age(childAges[i]));
    population.setResidentParents(id, parents);
  });
  population.updateHomes(0);
  return { parents, children };
}

const daycare = (center: HexCoordinates = DAYCARE) =>
  board.setBuilding(center, BuildingDefinition.Daycare);

// a weekly tick: the parents at home are decided at its start
const staff = (labor = 100) => {
  population.ageResidents(0);
  return population.staffDaycares(labor, 0);
};

const looked = () =>
  population
    .getResidents()
    .filter(({ id }) => population.getDaycareStatus(id).lookedAfter)
    .map(({ id }) => id);

const atHome = () =>
  population
    .getResidents()
    .filter(({ id }) => population.getDaycareStatus(id).atHome)
    .map(({ id }) => id);

test.each([
  [1, 1],
  [8, 1],
  [9, 2],
  [80, 10],
])("%i children need %i workers", (count, workers) => {
  settle({ q: 3, r: 0 }, Array(count).fill(3));
  daycare();
  const { staffing, workers: used } = staff();
  expect(staffing).toMatchObject([{ children: count, needed: workers }]);
  expect(staffing[0].workers).toBe(workers);
  expect(used).toBe(workers);
  expect(looked()).toHaveLength(count);
});

test("the 81st child has no place without a second daycare", () => {
  const { children } = settle({ q: 3, r: 0 }, Array(81).fill(3));
  // the first of the children is the oldest in the roster order of the IDs
  daycare();
  staff();
  expect(looked()).toHaveLength(80);
  daycare({ q: 0, r: 2 });
  const { staffing } = staff();
  expect(staffing.map(({ children: count }) => count)).toEqual([80, 1]);
  expect(looked()).toHaveLength(81);
  expect(children).toHaveLength(81);
});

test("without a daycare nobody is looked after", () => {
  settle({ q: 3, r: 0 }, [3]);
  expect(staff().staffing).toEqual([]);
  expect(looked()).toEqual([]);
});

test("a daycare without children is not needed", () => {
  settle({ q: 3, r: 0 }, [0, 6]);
  daycare();
  expect(staff().staffing).toMatchObject([{ children: 0, needed: 0 }]);
});

test.each([
  [0, false],
  [1, true],
  [5, true],
  [6, false],
])("a child aged %i has a place: %s", (years, place) => {
  settle({ q: 3, r: 0 }, [years]);
  daycare();
  staff();
  expect(looked()).toHaveLength(place ? 1 : 0);
});

test.each([
  [8, true],
  [9, false],
])("a home at %i steps has a place on foot: %s", (steps, place) => {
  settle({ q: steps, r: 0 }, [3]);
  daycare();
  staff();
  expect(looked()).toHaveLength(place ? 1 : 0);
});

// a bike workshop within 8 steps of the home, staffed in the week
function staffBikeWorkshop(center: HexCoordinates, isStaffed = true) {
  board.setBuilding(center, BuildingDefinition.BikeWorkshop);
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
  "a home at %i steps has a place with the bike reach of a parent: %s",
  (steps, place) => {
    settle({ q: steps, r: 0 }, [3]);
    daycare();
    staffBikeWorkshop({ q: steps, r: -3 });
    staff();
    expect(looked()).toHaveLength(place ? 1 : 0);
  },
);

test("without bike reach of a parent the reach stays at 8 steps", () => {
  // the parents are too old to ride a bike
  settle({ q: 12, r: 0 }, [3], [80, 90]);
  daycare();
  staffBikeWorkshop({ q: 12, r: 3 });
  staff();
  expect(looked()).toHaveLength(0);
});

test("a parent who left gives no bike reach", () => {
  const { children } = settle({ q: 12, r: 0 }, [3]);
  population.setResidentParents(children[0], [999]);
  daycare();
  staffBikeWorkshop({ q: 12, r: 3 });
  staff();
  expect(looked()).toHaveLength(0);
});

test("a child keeps its place when a nearer daycare opens", () => {
  settle({ q: 3, r: 0 }, [3]);
  daycare({ q: 0, r: 3 });
  staff();
  daycare({ q: 6, r: 0 }); // nearer, but the child has a place
  const { staffing } = staff();
  expect(staffing.map(({ children }) => children)).toEqual([1, 0]);
});

test("children without a home have no place", () => {
  population.setPopulation(3, 0, unlocked);
  const ids = population.getResidents().map(({ id }) => id);
  population.setResidentBirthDate(ids[2], age(3));
  daycare();
  staff();
  expect(looked()).toEqual([]);
});

test("the daycares are staffed older first, with fewer workers than needed", () => {
  settle({ q: 0, r: 0 }, Array(9).fill(3));
  daycare({ q: 4, r: 0 });
  daycare({ q: -4, r: 0 });
  // all go to the older daycare first (same distance): 9 children, 2 workers
  expect(staff(1).staffing.map(({ workers }) => workers)).toEqual([1, 0]);
  expect(looked()).toHaveLength(8);
});

test("a child under 1 keeps one parent at home from the week after 100 residents", () => {
  const { parents } = settle({ q: 3, r: 0 }, [0]);
  population.setPopulation(99, 0, unlocked);
  staff();
  staff();
  expect(atHome()).toEqual([]);
  population.setPopulation(100, 0, unlocked);
  staff();
  expect(atHome()).toEqual([]);
  staff();
  expect(atHome()).toHaveLength(1);
  expect(parents).toContain(atHome()[0]);
  // the rule stays when the population falls again
  population.setPopulation(3, 0, unlocked);
  staff();
  expect(atHome()).toHaveLength(1);
});

test("a child aged 1 to 5 without a place keeps a parent at home the week after", () => {
  settle({ q: 3, r: 0 }, [3]);
  population.setPopulation(100, 0, unlocked);
  staff();
  staff(); // no daycare: the child was not looked after
  expect(atHome()).toHaveLength(1);
  daycare();
  staff(); // the child gets a place now, the parent is still at home
  expect(atHome()).toHaveLength(1);
  expect(looked()).toHaveLength(1);
  staff(); // looked after in the previous week
  expect(atHome()).toEqual([]);
});

test("a new game forgets the places and the parents at home", () => {
  settle({ q: 3, r: 0 }, [0]);
  daycare();
  population.setPopulation(100, 0, unlocked);
  staff();
  staff();
  population.startPopulation(2, 0);
  expect(population.getDaycareStatus(1)).toEqual({
    lookedAfter: false,
    atHome: false,
  });
  staff();
  staff();
  expect(atHome()).toEqual([]);
});
