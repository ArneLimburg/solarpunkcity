import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../../src/engine/calendar";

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
let population: typeof import("../../src/population/populationTick");

beforeEach(async () => {
  vi.resetModules();
  forced.draw = undefined;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  population = await import("../../src/population/populationTick");
  definitions = await import("../../src/engine/gameDefinitions");
});

const SCHOOL = { q: 2, r: 0 };

// two adults and 13 children (age 0) in a full apartment building at the
// origin; plenty of food
function settle() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  const [first, second] = [...game.getResidents()];
  game.setResidentAge(first.id, 30);
  game.setResidentAge(second.id, 30);
  forced.draw = 0; // every place of the growth becomes a child
  for (let i = 0; game.getState().population < 15 && i < 40; i++) {
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  forced.draw = 0.99; // later growth would become adults
  expect(game.getState().population).toBe(15);
  return {
    adults: [first.id, second.id],
    kids: [...game.getResidents()].slice(2),
  };
}

// the children are as old as given from the next tick on
function setAges(kids: { id: number }[], ...ages: number[]) {
  kids.forEach(({ id }, i) => game.setResidentAge(id, ages[i] ?? 3));
}

function tick() {
  game.grantResources({ food: 100 });
  return game.calculateWeek();
}

function schoolWeeks(id: number) {
  return [...game.getResidents()].find((resident) => resident.id === id)!
    .schoolWeeks;
}

function addSchool() {
  board.setBuilding(SCHOOL, definitions.BuildingDefinition.School);
}

test("the school is an education building in the menu that costs 12 planks", () => {
  const { BuildingDefinition, isInBuildMenu } = definitions;
  expect(BuildingDefinition.School).toMatchObject({
    size: 1,
    resident: 0,
    ecology: 0,
    maxBuilders: 2,
    cost: { planks: 12, labor: 48 },
    consumes: { labor: 2 },
  });
  expect(definitions.BuildingTypes.School.category).toBe("EDUCATION");
  expect(isInBuildMenu("School")).toBe(true);
  expect(isInBuildMenu("LargeSchool")).toBe(true);
  expect(definitions.BuildMenuCategories.map(({ name }) => name)).toContain(
    "EDUCATION",
  );
});

test("the school report lists teachers, places, grades and students", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  expect(game.getSchoolReport(SCHOOL)).toBeUndefined();
  addSchool();
  expect(game.getSchoolReport(SCHOOL)).toBeUndefined();
  tick();
  expect(game.getSchoolReport(SCHOOL)).toMatchObject({
    teachers: 2,
    maxTeachers: 2,
    used: 13,
    places: 35,
    classes: 1,
    classSize: 13,
    waiting: 0,
    grades: [{ grade: 1, count: 13 }],
  });
  expect(game.getSchoolReport(SCHOOL)?.students).toHaveLength(13);
});

test("children without a place wait at their nearest school", () => {
  const { kids, adults } = settle();
  setAges(kids, ...kids.map(() => 8));
  // without adults there are no teachers, so nobody gets a place
  adults.forEach((id) => game.setResidentAge(id, 8));
  addSchool();
  tick();
  expect(game.getSchoolReport(SCHOOL)).toMatchObject({
    teachers: 0,
    places: 0,
    used: 0,
    waiting: 15,
  });
});

test("the state lists the schools and the children without a place", () => {
  const { kids, adults } = settle();
  setAges(kids, ...kids.map(() => 8));
  // without a school nobody has one in reach; the home is listed
  tick();
  expect(game.getState().schools).toEqual([]);
  expect(game.getState().schoolGaps).toEqual({
    waiting: 0,
    withoutSchool: 13,
    homes: [{ center: { q: 0, r: 0 }, children: 13 }],
  });
  // without teachers the children wait at their school
  adults.forEach((id) => game.setResidentAge(id, 8));
  addSchool();
  tick();
  expect(game.getState().schools).toMatchObject([
    { type: "School", center: SCHOOL, teachers: 0, maxTeachers: 2 },
  ]);
  expect(game.getState().schoolGaps).toEqual({
    waiting: 15,
    withoutSchool: 0,
    homes: [],
  });
  // a demolished school leaves the list at once
  expect(game.demolish(board.getPlacedBuilding(SCHOOL)!)).toBe(true);
  expect(game.getState().schools).toEqual([]);
});

test("a school without children has an empty report", () => {
  const { kids } = settle();
  setAges(kids);
  addSchool();
  tick();
  expect(game.getSchoolReport(SCHOOL)).toMatchObject({
    teachers: 0,
    places: 0,
    waiting: 0,
    grades: [],
    students: [],
  });
});

test("children with bike reach go to a school further away and the report counts them", () => {
  const { kids } = settle();
  // more adults give the labor for the workshop and the teachers of two schools
  setAges(kids, 30, 30, 30, 30, 30, 30, ...kids.slice(6).map(() => 12));
  game.setWeatherOverride({ sun: 1, wind: 0 });
  for (let i = 0; i < 4; i++) {
    board.setBuilding(
      { q: 0, r: 1 + i },
      definitions.BuildingDefinition.SolarField,
    );
  }
  board.setBuilding(
    { q: 1, r: 0 },
    definitions.BuildingDefinition.BikeWorkshop,
  );
  board.setBuilding({ q: 5, r: 0 }, definitions.BuildingDefinition.School);
  tick();
  tick();
  tick();
  const far = { q: 5, r: 0 };
  expect(game.getSchoolReport(far)).toMatchObject({ used: 7, byBike: 7 });
  // an extra school within walking distance takes the children back
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.School);
  tick();
  tick();
  tick();
  expect(game.getSchoolReport(SCHOOL)).toMatchObject({ used: 7, byBike: 0 });
  expect(game.getSchoolReport(far)).toMatchObject({ used: 0, byBike: 0 });
});

test("a school is locked until planks are achieved", () => {
  const tile = { q: 3, r: 3 };
  game.grantResources({ planks: 12 });
  expect(game.canBuild("School", tile)).toBe(false);
  game.unlockAll();
  expect(game.canBuild("School", tile)).toBe(true);
});

test("the school places map every enrolled child to the work slot key of the school", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  expect(game.getSchoolPlaces().size).toBe(0);
  addSchool();
  tick();
  const places = game.getSchoolPlaces();
  expect([...places.keys()]).toEqual(kids.map(({ id }) => id));
  expect(new Set(places.values())).toEqual(new Set(["2,0"]));
  // only the given residents: unknown IDs and adults have no school
  const some = [kids[0].id, kids[1].id, -1];
  expect(game.getSchoolPlaces(some)).toEqual(
    new Map([kids[0].id, kids[1].id].map((id) => [id, "2,0"])),
  );
  expect(game.getWorkSlots().map(({ key }) => key)).toContain("2,0");
});

test("13 children give a school two teachers and places for all", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  addSchool();
  const state = tick();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 2,
    consumed: { labor: 2 },
  });
  expect(game.getBuildingReport(SCHOOL)?.status).toBeUndefined();
  expect(state.workforce).toMatchObject({ education: 2, free: 0 });
  for (const { id } of kids) {
    expect(game.getResidentSchoolStatus(id)).toBe("enrolled");
    expect(schoolWeeks(id)).toBe(1);
  }
});

test("10 children need a class, so both adults teach", () => {
  const { kids } = settle();
  setAges(kids, ...Array(10).fill(8));
  addSchool();
  const state = tick();
  expect(game.getBuildingReport(SCHOOL)?.workers).toBe(2);
  expect(state.workforce).toMatchObject({ education: 2, free: 0 });
});

test("a school without children is not needed and has no teachers", () => {
  const { kids } = settle();
  setAges(kids); // all 3 years old
  addSchool();
  const state = tick();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(state.workforce?.education).toBe(0);
  expect(game.getResidentSchoolStatus(kids[0].id)).toBeUndefined();
  expect(schoolWeeks(kids[0].id)).toBe(0);
});

test("the children count for the nearest school, the older one among equals", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  // placed in reverse order of the tiles: the older school is the east one
  addSchool();
  board.setBuilding({ q: -2, r: 0 }, definitions.BuildingDefinition.School);
  tick();
  expect(game.getBuildingReport(SCHOOL)?.workers).toBe(2);
  expect(game.getBuildingReport({ q: -2, r: 0 })).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(game.getResidentSchoolStatus(kids[0].id)).toBe("enrolled");
});

test("teachers are staffed before construction", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  addSchool();
  board.placeBuilding(
    { q: 3, r: 3 },
    definitions.BuildingDefinition.WoodenHouse,
    100,
    10,
  );
  const state = tick();
  expect(state.workforce).toMatchObject({ education: 2, construction: 0 });
});

test("without a school the same labor goes to construction", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  board.placeBuilding(
    { q: 3, r: 3 },
    definitions.BuildingDefinition.WoodenHouse,
    100,
    10,
  );
  // the arrears of the few buildings are still below one worker-week
  expect(tick().workforce).toMatchObject({
    education: 0,
    maintenance: 0,
    construction: 2,
  });
});

test("teachers are staffed after the food producers", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  board.setBuilding({ q: 1, r: 3 }, definitions.BuildingDefinition.Farm);
  addSchool();
  const state = tick();
  // the farm takes both adults, the school gets none
  expect(state.workforce).toMatchObject({ food: 2, education: 0 });
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  expect(game.getResidentSchoolStatus(kids[0].id)).toBe("waiting");
  expect(schoolWeeks(kids[0].id)).toBe(0);
});

test("losing a teacher sends the newest children to the waitlist with their progress", () => {
  const { adults, kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  addSchool();
  tick();
  tick();
  expect(schoolWeeks(kids[12].id)).toBe(2);
  game.setResidentAge(adults[0], 70); // retired: one teacher left, no class
  tick();
  expect(game.getBuildingReport(SCHOOL)?.workers).toBe(0);
  const waits = kids;
  for (const { id } of waits) {
    expect(game.getResidentSchoolStatus(id)).toBe("waiting");
    expect(schoolWeeks(id)).toBe(2);
  }
  // the teacher is back: the waiting children continue where they stopped
  game.setResidentAge(adults[0], 30);
  tick();
  for (const { id } of waits) {
    expect(game.getResidentSchoolStatus(id)).toBe("enrolled");
    expect(schoolWeeks(id)).toBe(3);
  }
}, 30_000);

test("at 18 the school weeks give the qualification and free the place", () => {
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  addSchool();
  const weeks = [480, 400, 360, 359];
  const leaving = kids.slice(0, 4);
  const week = game.getState().week;
  for (const [i, { id }] of leaving.entries()) {
    population.setResidentSchoolWeeks(id, weeks[i]);
    // turns 18 in the tick
    population.setResidentBirthDate(id, birthTime(week + 1, 18, 0));
  }
  tick();
  const residents = [...game.getResidents()];
  expect(
    leaving.map(({ id }) => residents.find((r) => r.id === id)!.qualification),
  ).toEqual(["abitur", "realschule", "hauptschule", "none"]);
  for (const { id } of leaving) {
    expect(game.getResidentSchoolStatus(id)).toBeUndefined();
  }
  // the others are still in school and have no qualification
  expect(residents.find((r) => r.id === kids[4].id)!.qualification).toBe(
    undefined,
  );
  expect(schoolWeeks(kids[4].id)).toBe(1);
  expect(schoolWeeks(leaving[0].id)).toBe(480);
  // the qualification is only set once, in the first tick at 18
  tick();
  expect(
    [...game.getResidents()].find((r) => r.id === leaving[3].id)!.qualification,
  ).toBe("none");
});

test("the large school is staffed from children 4 hexes from its outer tile", () => {
  const { BuildingDefinition } = definitions;
  expect(BuildingDefinition.LargeSchool).toMatchObject({
    size: 7,
    resident: 0,
    ecology: 0,
    maxBuilders: 6,
    cost: { planks: 30, labor: 120 },
    consumes: { labor: 20 },
  });
  expect(definitions.isInBuildMenu("LargeSchool")).toBe(true);
  const { kids } = settle();
  setAges(kids, ...kids.map(() => 8));
  const center = { q: 5, r: 0 }; // its nearest tile is 4 hexes from the home
  board.setBuilding(center, BuildingDefinition.LargeSchool);
  tick();
  expect(game.getBuildingReport(center)?.workers).toBe(2);
  for (const { id } of kids) {
    expect(game.getResidentSchoolStatus(id)).toBe("enrolled");
  }
});

test("a resident who is unknown has no school status", () => {
  expect(game.getResidentSchoolStatus(9999)).toBeUndefined();
});
