import { beforeEach, expect, test, vi } from "vitest";

// neutral weather: the solar fields deliver exactly 2 energy each
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

// full work efficiency: the output is exactly 30 ore
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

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

// the three mountain rows behind the edge, left of the valley of the river
const first = { q: 12, r: -31 };
const second = { q: 12, r: -32 };
const third = { q: 12, r: -33 };
const middle = { q: 0, r: 0 };

function finishedMine(coords: { q: number; r: number }) {
  board.setBuilding(coords, definitions.BuildingDefinition.Mine);
}

test("a mine is accepted in the first mountain row", () => {
  expect(game.canPlace("Mine", first)).toBe(true);
  expect(game.canPlace("Mine", { q: 5, r: -31 })).toBe(true);
});

test("a mine in the second and third row needs a finished mine next to it", () => {
  expect(game.canPlace("Mine", second)).toBe(false);
  expect(game.canPlace("Mine", third)).toBe(false);
  finishedMine(first);
  expect(game.canPlace("Mine", second)).toBe(true);
  expect(game.canPlace("Mine", third)).toBe(false);
  finishedMine(second);
  expect(game.canPlace("Mine", third)).toBe(true);
});

test("a mine is allowed on the free mountain neighbors of a finished mine", () => {
  finishedMine(second);
  for (const { q, r } of hex.DIRECTIONS) {
    const tile = { q: second.q + q, r: second.r + r };
    expect(game.canPlace("Mine", tile)).toBe(true);
  }
});

test("a mine is rejected on land, also next to a finished mine", () => {
  const edge = -board.GRID_RADIUS;
  expect(game.canPlace("Mine", { q: 0, r: edge })).toBe(false);
  expect(game.canPlace("Mine", { q: 12, r: edge })).toBe(false);
  expect(game.canPlace("Mine", middle)).toBe(false);
  finishedMine(first);
  expect(game.canPlace("Mine", { q: 12, r: edge })).toBe(false);
  expect(game.canPlace("Mine", { q: 11, r: edge })).toBe(false);
  finishedMine(middle);
  expect(game.canPlace("Mine", { q: 1, r: 0 })).toBe(false);
});

test("a construction site does not count until it is finished", () => {
  const mine = definitions.BuildingDefinition.Mine;
  board.placeBuilding(first, mine, mine.cost.labor);
  expect(game.canPlace("Mine", second)).toBe(false);
  board.workOnSite(board.getConstructionSites()[0], mine.cost.labor);
  board.completeSites();
  expect(game.canPlace("Mine", second)).toBe(true);
});

test("the river tile of the mountain edge row is no site", () => {
  const river = board.getRiverCourse(board.GRID_RADIUS)[0];
  expect(river.r).toBe(-board.GRID_RADIUS);
  expect(game.canPlace("Mine", river)).toBe(false);
});

test("a mine and a pumped storage plant cannot share a tile", () => {
  finishedMine(second);
  // the plant fills the three rows, and a mine in its footprint blocks it
  expect(game.canPlace("PumpedStorage", second)).toBe(false);
  board.placeBuilding(
    { q: 4, r: -32 },
    definitions.BuildingDefinition.PumpedStorage,
  );
  // a mine on a tile of the plant is rejected, also next to a finished mine
  finishedMine({ q: 6, r: -31 });
  expect(game.canPlace("Mine", { q: 5, r: -31 })).toBe(true);
  expect(game.canPlace("Mine", { q: 4, r: -32 })).toBe(false);
  expect(game.canPlace("Mine", { q: 4, r: -31 })).toBe(false);
  expect(game.canPlace("Mine", { q: 4, r: -33 })).toBe(false);
});

test("demolishing a mine leaves the others working", () => {
  finishedMine(first);
  finishedMine(second);
  expect(game.demolish(board.getPlacedBuilding(first)!)).toBe(true);
  expect(board.getBuilding(second)?.type).toBe("Mine");
  expect(game.canPlace("Mine", third)).toBe(true);
});

test("a mine in the third row gets workers and energy and delivers 30 ore", () => {
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(30);
  finishedMine(first);
  finishedMine(second);
  finishedMine(third);
  // solar fields on the edge row next to the first mine give the energy
  for (const q of [11, 12, 13]) {
    board.setBuilding({ q, r: -30 }, definitions.BuildingDefinition.SolarField);
  }
  game.calculateWeek();
  const report = game.getBuildingReport(third);
  expect(report).toMatchObject({
    workers: 6,
    produced: { ore: 30 },
    consumed: { labor: 6, energy: 2 },
  });
});

test("the quarry is allowed in the middle of the board", () => {
  expect(game.canPlace("Quarry", middle)).toBe(true);
});
