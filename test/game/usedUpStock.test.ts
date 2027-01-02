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

// the free forest places around the camp, ring by ring, row by row
function placeNearCamp(type: BuildingType, count: number) {
  const isForest = (tile: HexCoordinates) =>
    board.getPlacedBuilding(tile)?.building.type === "Forest";
  let placed = 0;
  for (let radius = 2; radius < 12; radius++) {
    for (let q = -radius; q <= radius; q++) {
      for (let r = -radius; r <= radius; r++) {
        if (placed === count) return;
        const tiles = board.getBuildingFootprint(type === "Farm" ? 7 : 1, {
          q,
          r,
        });
        if (
          isForest({ q, r }) &&
          tiles.every(isForest) &&
          place(type, { q, r })
        ) {
          placed++;
        }
      }
    }
  }
}

// without the tolerance of `hasEnoughResources` and `snapResources` the planks are at
// -8.9e-16 after the third week with seed 2 and stay there, because the sawmills
// cannot work with an amount below zero either; the other seeds guard further cities
test.each([2, 19, 27])(
  "sites that use up all planks never leave a resource below zero (seed %i)",
  async (seed) => {
    vi.resetModules();
    vi.spyOn(Math, "random").mockImplementation(seededRandom(seed));
    // the order matters: the modules draw random numbers when they are loaded
    game = await import("../../src/game/game");
    board = await import("../../src/engine/board");
    game.unlockAll();
    game.grantResources({ wood: 300 });
    placeNearCamp("WoodStorage", 2);
    placeNearCamp("Sawmill", 4);
    placeNearCamp("Woodcutter", 8);
    placeNearCamp("SolarField", 16);
    placeNearCamp("Farm", 6);
    placeNearCamp("AppartmentBuilding", 6);
    game.finishConstruction();
    game.grantResources({ food: 100 });
    game.setPopulation(80);
    let usedUpWeeks = 0;
    for (let week = 0; week < 60; week++) {
      game.calculateWeek();
      const { resources } = game.getState();
      for (const value of Object.values(resources)) {
        expect(value).toBeGreaterThanOrEqual(0);
      }
      if (board.getConstructionSites().length < 3) {
        placeNearCamp("SolarField", 1);
        placeNearCamp("AppartmentBuilding", 2);
      }
      if (resources.planks === 0 && board.getConstructionSites().length > 0) {
        usedUpWeeks++;
      }
    }
    expect(usedUpWeeks).toBeGreaterThan(0);
  },
  60_000,
);
