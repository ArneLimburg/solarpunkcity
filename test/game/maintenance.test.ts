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

const SAWMILL = { q: -5, r: 3 };
const PYLON = { q: -3, r: 0 };

// a supermarket (one worker), a sawmill with wood (two workers), a finished
// pylon with arrears and a construction site that takes every worker it gets
function settle(adults: number) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.placeBuilding({ q: -4, r: 3 }, BuildingDefinition.HydroPowerPlant);
  board.setBuilding(SAWMILL, BuildingDefinition.Sawmill);
  board.getPlacedBuilding(SAWMILL)!.sawmillWood = 4;
  board.setBuilding(PYLON, BuildingDefinition.Pylon);
  board.getPlacedBuilding(PYLON)!.maintenanceArrears = 50;
  game.setPopulation(adults);
  for (const { id } of game.getResidents()) {
    game.setResidentAge(id, 30);
  }
  game.grantResources({ food: 100, wood: 50 });
  game.build("WoodStorage", { q: -6, r: 5 });
}

test("with too few workers the sawmill comes before maintenance", () => {
  settle(3);
  const { workforce } = game.calculateWeek();
  expect(workforce?.production).toBeGreaterThan(0);
  expect(workforce).toMatchObject({ maintenance: 0, construction: 0 });
});

test("maintenance runs directly before the construction sites, also at the top", () => {
  settle(3);
  game.moveStaffingToTop("Construction");
  const { workforce } = game.calculateWeek();
  expect(workforce?.maintenance).toBeGreaterThan(0);
  expect(workforce?.production).toBe(1); // only the supermarket
});

test("with more workers maintenance comes before a construction site", () => {
  settle(4);
  const { workforce } = game.calculateWeek();
  expect(workforce?.maintenance).toBeGreaterThan(0);
  expect(workforce).toMatchObject({ construction: 0, free: 0 });
});

test("the workforce rows add up to all adults", () => {
  settle(12);
  const adults = game.getResidents().length;
  const { workforce } = game.calculateWeek();
  const rows = Object.values(workforce!).reduce((sum, value) => sum + value, 0);
  expect(workforce!.maintenance).toBeGreaterThan(0);
  expect(rows).toBe(adults);
});

test("demolishing a building removes its arrears", () => {
  settle(4);
  const pylon = board.getPlacedBuilding(PYLON)!;
  expect(pylon.maintenanceArrears).toBe(50);
  expect(game.demolish(pylon)).toBe(true);
  expect(board.getPlacedBuilding(PYLON)?.maintenanceArrears).toBeUndefined();
  expect(
    board.getPlacedBuildings().some(({ maintenanceArrears }) => {
      return maintenanceArrears === 50;
    }),
  ).toBe(false);
});
