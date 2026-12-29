import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import { hexDistance } from "../../src/engine/hexGeometry";
import type { PlacedBuilding } from "../../src/engine/board";
import { getSchoolScore } from "../../src/population/schools";
import { getSchoolGap } from "../../src/stats/highlight";

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

const unlocked = () => true;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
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
  expect(population.getPopulationChanges()).toEqual({
    births: 1,
    newcomers: 0,
    deaths: 0,
    leavers: 0,
  });
});

const feed = (
  availableFood: number,
  foodDemand: number,
  possibleGrowth: number,
) =>
  population.feedResidents(
    { availableFood, foodDemand, possibleGrowth, foodCapacity: 10, labor: 2 },
    0,
    unlocked,
  );

test("a new settlement has no population changes", () => {
  expect(population.getPopulationChanges()).toEqual({
    births: 0,
    newcomers: 0,
    deaths: 0,
    leavers: 0,
  });
});

test("adults who move in without a home for a child count as newcomers", () => {
  const { foodDemand } = population.ageResidents(0);
  feed(foodDemand + 10, foodDemand, 2);
  expect(population.getPopulationChanges()).toEqual({
    births: 0,
    newcomers: 2,
    deaths: 0,
    leavers: 0,
  });
});

test("residents who leave because of hunger are counted", () => {
  const { foodDemand } = population.ageResidents(0);
  feed(0, foodDemand, 1);
  const changes = population.getPopulationChanges();
  expect(changes.leavers).toBe(2 - population.getPopulation());
  expect(changes.leavers).toBeGreaterThan(0);
  expect(changes).toMatchObject({ births: 0, newcomers: 0, deaths: 0 });
});

test("deaths are counted and the next tick starts at zero", () => {
  const [first] = population.getResidents();
  population.setResidentBirthDate(first.id, birthTime(1, 120, 0));
  const { foodDemand } = population.ageResidents(0);
  expect(population.getPopulationChanges()).toEqual({
    births: 0,
    newcomers: 0,
    deaths: 1,
    leavers: 0,
  });
  feed(foodDemand + 10, foodDemand, 0);
  population.ageResidents(0);
  expect(population.getPopulationChanges().deaths).toBe(0);
});

test("a week with several causes counts each of them", () => {
  const [first] = population.getResidents();
  population.setResidentBirthDate(first.id, birthTime(1, 120, 0));
  const { foodDemand } = population.ageResidents(0);
  feed(foodDemand + 10, foodDemand, 2);
  expect(population.getPopulationChanges()).toEqual({
    births: 0,
    newcomers: 2,
    deaths: 1,
    leavers: 0,
  });
  const second = population.getResidents()[0];
  population.setResidentBirthDate(second.id, birthTime(1, 120, 0));
  population.ageResidents(0);
  feed(0, foodDemand, 0);
  const changes = population.getPopulationChanges();
  expect(changes.deaths).toBe(1);
  expect(changes.leavers).toBeGreaterThan(0);
  expect(changes.newcomers).toBe(0);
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
  expect(teachers).toBe(2);
  expect(staffing).toEqual([{ school, workers: 2, needed: 2 }]);
  expect(population.getSchoolReport(school)).toMatchObject({
    teachers: 2,
    classes: 1,
    classSize: 1,
    used: 1,
    waiting: 0,
  });
  expect(population.getResidentSchoolStatus(child.id, 1)).toBeDefined();
  expect(population.getResidentSchoolStatus(-1, 1)).toBeUndefined();
});

// School A (placed second) at (-2, 0) and school B at (2, 0). Homes that count B
// as their nearest school but reach A as well are filled with children, so B's
// children overflow to A; a few homes count A as their nearest school.
function setUpOverflow() {
  const siteA = { q: -2, r: 0 };
  const siteB = { q: 2, r: 0 };
  board.placeBuilding(siteB, BuildingDefinition.School);
  board.placeBuilding(siteA, BuildingDefinition.School);
  const nearA: { q: number; r: number }[] = [];
  const nearB: { q: number; r: number }[] = [];
  for (let q = -6; q <= 6; q++) {
    for (let r = -6; r <= 6; r++) {
      const tile = { q, r };
      const dA = hexDistance(tile, siteA);
      const dB = hexDistance(tile, siteB);
      if (dA === 0 || dB === 0 || (q === 0 && r === 0)) continue;
      if (dA <= 4 && dB < dA) nearB.push(tile);
      if (dA <= 4 && dA < dB && dB <= 4) nearA.push(tile);
    }
  }
  for (const tile of [...nearB, ...nearA.slice(0, 2)]) {
    board.placeBuilding(tile, BuildingDefinition.OrganicHomestead);
  }
  population.setPopulation(200, 0, unlocked);
  const isNearA = (id: number) => {
    const home = population.getHome(id)?.center;
    return !!home && nearA.some((t) => hexDistance(t, home) === 0);
  };
  for (const resident of population.getResidents().slice(2)) {
    population.setResidentBirthDate(resident.id, birthTime(1, 8, 0));
  }
  population.updateHomes(0);
  const kids = population
    .getResidents()
    .slice(2)
    .filter(({ id }) => population.getHome(id));
  const ownIds = kids.filter(({ id }) => isNearA(id)).map(({ id }) => id);
  return {
    a: board.getPlacedBuilding(siteA)!,
    b: board.getPlacedBuilding(siteB)!,
    ownIds,
    bKids: kids.length - ownIds.length,
  };
}

test("a school hires teachers for the children it actually teaches", () => {
  const { a, b, ownIds, bKids } = setUpOverflow();
  expect(ownIds.length).toBeGreaterThan(0);
  // B's overflow plus A's own children exceed the 10 places of one teacher,
  // but still fit into the 20 places of A
  const atA = bKids - 20 + ownIds.length;
  expect(atA).toBeGreaterThan(10);
  expect(atA).toBeLessThanOrEqual(20);
  population.staffSchools(10, 1); // B's children overflow to A
  const second = population.staffSchools(10, 2);
  expect(second.staffing.find((s) => s.school === a)).toMatchObject({
    workers: 2,
    needed: 2,
  });
  expect(population.getSchoolReport(a)!.teachers).toBe(2);
  expect(population.getSchoolReport(b)!.teachers).toBe(2);
  const places = population.getSchoolPlaces();
  for (const id of ownIds) {
    expect(places.get(id)).toBe("-2,0");
  }
  expect(population.getSchoolReport(a)!.waiting).toBe(0);
});

test("a school reports a missing teacher only when labor ran out", () => {
  board.placeBuilding({ q: 0, r: 0 }, BuildingDefinition.OrganicHomestead);
  population.setPopulation(3, 0, unlocked);
  const child = population.getResidents()[2];
  population.setResidentBirthDate(child.id, birthTime(1, 8, 0));
  board.placeBuilding({ q: 1, r: 0 }, BuildingDefinition.School);
  population.updateHomes(0);
  const a = board.getPlacedBuilding({ q: 1, r: 0 })!;
  // one free worker is no pair of teachers: the school has no class
  const starved = population.staffSchools(1, 1);
  expect(starved.staffing[0].workers).toBe(0);
  const report = population.getSchoolReport(a)!;
  expect(report.needed).toBeGreaterThan(report.teachers);
  type Gap = Parameters<typeof getSchoolGap>[0];
  expect(getSchoolGap(report as Gap)).toBe("tooFewTeachers");
  population.staffSchools(10, 2);
  const staffed = population.getSchoolReport(a)!;
  expect(staffed.teachers).toBe(staffed.needed);
  expect(getSchoolGap(staffed as Gap)).not.toBe("tooFewTeachers");
});

test("a large school enrolls more than 60 children with 20 teachers", () => {
  const center = { q: 5, r: 0 };
  board.placeBuilding(center, BuildingDefinition.LargeSchool);
  const homeTiles: { q: number; r: number }[] = [];
  for (let q = -4; q <= 4 && homeTiles.length < 30; q++) {
    for (let r = -4; r <= 4 && homeTiles.length < 30; r++) {
      const distance = hexDistance({ q, r }, center);
      if (distance > 1 && distance <= 5 && (q !== 0 || r !== 0)) {
        homeTiles.push({ q, r });
      }
    }
  }
  expect(homeTiles).toHaveLength(30);
  for (const tile of homeTiles) {
    board.placeBuilding(tile, BuildingDefinition.OrganicHomestead);
  }
  population.setPopulation(92, 0, unlocked);
  for (const resident of population.getResidents().slice(2)) {
    population.setResidentBirthDate(resident.id, birthTime(1, 8, 0));
  }
  population.updateHomes(0);
  const school = board.getPlacedBuilding(center)!;
  const { teachers, staffing } = population.staffSchools(20, 1);
  expect(teachers).toBeGreaterThan(6);
  expect(staffing).toEqual([{ school, workers: teachers, needed: teachers }]);
  const report = population.getSchoolReport(school)!;
  expect(report.maxTeachers).toBe(20);
  expect(report.places).toBe((teachers / 2) * 35);
  expect(report.used).toBeGreaterThan(60);
  expect(report.used).toBeLessThanOrEqual(200);
});

// a school at (5, 0) with the given number of 8-year-old children in homes
// around it, all in reach
function setUpClassSchool(
  type: "School" | "LargeSchool",
  children: number,
): PlacedBuilding {
  const center = { q: 2, r: 0 };
  board.placeBuilding(center, BuildingDefinition[type]);
  const tiles: { q: number; r: number }[] = [];
  for (let q = -5; q <= 5; q++) {
    for (let r = -5; r <= 5; r++) {
      const distance = hexDistance({ q, r }, center);
      if (distance > 1 && distance <= 5 && (q !== 0 || r !== 0)) {
        tiles.push({ q, r });
      }
    }
  }
  // the nearest homes first, as the homes are filled in placement order
  tiles.sort((a, b) => hexDistance(a, center) - hexDistance(b, center));
  for (const tile of tiles) {
    board.placeBuilding(tile, BuildingDefinition.OrganicHomestead);
  }
  expect(tiles.length).toBeGreaterThan(30);
  population.setPopulation(children + 2, 0, unlocked);
  for (const resident of population.getResidents().slice(2)) {
    population.setResidentBirthDate(resident.id, birthTime(1, 8, 0));
  }
  population.updateHomes(0);
  return board.getPlacedBuilding(center)!;
}

const getSchoolScores = (week: number) =>
  population
    .getSatisfactionResidents(week)
    .filter(({ schoolStatus }) => schoolStatus === "enrolled")
    .map(({ classSize }) => getSchoolScore(classSize!));

test("30 children in one class all get a place and score 100", () => {
  const school = setUpClassSchool("School", 30);
  population.staffSchools(2, 1);
  const report = population.getSchoolReport(school)!;
  expect(report).toMatchObject({ classes: 1, used: 30, waiting: 0 });
  expect(getSchoolScores(1)).toEqual(Array(30).fill(100));
});

test("34 children in one class lower the school score", () => {
  setUpClassSchool("School", 34);
  population.staffSchools(2, 1);
  const scores = getSchoolScores(1);
  expect(scores).toHaveLength(34);
  expect(Math.max(...scores)).toBeLessThan(100);
});

test("with 40 children one class takes 35 and 5 wait", () => {
  const school = setUpClassSchool("School", 40);
  population.staffSchools(2, 1);
  expect(population.getSchoolReport(school)).toMatchObject({
    used: 35,
    waiting: 5,
  });
});

test("a large school with 120 children hires 12 teachers", () => {
  const school = setUpClassSchool("LargeSchool", 120);
  const { teachers } = population.staffSchools(20, 1);
  expect(teachers).toBe(12);
  expect(population.getSchoolReport(school)).toMatchObject({
    teachers: 12,
    classes: 6,
  });
});

test("an odd free worker is not used as half a class", () => {
  setUpClassSchool("LargeSchool", 120);
  expect(population.staffSchools(7, 1).teachers).toBe(6);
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
  // the homestead itself is a food source: center → corner at both ends
  expect(population.getNeighborhoodReport(home)).toEqual({
    food: { type: "OrganicHomestead", distance: 2, bike: false },
    groceries: { supplied: 3, total: 3, unstaffed: 0 },
    care: { needed: 0, cared: 0 },
    daycare: { small: 0, placed: 0 },
    leisure: { access: 0, total: 3, bike: false }, // the toddler is under 3
    school: { enrolled: 1, total: 1 },
  });
});

test("getNeighborhoodReport shows bike reach of food and leisure", () => {
  board.placeBuilding({ q: 0, r: 0 }, BuildingDefinition.OrganicHomestead);
  population.setPopulation(2, 0, unlocked);
  board.placeBuilding({ q: 6, r: 0 }, BuildingDefinition.Farm);
  board.placeBuilding({ q: 2, r: 0 }, BuildingDefinition.BikeWorkshop);
  population.updateHomes(0);
  const home = board.getPlacedBuilding({ q: 0, r: 0 })!;
  population.updateLeisureAccess(
    1,
    () => true,
    () => true,
  );
  const report = population.getNeighborhoodReport(home);
  expect(report.food?.bike).toBe(true);
  expect(report.leisure.bike).toBe(report.leisure.access > 0);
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

const noiseOf = () =>
  population
    .getSatisfactionResidents(0)
    .map(({ noisePenalty }) => noisePenalty);

test("a finished large wind turbine disturbs the residents of the home", () => {
  expect(noiseOf()).toEqual([0, 0]);
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.LargeWindTurbine);
  expect(noiseOf()).toEqual([10, 10]);
  board.placeBuilding({ q: 2, r: 0 }, BuildingDefinition.LargeWindTurbine);
  expect(noiseOf()).toEqual([20, 20]);
  const camp = board.getPlacedBuilding({ q: 0, r: 0 })!;
  expect(population.getNoisePenaltyOfHome(camp)).toBe(20);
});

test("construction sites and small wind turbines do not disturb", () => {
  board.placeBuilding({ q: 1, r: 0 }, BuildingDefinition.LargeWindTurbine, 5);
  board.placeBuilding({ q: 2, r: 0 }, BuildingDefinition.WindTurbine);
  expect(noiseOf()).toEqual([0, 0]);
});

test("a demolished turbine stops disturbing", () => {
  board.placeBuilding({ q: 1, r: 0 }, BuildingDefinition.LargeWindTurbine);
  expect(noiseOf()).toEqual([20, 20]);
  board.placeBuilding({ q: 1, r: 0 }, BuildingDefinition.Forest);
  expect(noiseOf()).toEqual([0, 0]);
});

const groceriesOf = () =>
  population.getSatisfactionResidents(0).map(({ groceries }) => groceries);
const updateAccess = () =>
  population.updateLeisureAccess(
    0,
    () => true,
    () => true,
  );

test("an unstaffed farm 8 steps from the home supplies its residents", () => {
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
  // the farm covers seven tiles: its nearest tile is 4 tiles (8 steps) away
  board.placeBuilding({ q: 6, r: -6 }, BuildingDefinition.Farm);
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
  board.placeBuilding({ q: 5, r: -5 }, BuildingDefinition.Farm);
  updateAccess();
  expect(groceriesOf()).toEqual([true, true]);
});

test("the agro-industrial farm does not supply anyone", () => {
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.AgroIndustrial);
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
});

test("a staffed bike workshop extends the supply to 16 steps for residents aged 10 to 74", () => {
  board.placeBuilding({ q: 8, r: -8 }, BuildingDefinition.Farm);
  board.placeBuilding({ q: 3, r: -3 }, BuildingDefinition.BikeWorkshop);
  const [first, second] = population.getResidents();
  const access = (running: boolean) => {
    population.updateLeisureAccess(
      0,
      () => running,
      () => true,
    );
    return groceriesOf();
  };
  expect(access(true)).toEqual([true, true]);
  expect(access(false)).toEqual([false, false]); // unstaffed workshop
  population.setResidentBirthDate(first.id, birthTime(0, 9, 0));
  population.setResidentBirthDate(second.id, birthTime(0, 75, 0));
  expect(access(true)).toEqual([false, false]);
  population.setResidentBirthDate(first.id, birthTime(0, 10, 0));
  population.setResidentBirthDate(second.id, birthTime(0, 74, 0));
  expect(access(true)).toEqual([true, true]);
});

test("getBikeResidents lists the residents with bike reach", () => {
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.BikeWorkshop);
  const [first, second] = population.getResidents();
  const access = (running: boolean) =>
    population.updateLeisureAccess(
      0,
      () => running,
      () => true,
    );
  expect(population.getBikeResidents().size).toBe(0);
  access(false); // an unstaffed workshop gives no reach
  expect(population.getBikeResidents().size).toBe(0);
  access(true);
  expect([...population.getBikeResidents()]).toEqual([first.id, second.id]);
  population.setResidentBirthDate(first.id, birthTime(0, 9, 0));
  population.setResidentBirthDate(second.id, birthTime(0, 75, 0));
  expect(population.getBikeResidents().size).toBe(0);
  population.setResidentBirthDate(first.id, birthTime(0, 10, 0));
  population.setResidentBirthDate(second.id, birthTime(0, 74, 0));
  expect(population.getBikeResidents()).toEqual(new Set([first.id, second.id]));
});

test("the reach ends at 16 steps and a construction site of a workshop gives none", () => {
  board.placeBuilding({ q: 10, r: -10 }, BuildingDefinition.Farm);
  board.placeBuilding({ q: 3, r: -3 }, BuildingDefinition.BikeWorkshop);
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
  board.placeBuilding({ q: 8, r: -8 }, BuildingDefinition.Farm);
  board.placeBuilding({ q: 3, r: -3 }, BuildingDefinition.Woodcutter);
  board.placeBuilding({ q: 2, r: -2 }, BuildingDefinition.BikeWorkshop, 2, 0);
  updateAccess();
  expect(groceriesOf()).toEqual([false, false]);
});

test("a bike workshop is only needed with a resident who can bike nearby", () => {
  board.placeBuilding({ q: 4, r: -4 }, BuildingDefinition.BikeWorkshop);
  board.placeBuilding({ q: 5, r: -5 }, BuildingDefinition.BikeWorkshop);
  const near = board.getPlacedBuilding({ q: 4, r: -4 })!;
  const far = board.getPlacedBuilding({ q: 5, r: -5 })!;
  const camp = board.getPlacedBuilding({ q: 0, r: 0 })!;
  expect(population.isIdleBikeWorkshop(near, 0)).toBe(false);
  expect(population.isIdleBikeWorkshop(far, 0)).toBe(true);
  expect(population.isIdleBikeWorkshop(camp, 0)).toBe(false);
});

test("several venues in one tick build the resident data once", () => {
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.Club);
  board.placeBuilding({ q: 0, r: 3 }, BuildingDefinition.ConcertHall);
  board.placeBuilding({ q: 3, r: -3 }, BuildingDefinition.OpenAirStage);
  const builds = population.getLeisureResidentBuilds();
  for (const type of ["Club", "ConcertHall", "OpenAirStage"] as const) {
    const venue = board
      .getPlacedBuildings()
      .find(({ building }) => building.type === type)!;
    population.isIdleVenue(venue, 0);
  }
  expect(population.getLeisureResidentBuilds()).toBe(builds + 1);
});

test("a changed resident, home or workshop staffing builds the resident data again", () => {
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.BikeWorkshop);
  board.placeBuilding({ q: 0, r: 3 }, BuildingDefinition.Club);
  const club = board.getPlacedBuilding({ q: 0, r: 3 })!;
  const builds = () => population.getLeisureResidentBuilds();
  const ask = (week: number) => population.isIdleVenue(club, week);
  ask(0);
  const initial = builds();
  ask(0);
  expect(builds()).toBe(initial);
  ask(1); // another week
  expect(builds()).toBe(initial + 1);
  population.setResidentBirthDate(population.getResidents()[0].id, 0);
  ask(1); // a changed resident
  expect(builds()).toBe(initial + 2);
  population.updateLeisureAccess(
    1,
    () => true,
    () => true,
  ); // staffed workshop
  ask(1);
  const staffed = builds();
  expect(staffed).toBeGreaterThan(initial + 2);
  ask(1);
  expect(builds()).toBe(staffed);
  board.placeBuilding({ q: 5, r: -5 }, BuildingDefinition.Farm); // a changed network
  ask(1);
  expect(builds()).toBe(staffed + 1);
  const [first] = population.getResidents();
  expect(population.getHome(first.id)).toBeDefined();
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.Forest); // the camp is gone
  population.updateHomes(1); // a changed home
  ask(1);
  expect(builds()).toBeGreaterThan(staffed + 1);
});

test("getWorkerIds lists the working adults", () => {
  expect(population.getWorkerIds(0)).toHaveLength(2);
});

test("ageResidents redraws the hobby at a threshold and drops the old site", () => {
  board.placeBuilding({ q: 2, r: 0 }, BuildingDefinition.CommunityGarden);
  const [first] = population.getResidents();
  const ages = [6, 10, 13, 18];
  const redraw = (age: number) => {
    population.setResidentHobby(first.id, "Gardening");
    population.setResidentBirthDate(first.id, birthTime(1, age, 0));
    population.updateLeisureAccess(
      0,
      () => true,
      () => true,
    );
    expect(population.getLeisureAssignments().has(first.id)).toBe(true);
    population.ageResidents(0, unlocked);
    return population.getResidents().find(({ id }) => id === first.id)!.hobby;
  };
  const results = ages.map(redraw);
  // same seed, same result
  expect(ages.map(redraw)).toEqual(results);
  const changed = results.findIndex((hobby) => hobby !== "Gardening");
  expect(changed).toBeGreaterThanOrEqual(0);
  redraw(ages[changed]);
  // the old garden is dropped; the next update does not give it back
  expect(population.getLeisureAssignments().has(first.id)).toBe(false);
});

test("ageResidents keeps the hobby in other weeks and after 18", () => {
  const [first] = population.getResidents();
  population.setResidentHobby(first.id, "Cinema");
  for (const age of [7, 12, 19, 40]) {
    population.setResidentBirthDate(first.id, birthTime(1, age, 0));
    population.ageResidents(0, unlocked);
    expect(
      population.getResidents().find(({ id }) => id === first.id)!.hobby,
    ).toBe("Cinema");
  }
});
