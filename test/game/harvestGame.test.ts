import { beforeEach, expect, test, vi } from "vitest";

// drought and frost in the same week
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  isDrought: () => true,
  isFrost: () => true,
  getHarvestWeatherFactor: () => 0.7 * 0.8,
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

test("drought and frost together multiply with the ecology factor", () => {
  const forest = definitions.BuildingDefinition.Forest;
  board.setBuilding({ q: 0, r: 0 }, forest);
  expect(game.getState()).toMatchObject({ drought: true, frost: true });
  expect(game.getFieldEfficiency()).toBe(56);

  // ecology 50 % gives the harvest 0.5, times the weather 0.56
  const poor = { ...forest, ecology: 0.5 };
  for (let q = -30; q <= 30; q++) {
    for (let r = -30; r <= 30; r++) {
      if (board.isOnBoard({ q, r })) board.setBuilding({ q, r }, poor);
    }
  }
  expect(game.getFieldEfficiency()).toBe(28);

  // a farm of 10 food with one worker produces 10 * 0.28 in the week
  board.setBuilding(
    { q: 0, r: 0 },
    {
      ...poor,
      produces: { ...forest.produces, wood: 0, food: 10 },
      consumes: { ...forest.consumes, labor: 1 },
    },
  );
  const { foodBalance, population } = game.calculateWeek();
  expect(foodBalance).toBeCloseTo(2.8 - population, 5);
});
