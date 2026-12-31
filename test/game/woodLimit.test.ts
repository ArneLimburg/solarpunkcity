import { beforeEach, expect, test, vi } from "vitest";
import { getWoodLimit } from "../../src/engine/woodcutter";

// full work efficiency: the way to work does not change the harvest here
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let game: typeof import("../../src/game/game");
let board: typeof import("../../src/engine/board");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
});

test("the limit names the smallest factor below the maximum of 4", () => {
  expect(getWoodLimit(30, 1, 100, 9)).toBe("workers");
  expect(getWoodLimit(4, 2, 100, 9)).toBe("forest-area");
  expect(getWoodLimit(30, 2, 100, 1)).toBe("mature-stands");
  expect(getWoodLimit(30, 2, 1.5, 9)).toBe("storage");
});

test("there is no limit at the maximum and ties name the first factor", () => {
  expect(getWoodLimit(30, 2, 100, 9)).toBeUndefined();
  expect(getWoodLimit(30, 2, 4, 9)).toBeUndefined();
  expect(getWoodLimit(4, 1, 100, 2)).toBe("workers");
  // the work efficiency scales the workers and the area, and the maximum
  expect(getWoodLimit(30, 2, 100, 9, 1.25)).toBeUndefined();
  expect(getWoodLimit(30, 1, 100, 9, 0.75)).toBe("workers");
});

test("the forest report counts the tiles in reach and drops when one is built on", () => {
  const home = { q: -20, r: 5 };
  expect(game.getForestReport(home)).toBeUndefined();
  game.build("Woodcutter", home);
  game.finishConstruction();
  const before = game.getForestReport(home)!;
  expect(before.tiles).toBe(36);
  expect(before.mature).toBe(36 * 3);
  expect(before.saplings).toBe(0);
  expect(before.harvested).toBe(0);
  expect(before.limit).toBeUndefined();
  game.build("WoodStorage", { q: home.q + 1, r: home.r });
  game.finishConstruction();
  expect(game.getForestReport(home)!.tiles).toBe(35);
  expect(game.getForestReport({ q: home.q + 1, r: home.r })).toBeUndefined();
  expect(board.getPlacedBuilding(home)).toBeDefined();
});

test("a woodcutter under construction has no forest report", () => {
  const home = { q: -20, r: 5 };
  game.build("Woodcutter", home);
  expect(board.getPlacedBuilding(home)?.remainingWork).toBeDefined();
  expect(game.getForestReport(home)).toBeUndefined();
});

test("the forest report shows the harvest and its limit of the last week", () => {
  const home = { q: -20, r: 5 };
  game.build("Woodcutter", home);
  game.finishConstruction();
  // without storage the wood stays in the yard (capacity 10): 4, 8, then the
  // free yard of 2 limits the harvest, then it is full
  game.calculateWeek();
  expect(game.getForestReport(home)!.harvested).toBe(4);
  expect(game.getForestReport(home)!.limit).toBeUndefined();
  game.calculateWeek();
  game.calculateWeek();
  expect(game.getForestReport(home)!.harvested).toBe(2);
  expect(game.getForestReport(home)!.limit).toBe("storage");
  game.calculateWeek();
  expect(game.getForestReport(home)!.harvested).toBe(0);
  expect(game.getForestReport(home)!.limit).toBe("storage");
  // a storage orders the wood from the yard, the woodcutter works again
  game.build("WoodStorage", { q: -20, r: 7 });
  game.finishConstruction();
  // the wood of the camp's yard would take the carriers away from the woodcutter
  for (let week = 0; week < 2; week++) {
    board.getPlacedBuilding({ q: 0, r: 0 })!.yard = 0;
    game.calculateWeek();
  }
  const report = game.getForestReport(home)!;
  expect(report.harvested).toBeGreaterThan(0);
  expect(report.mature).toBeLessThan(36 * 3);
});
