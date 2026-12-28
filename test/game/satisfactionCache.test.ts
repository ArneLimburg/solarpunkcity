import { beforeEach, expect, test, vi } from "vitest";

const calls = vi.hoisted(() => ({ satisfaction: 0 }));

vi.mock("../../src/population/satisfaction", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/population/satisfaction")>();
  return {
    ...original,
    calculateSatisfaction: (
      ...args: Parameters<typeof original.calculateSatisfaction>
    ) => {
      calls.satisfaction++;
      return original.calculateSatisfaction(...args);
    },
  };
});

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  calls.satisfaction = 0;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

test("one week computes the satisfaction at most twice", () => {
  game.getState();
  calls.satisfaction = 0;
  game.calculateWeek();
  expect(calls.satisfaction).toBeLessThanOrEqual(2);
});

test("getState twice in a row does not compute the satisfaction again", () => {
  game.getState();
  const after = calls.satisfaction;
  const first = game.getState();
  const second = game.getState();
  expect(calls.satisfaction).toBe(after);
  expect(second.satisfaction).toBe(first.satisfaction);
  expect(second.ecology).toBe(first.ecology);
});

test("building and demolishing are visible in the next state", () => {
  const before = game.getState();
  const tile = { q: 10, r: 0 };
  board.setBuilding(tile, definitions.BuildingDefinition.Farm);
  const built = game.getState();
  expect(built.ecology).toBeLessThan(before.ecology);
  board.setBuilding(tile, definitions.BuildingDefinition.Forest);
  expect(game.getState().ecology).toBe(before.ecology);
});

test("a cut stand is visible in the ecology", async () => {
  const stands = await import("../../src/engine/forestStands");
  const tile = { q: 10, r: 0 };
  board.setBuilding(tile, definitions.BuildingDefinition.Forest);
  const before = game.getState().ecology;
  const version = stands.getStandsVersion();
  stands.cutStands(board.getPlacedBuilding(tile)!, 0, 3);
  expect(stands.getStandsVersion()).toBe(version + 1);
  expect(game.getState().ecology).toBeLessThan(before);
});

test("setPopulation, birth dates and parents are visible in the next state", () => {
  const initial = game.getState();
  game.setPopulation(20);
  const grown = game.getState();
  expect(grown.population).toBe(20);
  expect(grown.residents).toHaveLength(20);
  const computed = calls.satisfaction;
  const id = grown.residents[0].id;
  game.setResidentAge(id, 5);
  const child = game.getState();
  expect(calls.satisfaction).toBeGreaterThan(computed);
  expect(child.residents[0].birthDate).not.toBe(grown.residents[0].birthDate);
  const computedAfterAge = calls.satisfaction;
  game.setParents(id, [grown.residents[1].id]);
  const parented = game.getState();
  expect(calls.satisfaction).toBeGreaterThan(computedAfterAge);
  expect(parented.residents[0].parentIds).toEqual([grown.residents[1].id]);
  expect(initial.population).toBeLessThan(grown.population);
});
