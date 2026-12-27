import { beforeEach, expect, test, vi } from "vitest";

// no drought or frost: the random weather must not change the harvest
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getHarvestWeatherFactor: () => 1,
}));

let game: typeof import("../../src/game/game");

beforeEach(async () => {
  vi.resetModules();
  game = await import("../../src/game/game");
});

const first = { q: 1, r: 0 };
const second = { q: 2, r: 0 };

test("a new site is at 0 % and waits for builders", () => {
  game.build("OrganicHomestead", first);
  expect(game.getConstructionReport(first)).toEqual({
    percent: 0,
    remainingWork: 32,
    builders: 0,
    work: 0,
    workRate: 1,
    originalPlan: 16,
  });
});

test("the progress changes with the completed work only", () => {
  game.build("OrganicHomestead", first);
  game.grantResources({ wood: 10 });
  game.calculateWeek(); // 2 builders of 32 worker-weeks
  expect(game.getConstructionReport(first)).toEqual({
    percent: 6,
    remainingWork: 30,
    builders: 2,
    work: 2,
    workRate: 1,
    originalPlan: 16,
    estimate: 15,
  });
  for (let week = 1; week < 16; week++) {
    expect(game.getConstructionReport(first)).toBeDefined();
    game.calculateWeek();
  }
  expect(game.getConstructionReport(first)).toBeUndefined(); // finished
});

test("a site without builders stays where it is", () => {
  game.build("OrganicHomestead", first);
  game.build("OrganicHomestead", second);
  game.grantResources({ wood: 10 });
  game.calculateWeek(); // the older site takes both builders
  expect(game.getConstructionReport(second)).toEqual({
    percent: 0,
    remainingWork: 32,
    builders: 0,
    work: 0,
    workRate: 1,
    originalPlan: 16,
    status: "waitingForBuilders",
  });
});

test("finished buildings and empty tiles have no construction report", () => {
  expect(game.getConstructionReport({ q: 0, r: 0 })).toBeUndefined();
  expect(game.getConstructionReport({ q: 99, r: 0 })).toBeUndefined();
});

test("the recycled wood of the clearing lies in the first storage", () => {
  game.build("WoodStorage", first);
  game.build("WoodStorage", second);
  expect(game.getStoredWood(first)).toBe(6);
  expect(game.getStoredWood(second)).toBe(0);
  expect(game.getStoredWood({ q: 3, r: 0 })).toBe(0);
  expect(game.getStoredWood({ q: 99, r: 0 })).toBe(0);
});

test("granted wood that fits no storage is a remainder", () => {
  game.build("WoodStorage", first);
  game.grantResources({ wood: 244 });
  expect(game.getStoredWood(first)).toBe(100);
  expect(game.getState().resources.wood).toBe(247);
});

test("the field efficiency is the harvest factor in percent", () => {
  expect(game.getFieldEfficiency()).toBe(100);
});
