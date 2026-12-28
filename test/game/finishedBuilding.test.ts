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

test("hasFinishedBuilding follows building, finishing and demolishing", () => {
  const { Playground } = definitions.BuildingDefinition;
  const center = { q: 12, r: 0 };
  expect(game.hasFinishedBuilding("Playground")).toBe(false);

  // a construction site does not count
  board.placeBuilding(center, Playground, 1);
  expect(game.hasFinishedBuilding("Playground")).toBe(false);

  board.getPlacedBuilding(center)!.remainingWork = 0;
  board.completeSites();
  expect(game.hasFinishedBuilding("Playground")).toBe(true);
  expect(game.hasFinishedBuilding("School")).toBe(false);

  expect(game.demolish(board.getPlacedBuilding(center)!)).toBe(true);
  expect(game.hasFinishedBuilding("Playground")).toBe(false);
});
