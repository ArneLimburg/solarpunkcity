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

// adults and a child in the camp and a house; food for the week
function settle(adults = 3) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.setBuilding(SUPERMARKET, BuildingDefinition.Supermarket);
  board.setBuilding(SCHOOL, BuildingDefinition.School);
  game.setPopulation(adults + 1);
  game
    .getResidents()
    .forEach(({ id }, i) => game.setResidentAge(id, i < adults ? 30 : 8));
  game.grantResources({ food: 100 });
}

test("the supermarket is staffed before the schools and the schools before a construction site", () => {
  settle();
  // a site that would take every worker it can get
  game.grantResources({ wood: 50 });
  game.build("WoodStorage", { q: -3, r: 0 });
  const state = game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({ workers: 1 });
  expect(state.workforce).toMatchObject({
    education: 2,
    production: 1,
    construction: 0,
  });
});

test("with too few workers the supermarket comes first and the schools get what is left", () => {
  settle(2);
  game.calculateWeek();
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({ workers: 1 });
  // a school only opens with all its teachers
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("the report of a supermarket and of a ground-floor supermarket", () => {
  settle();
  game.calculateWeek();
  expect(game.getSupermarketReport(SUPERMARKET)).toMatchObject({
    customers: 5,
    served: 5,
    workers: 1,
    needed: 1,
    maxWorkers: 15,
  });
  expect(game.getSupermarketReport({ q: 9, r: 9 })).toBeUndefined();
  expect(game.getState().groceryGaps).toEqual({
    noSource: 0,
    full: 0,
    unstaffed: 0,
  });
  const host = board.getPlacedBuilding({ q: 3, r: 1 })!;
  expect(game.getFacilitySupermarketReport(host)).toBeUndefined();
  host.facilities = [
    {
      building: definitions.BuildingDefinition.Supermarket,
      center: host.center,
      sequence: host.sequence,
      facilityOf: host,
    },
  ];
  expect(game.getFacilitySupermarketReport(host)).toBeUndefined();
  // a change of the board makes the facility part of the finished buildings
  board.setBuilding({ q: -5, r: 5 }, definitions.BuildingDefinition.Woodcutter);
  game.calculateWeek();
  expect(game.getFacilitySupermarketReport(host)).toMatchObject({
    maxWorkers: 15,
  });
});

test("without staff the food capacity stays 100", () => {
  settle();
  game.getResidents().forEach(({ id }) => game.setResidentAge(id, 8));
  game.grantResources({ food: 100 });
  game.calculateWeek();
  expect(game.getBuildingReport(SUPERMARKET)?.workers).toBe(0);
  expect(game.getCapacity().food).toBe(104); // 100 and the store of the camp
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
