import { beforeEach, expect, test, vi } from "vitest";

// neutral weather: the solar fields deliver exactly 2 energy each
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

// full work efficiency: the output depends on the buildings only
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const mine = { q: 12, r: -33 };

// a far mine in the mountains, staffed by the settlement at the center
function runFarMine(railway: boolean) {
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(30);
  for (const coords of [{ q: 12, r: -31 }, { q: 12, r: -32 }, mine]) {
    board.setBuilding(coords, definitions.BuildingDefinition.Mine);
  }
  for (const q of [11, 12, 13]) {
    board.setBuilding({ q, r: -30 }, definitions.BuildingDefinition.SolarField);
  }
  if (railway) {
    for (let q = -6; q <= 6; q++) {
      board.setBuilding({ q, r: 6 }, definitions.BuildingDefinition.Track);
    }
  }
  game.calculateWeek();
  return game.getBuildingReport(mine);
}

test("the output of a far mine is the same with and without a railway", () => {
  const without = runFarMine(false);
  expect(without).toMatchObject({ workers: 6, produced: { ore: 30 } });
  vi.resetModules();
  return Promise.all([
    import("../../src/engine/board"),
    import("../../src/game/game"),
    import("../../src/engine/gameDefinitions"),
  ]).then(([b, g, d]) => {
    board = b;
    game = g;
    definitions = d;
    expect(runFarMine(true)).toEqual(without);
  });
});

test("the workers of a far mine lose points and the state offers them", () => {
  runFarMine(false);
  const loss = game.getCommuteLoss();
  expect(loss.workers).toBeGreaterThan(0);
  expect(loss.points).toBeGreaterThanOrEqual(10 * loss.workers);
  expect(loss.points).toBeLessThanOrEqual(20 * loss.workers);
});

test("without work nobody loses points for the way", () => {
  game.setPopulation(10);
  game.calculateWeek();
  expect(game.getCommuteLoss()).toEqual({ workers: 0, points: 0 });
});
