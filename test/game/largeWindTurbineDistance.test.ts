import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

const origin = { q: -4, r: 0 };

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

function finishedTurbine() {
  board.setBuilding(origin, definitions.BuildingDefinition.LargeWindTurbine);
}

function turbineSite() {
  const turbine = definitions.BuildingDefinition.LargeWindTurbine;
  board.placeBuilding(origin, turbine, turbine.cost.labor);
}

test("the distance is 6 tiles", () => {
  expect(definitions.LARGE_WIND_TURBINE_MIN_DISTANCE).toBe(6);
});

test("a large wind turbine needs distance 6 to a finished one", () => {
  finishedTurbine();
  expect(game.canPlace("LargeWindTurbine", { q: 2, r: 0 })).toBe(true);
  expect(game.canPlace("LargeWindTurbine", { q: 1, r: 0 })).toBe(false);
});

test("a construction site counts like a finished turbine", () => {
  turbineSite();
  expect(game.canPlace("LargeWindTurbine", { q: 2, r: 0 })).toBe(true);
  expect(game.canPlace("LargeWindTurbine", { q: 1, r: 0 })).toBe(false);
});

test("small wind turbines and homes may stand next to a large one", () => {
  finishedTurbine();
  expect(game.canPlace("WindTurbine", { q: -3, r: 0 })).toBe(true);
  expect(game.canPlace("OrganicHomestead", { q: -3, r: 1 })).toBe(true);
});

test("a large wind turbine may be placed next to a small one or a home", () => {
  board.setBuilding(origin, definitions.BuildingDefinition.WindTurbine);
  board.setBuilding(
    { q: -3, r: 1 },
    definitions.BuildingDefinition.OrganicHomestead,
  );
  expect(game.canPlace("LargeWindTurbine", { q: -3, r: 0 })).toBe(true);
  expect(game.canPlace("LargeWindTurbine", { q: -3, r: 2 })).toBe(true);
});

test("after a demolition the place is free again", () => {
  finishedTurbine();
  expect(game.canPlace("LargeWindTurbine", { q: 1, r: 0 })).toBe(false);
  expect(game.demolish(board.getPlacedBuilding(origin)!)).toBe(true);
  expect(game.canPlace("LargeWindTurbine", { q: 1, r: 0 })).toBe(true);
});
