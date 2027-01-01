import { beforeEach, expect, test, vi } from "vitest";
import type { BuildingType } from "../../src/engine/gameDefinitions";
import type { HexCoordinates } from "../../src/engine/board";
import {
  emptyResources,
  hasEnoughResources,
  snapResources,
} from "../../src/engine/resources";

// mulberry32
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(Math, "random").mockImplementation(seededRandom(7));
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
});

const TINY = -8.9e-16;

function withTinyNegativePlanks() {
  const data = game.exportGame();
  data.resources.planks = TINY;
  game.restoreGame(data);
}

test("a stock a tiny amount below zero does not block building", () => {
  game.unlockAll();
  const spot = { q: -20, r: 5 };
  withTinyNegativePlanks();
  expect(game.getState().resources.planks).toBe(TINY);
  expect(game.canBuild("WoodStorage", spot)).toBe(true);
  game.calculateWeek();
  expect(game.getState().resources.planks).toBe(0);
  expect(game.canBuild("WoodStorage", spot)).toBe(true);
});

test("a save with a tiny negative stock can build after one tick", () => {
  game.unlockAll();
  const spot = { q: -20, r: 5 };
  withTinyNegativePlanks();
  const saved = game.exportGame();
  expect(saved.resources.planks).toBe(TINY);
  game.restoreGame(saved);
  game.calculateWeek();
  expect(game.getState().resources.planks).toBeGreaterThanOrEqual(0);
  expect(game.canBuild("WoodStorage", spot)).toBe(true);
});

test("a real shortfall is still rejected", () => {
  expect(
    hasEnoughResources(
      { ...emptyResources, planks: -0.01 },
      { ...emptyResources },
    ),
  ).toBe(false);
  expect(
    hasEnoughResources(
      { ...emptyResources, planks: 1 },
      { ...emptyResources, planks: 1.01 },
    ),
  ).toBe(false);
  expect(
    hasEnoughResources(
      { ...emptyResources, planks: TINY },
      { ...emptyResources },
    ),
  ).toBe(true);
});

test("amounts closer to zero than 1e-9 become exactly 0", () => {
  const snapped = snapResources({
    ...emptyResources,
    planks: TINY,
    wood: 5e-10,
    food: 0.5,
    energy: -0.5,
  });
  expect(snapped.planks).toBe(0);
  expect(Object.is(snapped.planks, -0)).toBe(false);
  expect(snapped.wood).toBe(0);
  expect(snapped.food).toBe(0.5);
  expect(snapped.energy).toBe(-0.5);
});

function place(type: BuildingType, coords: HexCoordinates): boolean {
  if (!game.canBuild(type, coords)) return false;
  game.build(type, coords);
  return true;
}

test.each([1, 2, 3])(
  "sites that use up all planks never leave a resource below zero (seed %i)",
  async (seed) => {
    vi.resetModules();
    vi.spyOn(Math, "random").mockImplementation(seededRandom(seed));
    board = await import("../../src/engine/board");
    game = await import("../../src/game/game");
    game.unlockAll();
    game.grantResources({ wood: 400, food: 200 });
    const row = (type: BuildingType, r: number, count: number) => {
      for (let index = 0; index < count; index++) {
        place(type, { q: -12 + index * 2, r });
      }
    };
    row("WoodStorage", -8, 2);
    row("Sawmill", -6, 8);
    row("Woodcutter", -4, 14);
    row("SolarField", -2, 8);
    row("SolarField", 0, 8);
    row("Farm", 2, 6);
    row("AppartmentBuilding", 4, 6);
    game.finishConstruction();
    game.setPopulation(80);
    const sites: HexCoordinates[] = [];
    for (let q = -14; q <= 14; q++) {
      sites.push({ q, r: 7 });
    }
    let next = 0;
    for (let week = 0; week < 60; week++) {
      // up to six sites at a time that use up the planks
      let open = board
        .getBuiltTiles()
        .filter((tile) => board.getPlacedBuilding(tile)?.remainingWork).length;
      while (open < 6 && next < sites.length) {
        const type = next % 2 === 0 ? "SolarField" : "AppartmentBuilding";
        if (place(type, sites[next++])) open++;
      }
      game.calculateWeek();
      for (const value of Object.values(game.getState().resources)) {
        expect(value).toBeGreaterThanOrEqual(0);
      }
    }
  },
  60_000,
);
