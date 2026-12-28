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

// the two residents live in a wooden house at the camp's place, food is plenty
function settle(ages: [number, number]) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.WoodenHouse);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  const week = game.getState().week + 1;
  [...game.getResidents()].forEach((resident, i) => {
    population.setResidentBirthDate(resident.id, birthTime(week, ages[i], 0));
  });
}

test("a forced birth adds a child of age 0 to the home of the two lowest-ID adults", () => {
  settle([30, 40]);
  forced.draw = 0;
  const state = game.calculateWeek();
  expect(state.population).toBe(3);
  const [first, second, child] = game.getResidents();
  expect(child.parentIds).toEqual([first.id, second.id]);
  expect(child.birthDate).toBe(birthTime(state.week, 0, 0));
  const home = game.getHome(first.id)!;
  expect(game.getHome(child.id)).toBe(home);
  expect(game.getOccupants(home).map(({ id }) => id)).toEqual([
    first.id,
    second.id,
    child.id,
  ]);
});

test("without a birth draw the place becomes an adult newcomer", () => {
  settle([30, 40]);
  forced.draw = 0.99;
  const state = game.calculateWeek();
  expect(state.population).toBe(3);
  expect(game.getResidents()[2].parentIds).toEqual([]);
  expect(game.getResidents()[2].age).toBeGreaterThanOrEqual(18);
});

test("a full home gets no child", () => {
  forced.draw = 0;
  game.grantResources({ food: 100 });
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.Supermarket,
  );
  // the camp (2 places, 2 adults) is full, the new house is empty
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.WoodenHouse);
  const state = game.calculateWeek();
  expect(state.population).toBe(3);
  expect(game.getResidents()[2].parentIds).toEqual([]);
  expect(game.getHome(game.getResidents()[2].id)).not.toBe(
    game.getHome(game.getResidents()[0].id),
  );
});

test("an unfinished home or a home with fewer than two adults gets no child", () => {
  const { BuildingDefinition } = definitions;
  settle([30, 10]); // only one adult in the house
  board.placeBuilding({ q: 2, r: 0 }, BuildingDefinition.WoodenHouse, 5);
  forced.draw = 0;
  const state = game.calculateWeek();
  expect(state.population).toBe(3);
  expect(game.getResidents()[2].parentIds).toEqual([]);
});

test("parentIds stay unchanged when a parent dies", () => {
  settle([30, 40]);
  forced.draw = 0;
  game.calculateWeek();
  const born = game.getResidents()[2];
  forced.draw = 0.99;
  game.expireResident(born.parentIds[0]);
  game.calculateWeek();
  const residents = game.getResidents();
  expect(residents.map(({ id }) => id)).not.toContain(born.parentIds[0]);
  expect(residents.find(({ id }) => id === born.id)!.parentIds).toEqual(
    born.parentIds,
  );
});

test("a home that is replaced keeps the parentIds of its residents", () => {
  settle([30, 40]);
  forced.draw = 0;
  game.calculateWeek();
  const born = game.getResidents()[2];
  game.build("WoodenHouse", { q: 0, r: 0 });
  expect(
    [...game.getResidents()].find(({ id }) => id === born.id)!.parentIds,
  ).toEqual(born.parentIds);
});

test("hunger lets a family leave together", () => {
  settle([30, 40]);
  forced.draw = 0;
  game.calculateWeek(); // a child is born
  forced.draw = 0.99;
  game.grantResources({ food: -game.getState().resources.food });
  const state = game.calculateWeek();
  // nothing is harvested: one unit stays, the whole family
  expect(state.population).toBe(3);
});
