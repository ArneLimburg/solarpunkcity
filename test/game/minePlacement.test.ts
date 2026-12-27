import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let hex: typeof import("../../src/engine/hexGeometry");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  hex = await import("../../src/engine/hexGeometry");
});

const middle = { q: 0, r: 0 };

function finishedMine(coords: { q: number; r: number }) {
  board.setBuilding(coords, definitions.BuildingDefinition.Mine);
}

test("a mine is allowed in the mountain edge row only", () => {
  const edge = -board.GRID_RADIUS;
  expect(game.canPlace("Mine", { q: 0, r: edge })).toBe(true);
  expect(game.canPlace("Mine", { q: 0, r: edge + 1 })).toBe(false);
  expect(game.canPlace("Mine", middle)).toBe(false);
});

test("a mine is allowed on the six neighbors of a finished mine", () => {
  finishedMine(middle);
  for (const { q, r } of hex.DIRECTIONS) {
    expect(game.canPlace("Mine", { q, r })).toBe(true);
  }
  expect(game.canPlace("Mine", { q: 2, r: 0 })).toBe(false);
});

test("a construction site does not count until it is finished", () => {
  const mine = definitions.BuildingDefinition.Mine;
  board.placeBuilding(middle, mine, mine.cost.labor);
  expect(game.canPlace("Mine", { q: 1, r: 0 })).toBe(false);
  board.workOnSite(board.getConstructionSites()[0], mine.cost.labor);
  board.completeSites();
  expect(game.canPlace("Mine", { q: 1, r: 0 })).toBe(true);
});

test("the river tile of the mountain edge row is no site", () => {
  const river = board.getRiverCourse(board.GRID_RADIUS)[0];
  expect(river.r).toBe(-board.GRID_RADIUS);
  expect(board.getBuilding(river)?.type).toBe("River");
  expect(game.canPlace("Mine", river)).toBe(false);
});

test("the new tiles of the mountain edge row are allowed after growth", () => {
  const edge = -board.GRID_RADIUS;
  const qMax = board.getBoardBounds().qMax;
  board.expandBoard();
  const grown = board.getBoardBounds().qMax;
  expect(grown).toBeGreaterThan(qMax);
  const tile = { q: grown - board.GRID_RADIUS, r: edge };
  expect(board.isOnBoard(tile)).toBe(true);
  expect(game.canPlace("Mine", tile)).toBe(true);
});

test("demolishing the mine at the edge leaves a chain usable", () => {
  const edge = -board.GRID_RADIUS;
  const first = { q: 0, r: edge };
  const second = { q: 0, r: edge + 1 };
  finishedMine(first);
  finishedMine(second);
  expect(game.demolish(board.getPlacedBuilding(first)!)).toBe(true);
  expect(board.getBuilding(second)?.type).toBe("Mine");
  expect(game.canPlace("Mine", { q: 0, r: edge + 2 })).toBe(true);
});

test("the quarry is allowed in the middle of the board", () => {
  expect(game.canPlace("Quarry", middle)).toBe(true);
});
