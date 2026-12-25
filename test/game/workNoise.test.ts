import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

const site = { q: -20, r: 5 };

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

function placeTurbine(distance: number) {
  board.setBuilding(
    { q: site.q - distance, r: site.r },
    definitions.BuildingDefinition.LargeWindTurbine,
  );
}

test("without a large wind turbine no workplace is disturbed", () => {
  game.build("Woodcutter", site);
  game.calculateWeek();
  expect(game.getWorkSlots().length).toBeGreaterThan(0);
  expect(game.getWorkNoisePenaltyAt(site)).toBe(0);
  expect(game.getWorkNoisePenaltyAt({ q: 7, r: 7 })).toBe(0);
});

test("a staffed construction site next to a large wind turbine is disturbed", () => {
  placeTurbine(1);
  game.build("Woodcutter", site);
  game.calculateWeek();
  expect(game.getWorkSlots().length).toBeGreaterThan(0);
  expect(game.getWorkNoisePenaltyAt(site)).toBe(10);
  const factor = game
    .getState()
    .satisfactionFactors.find(({ id }) => id === "workNoise")!;
  expect(factor.residents).toBeGreaterThan(0);
  expect(factor.contribution).toBeLessThan(0);
});

test("a workplace 3 tiles from a large wind turbine costs 5 points", () => {
  placeTurbine(3);
  game.build("Woodcutter", site);
  game.calculateWeek();
  expect(game.getWorkNoisePenaltyAt(site)).toBe(5);
});
