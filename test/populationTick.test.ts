import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../src/calendar";
import { BuildingDefinition } from "../src/gameDefinitions";

let board: typeof import("../src/board");
let population: typeof import("../src/populationTick");

const unlocked = () => true;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../src/board");
  population = await import("../src/populationTick");
  population.startPopulation(1, 0);
});

test("a new settlement has the initial residents in the camp", () => {
  expect(population.getPopulation()).toBe(population.INITIAL_POPULATION);
  const residents = population.getResidents();
  expect(residents).toHaveLength(2);
  const camp = board.getPlacedBuilding({ q: 0, r: 0 })!;
  expect(population.getOccupants(camp)).toEqual(residents);
  expect(population.countOccupants(camp)).toBe(2);
});

test("ageResidents returns the adults and their food demand", () => {
  const { adults, foodDemand } = population.ageResidents(0);
  expect(adults).toBe(2);
  expect(foodDemand).toBeGreaterThan(0);
});

test("ageResidents removes residents who die of old age", () => {
  const [first] = population.getResidents();
  population.setResidentBirthDate(first.id, birthTime(1, 120, 0));
  const { adults } = population.ageResidents(0);
  expect(population.getPopulation()).toBe(1);
  expect(adults).toBe(1);
  expect(population.getHome(first.id)).toBeUndefined();
});

test("ageResidents graduates residents who turn 18", () => {
  const [first] = population.getResidents();
  population.setResidentBirthDate(first.id, birthTime(1, 18, 0));
  population.ageResidents(0);
  expect(
    population.getResidents().find(({ id }) => id === first.id)!.qualification,
  ).toBeDefined();
});

test("setResidentBirthDate ignores unknown residents", () => {
  const before = [...population.getResidents()];
  population.setResidentBirthDate(-1, 0);
  expect(population.getResidents()).toEqual(before);
});

test("feedResidents lets residents grow when the food suffices", () => {
  const { foodDemand } = population.ageResidents(0);
  const { food, labor } = population.feedResidents(
    {
      availableFood: foodDemand + 10,
      foodDemand,
      possibleGrowth: 1,
      foodCapacity: 5,
      labor: 2,
    },
    0,
    unlocked,
  );
  expect(population.getPopulation()).toBe(3);
  expect(population.getResidents()).toHaveLength(3);
  expect(food).toBe(5); // capped by the capacity
  expect(labor).toBe(2); // new residents work from next week on
});

test("feedResidents limits growth to the whole food that is left", () => {
  const { foodDemand } = population.ageResidents(0);
  const { food } = population.feedResidents(
    {
      availableFood: foodDemand + 0.5,
      foodDemand,
      possibleGrowth: 3,
      foodCapacity: 10,
      labor: 2,
    },
    0,
    unlocked,
  );
  expect(population.getPopulation()).toBe(2);
  expect(food).toBeCloseTo(0.5);
});

test("feedResidents lets residents leave on hunger and reduces the labor", () => {
  const { foodDemand } = population.ageResidents(0);
  const { food, labor } = population.feedResidents(
    {
      availableFood: 0,
      foodDemand,
      possibleGrowth: 1,
      foodCapacity: 5,
      labor: 2,
    },
    0,
    unlocked,
  );
  expect(food).toBe(0);
  expect(population.getPopulation()).toBeLessThan(2);
  expect(labor).toBe(population.getResidents().length);
});

test("feedResidents lets a child be born into a home with two adults", () => {
  board.placeBuilding({ q: 0, r: 0 }, BuildingDefinition.OrganicHomestead);
  const home = board.getPlacedBuilding({ q: 0, r: 0 })!;
  // a birth is a draw of the roster seed: the first seed with one
  const children = [];
  for (let seed = 0; seed < 50 && children.length === 0; seed++) {
    population.startPopulation(seed, 0);
    const { foodDemand } = population.ageResidents(0);
    population.feedResidents(
      {
        availableFood: foodDemand + 10,
        foodDemand,
        possibleGrowth: 1,
        foodCapacity: 10,
        labor: 2,
      },
      0,
      unlocked,
    );
    expect(population.getOccupants(home)).toHaveLength(3);
    children.push(
      ...population.getResidents().filter(({ parentIds }) => parentIds.length),
    );
  }
  expect(children).toHaveLength(1);
  expect(population.getHome(children[0].id)).toBe(home);
});

test("staffSchools returns no teachers without schools", () => {
  expect(population.staffSchools(5, 1)).toEqual({
    teachers: 0,
    staffing: [],
  });
});

test("staffSchools staffs a school for the children nearby", () => {
  board.placeBuilding({ q: 0, r: 0 }, BuildingDefinition.OrganicHomestead);
  population.setPopulation(3, 0, unlocked);
  const child = population.getResidents()[2];
  population.setResidentBirthDate(child.id, birthTime(1, 8, 0));
  board.placeBuilding({ q: 1, r: 0 }, BuildingDefinition.School);
  population.updateHomes(0);
  const school = board.getPlacedBuilding({ q: 1, r: 0 })!;
  const { teachers, staffing } = population.staffSchools(5, 1);
  expect(teachers).toBe(1);
  expect(staffing).toEqual([{ school, workers: 1, needed: 1 }]);
  expect(population.getSchoolReport(school)).toMatchObject({
    teachers: 1,
    used: 1,
    waiting: 0,
  });
  expect(population.getResidentSchoolStatus(child.id, 1)).toBeDefined();
  expect(population.getResidentSchoolStatus(-1, 1)).toBeUndefined();
});

test("getNeighborhoodReport shows food, leisure and school of a home", () => {
  board.placeBuilding({ q: 0, r: 0 }, BuildingDefinition.OrganicHomestead);
  population.setPopulation(4, 0, unlocked);
  const [, , child, toddler] = population.getResidents();
  population.setResidentBirthDate(child.id, birthTime(1, 8, 0));
  population.setResidentBirthDate(toddler.id, birthTime(1, 1, 0));
  board.placeBuilding({ q: 1, r: 0 }, BuildingDefinition.School);
  population.updateHomes(0);
  const home = board.getPlacedBuilding({ q: 0, r: 0 })!;
  population.staffSchools(5, 1);
  population.updateLeisureAccess(
    1,
    () => true,
    () => true,
  );
  // the homestead itself is a food source at distance 0
  expect(population.getNeighborhoodReport(home)).toEqual({
    food: { type: "OrganicHomestead", distance: 0 },
    leisure: { access: 0, total: 3 }, // the toddler is under 3
    school: { enrolled: 1, total: 1 },
  });
});

test("getHomeTiles lists the footprint of every home", () => {
  expect(population.getHomeTiles().size).toBe(2);
});

test("isSchool tells schools from other types", () => {
  expect(population.isSchool("School")).toBe(true);
  expect(population.isSchool("LargeSchool")).toBe(true);
  expect(population.isSchool("Farm")).toBe(false);
});

test("a Cinema without viewers is idle", () => {
  const camp = board.getPlacedBuilding({ q: 0, r: 0 })!;
  expect(population.isIdleCinema(camp, 0)).toBe(false);
});

test("updateLeisureAccess assigns nobody without leisure sites", () => {
  population.updateLeisureAccess(
    0,
    () => true,
    () => true,
  );
  expect(population.getLeisureAssignments().size).toBe(0);
});

test("getSatisfactionResidents describes every resident", () => {
  const residents = population.getSatisfactionResidents(0);
  expect(residents.map(({ id }) => id)).toEqual(
    population.getResidents().map(({ id }) => id),
  );
});

const groceriesOf = () =>
  population.getSatisfactionResidents(0).map(({ groceries }) => groceries);
const updateAccess = () =>
  population.updateLeisureAccess(
    0,
    () => true,
    () => true,
  );

test("an unstaffed farm 4 tiles from the home supplies its residents", () => {
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
  board.placeBuilding({ q: 5, r: 0 }, BuildingDefinition.Farm);
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
  board.placeBuilding({ q: 4, r: 0 }, BuildingDefinition.Farm);
  updateAccess();
  expect(groceriesOf()).toEqual([true, true]);
});

test("the agro-industrial farm does not supply anyone", () => {
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.AgroIndustrial);
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
});

test("getWorkerIds lists the working adults", () => {
  expect(population.getWorkerIds(0)).toHaveLength(2);
});
