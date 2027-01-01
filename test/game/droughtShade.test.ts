import { beforeEach, expect, test, vi } from "vitest";

// a drought without frost in every week
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  isDrought: () => true,
  isFrost: () => false,
  getHarvestWeatherFactor: (_seed: number, _week: number, drought = 0.7) =>
    drought,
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

test("the field efficiency of a farm in a drought follows its panels", () => {
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition.Farm);
  const farm = board.getPlacedBuilding({ q: 2, r: 5 })!;
  expect(game.getFieldEfficiency()).toBe(70);
  expect(game.getFieldEfficiency(farm)).toBe(70);
  farm.fields = [0, 1, 2, 3, 4, 5];
  farm.extensions = farm.fields.map((): "FieldSolar" => "FieldSolar");
  expect(game.getFieldEfficiency(farm)).toBe(85);
  expect(game.getFieldEfficiency()).toBe(70);
});
