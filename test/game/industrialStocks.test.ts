import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let stocks: typeof import("../../src/engine/stocks");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  stocks = await import("../../src/engine/stocks");
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(30);
});

function place(q: number, building: Building, r = 4) {
  board.placeBuilding({ q, r }, building);
  return board.getPlacedBuilding({ q, r })!;
}

function sumOf(material: (typeof stocks.STOCK_MATERIALS)[number]) {
  return stocks.getTotalStock(
    stocks.getStorages(board.getPlacedBuildings(), material),
    material,
  );
}

function expectSums() {
  const { resources } = game.getState();
  for (const material of stocks.STOCK_MATERIALS) {
    expect(sumOf(material), material).toBeCloseTo(resources[material], 6);
  }
}

test("the stocks of ore, stone, steel and concrete add up to the game state", () => {
  const { Steelworks, ConcretePlant, Quarry, Mine, HydroPowerPlant, Pylon } =
    definitions.BuildingDefinition;
  const works = place(0, Steelworks);
  place(2, ConcretePlant);
  place(4, Quarry);
  place(6, Mine);
  for (let index = 0; index < 6; index++) {
    place(index, Pylon, 3);
    place(index, HydroPowerPlant, 2);
  }
  game.grantResources({ ore: 60, hydrogen: 40, stone: 30, scrap: 20 });
  expectSums();
  const extra = place(8, Steelworks);
  game.grantResources({ steel: 30 });
  expectSums();
  expect(game.demolish(extra)).toBe(true);
  expectSums();
  expect(works.stock?.steel ?? 0).toBeGreaterThan(0);
  for (let week = 0; week < 50; week++) {
    game.calculateWeek();
    expectSums();
  }
  const { resources } = game.getState();
  expect(
    resources.steel + resources.concrete + resources.stone,
  ).toBeGreaterThan(0);
}, 60000);
