import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const SCHOOL = { q: 2, r: 0 };

const RESIDENTS = 12;

// RESIDENTS residents live in an apartment building next to the music school
// site; each gets the hobby and age of its entry in `people` (the last one
// repeats)
function settle(
  ...people: [hobby: "Making music" | "Gardening", age: number][]
) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  board.setBuilding(SCHOOL, BuildingDefinition.MusicSchool);
  game.setPopulation(RESIDENTS);
  [...game.getResidents()].forEach((resident, i) => {
    const [hobby, age] = people[Math.min(i, people.length - 1)];
    game.setHobby(resident.id, hobby);
    game.setResidentAge(resident.id, age);
  });
}

function tick() {
  game.grantResources({ food: 100 });
  return game.calculateWeek();
}

test("a music school with two teachers and learners nearby is staffed and serves them", () => {
  settle(["Making music", 30]);
  const { leisure, workforce } = tick();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 2,
    consumed: { labor: 2 },
  });
  expect(game.getBuildingReport(SCHOOL)?.status).toBeUndefined();
  expect(workforce?.production).toBe(2);
  expect(leisure.unstaffedTheaters).toEqual([]);
  expect(leisure.unstaffedMusicSchools).toEqual([]);
  expect(leisure.sites.filter(({ type }) => type === "MusicSchool")).toEqual([
    expect.objectContaining({ center: SCHOOL, capacity: 20 }),
  ]);
  const offer = leisure.offers.find(({ offer }) => offer === "Making music")!;
  expect(offer.served).toBeGreaterThan(0);
});

test("a music school without eligible residents nearby is not needed", () => {
  settle(["Gardening", 30], ["Making music", 5]);
  tick();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});

test("a music school that is not fully staffed is reported for the learners who lack teachers", () => {
  // one adult, the others are children of 12 who would learn an instrument
  settle(["Making music", 30], ["Making music", 12]);
  const { leisure } = tick();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  expect(leisure.unstaffedMusicSchools).toEqual([SCHOOL]);
  expect(leisure.unstaffedTheaters).toEqual([]);
  expect(leisure.sites.filter(({ type }) => type === "MusicSchool")).toEqual(
    [],
  );
  const offer = leisure.offers.find(({ offer }) => offer === "Making music")!;
  expect(offer.unstaffed).toBeGreaterThan(0);
});
