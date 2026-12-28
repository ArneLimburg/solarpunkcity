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

const SUPERMARKET = { q: 3, r: 0 };
const SCHOOL = { q: 2, r: 0 };

// two adults and a child in the camp and a house; food for the week
function settle() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.setBuilding(SUPERMARKET, BuildingDefinition.Supermarket);
  board.setBuilding(SCHOOL, BuildingDefinition.School);
  game.setPopulation(3);
  game
    .getState()
    .residents.forEach(({ id }, i) => game.setResidentAge(id, i < 2 ? 30 : 8));
  game.grantResources({ food: 100 });
}

test("the schools are staffed before the supermarket and the supermarket before a construction site", () => {
  settle();
  // a site that would take every worker it can get
  game.grantResources({ wood: 50 });
  game.build("WoodStorage", { q: -3, r: 0 });
  const state = game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 1 });
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({ workers: 1 });
  expect(state.workforce).toMatchObject({
    education: 1,
    production: 1,
    construction: 0,
  });
});

test("with too few workers the schools come first and the supermarket gets what is left", () => {
  settle();
  game.getState().residents.forEach(({ id }, i) => {
    game.setResidentAge(id, i === 0 ? 30 : 8);
  });
  game.grantResources({ food: 100 });
  game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 1 });
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("without staff the food capacity stays 100", () => {
  settle();
  game.getState().residents.forEach(({ id }) => game.setResidentAge(id, 8));
  game.grantResources({ food: 100 });
  game.calculateWeek();
  expect(game.getBuildingReport(SUPERMARKET)?.workers).toBe(0);
  expect(game.getCapacity().food).toBe(100);
});

test("a supermarket without customers reports that it is not needed", () => {
  board.setBuilding(
    { q: 12, r: 0 },
    definitions.BuildingDefinition.Supermarket,
  );
  game.calculateWeek();
  expect(game.getBuildingReport({ q: 12, r: 0 })).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});
