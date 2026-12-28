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

const THEATER = { q: 2, r: 0 };

const RESIDENTS = 12;

// RESIDENTS residents live in an apartment building next to the theater site;
// each gets the hobby and age of its entry in `people` (the last one repeats)
function settle(...people: [hobby: "Theater" | "Gardening", age: number][]) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  board.setBuilding(THEATER, BuildingDefinition.Theater);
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

function withoutAccess() {
  return game
    .getState()
    .satisfactionFactors.find(({ id }) => id === "dailyLife")!.withoutAccess;
}

test("a theater with two actors and an audience is staffed and gives access", () => {
  settle(["Theater", 30]);
  const state = tick();
  expect(game.getBuildingReport(THEATER)).toMatchObject({
    workers: 2,
    consumed: { labor: 2 },
  });
  expect(game.getBuildingReport(THEATER)?.status).toBeUndefined();
  expect(state.workforce?.production).toBe(2);
  // only newcomers of this week have no access
  expect(withoutAccess()).toBeLessThanOrEqual(state.population - RESIDENTS);
});

test("the older theater is staffed first", () => {
  // only two adults, so the labor is enough for one cast
  settle(["Theater", 30], ["Theater", 30], ["Theater", 12]);
  const second = { q: -2, r: 0 };
  board.setBuilding(second, definitions.BuildingDefinition.Theater);
  const state = tick();
  expect(game.getBuildingReport(THEATER)?.workers).toBe(2);
  expect(state.workforce?.production).toBeGreaterThanOrEqual(2);
  expect(game.getBuildingReport(second)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("a theater without eligible residents nearby is not needed and has no actors", () => {
  settle(["Gardening", 30], ["Theater", 9]);
  const state = tick();
  expect(game.getBuildingReport(THEATER)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(state.workforce?.production).toBe(0);
});

test("a theater that is not fully staffed is reported for the residents who lack actors", () => {
  settle(["Theater", 30], ["Theater", 12]);
  const { leisure } = tick();
  expect(leisure.unstaffedTheaters).toEqual([THEATER]);
  expect(leisure.sites.filter(({ type }) => type === "Theater")).toEqual([]);
  const theater = leisure.offers.find(({ offer }) => offer === "Theater")!;
  expect(theater.unstaffed).toBeGreaterThan(0);
  expect(theater.noSite).toBe(0);
  // a demolished theater is not marked any more
  board.setBuilding(THEATER, definitions.BuildingDefinition.ClearedLand);
  expect(game.getState().leisure.unstaffedTheaters).toEqual([]);
});

test("a theater with only one actor reports no workers and gives no access", () => {
  // one adult, the others are children of 12 who would visit the theater
  settle(["Theater", 30], ["Theater", 12]);
  const state = tick();
  expect(game.getBuildingReport(THEATER)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  expect(state.workforce?.production).toBe(0);
  expect(withoutAccess()).toBeGreaterThanOrEqual(RESIDENTS);
});
