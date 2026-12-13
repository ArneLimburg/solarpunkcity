import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

// 8 / 0.95 is not a whole number: the last week has less work than a builder-week
const WORK_RATE = 0.95;

function placeWoodcutterSite(at: { q: number; r: number }, siteWood: number) {
  board.placeBuilding(
    at,
    definitions.BuildingDefinition.Woodcutter,
    8,
    siteWood,
    WORK_RATE,
  );
}

test("a site whose supply holds exactly the cost finishes within its plan", () => {
  const at = { q: -20, r: 5 };
  placeWoodcutterSite(at, 3);
  const [site] = board.getConstructionSites();
  const plan = site.originalPlan!;
  expect(plan).toBe(9);
  const stock = game.getState().resources.wood;
  let weeks = 0;
  while (board.getConstructionSites().length > 0 && weeks < plan) {
    game.calculateWeek();
    weeks++;
  }
  expect(board.getConstructionSites()).toEqual([]);
  expect(weeks).toBeLessThanOrEqual(plan);
  expect(site.siteWood ?? 0).toBeCloseTo(0); // cleared on completion
  expect(game.getState().resources.wood).toBe(stock);
});

test("a site whose supply and stock do not cover the remaining wood waits", async () => {
  placeWoodcutterSite({ q: -20, r: 5 }, 0);
  const [site] = board.getConstructionSites();
  site.remainingWork = 0.4;
  site.remainingWood = 0.15;
  site.siteWood = 0.1; // less than the remaining wood and one builder-week
  const state = game.calculateWeek();
  expect(state.sitesWaitingForWood).toBe(1);
  const production = await import("../../src/engine/productionTick");
  expect(production.getSiteProgress(site).status).toBe("waitingForMaterials");
  expect(site.remainingWork).toBeCloseTo(0.4);
});

test("a woodcutter next to the camp is finished in a new game without wood", () => {
  expect(game.getState().resources.wood).toBe(0);
  game.calculateWeek(); // the work efficiency leaves 1 after the first tick
  game.build("Woodcutter", { q: -1, r: 1 });
  const [site] = board.getConstructionSites();
  expect(site.workRate).toBeLessThan(1);
  expect(Number.isInteger(site.remainingWork! / site.workRate!)).toBe(false);
  const plan = site.originalPlan!;
  let weeks = 0;
  while (board.getConstructionSites().length > 0 && weeks < plan + 5) {
    game.calculateWeek();
    weeks++;
  }
  expect(board.getConstructionSites()).toEqual([]);
});
