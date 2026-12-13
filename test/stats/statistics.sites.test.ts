import { beforeEach, expect, test, vi } from "vitest";
import { countSitesByStatus } from "../../src/stats/statistics";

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

test("there is no site report before the first week", () => {
  expect(game.getState().siteReport).toBeUndefined();
});

test("the counts per status match the sites of the week", () => {
  game.build("OrganicHomestead", first);
  game.build("OrganicHomestead", second);
  game.grantResources({ wood: 10 });
  game.calculateWeek(); // the older site takes both builders
  const report = game.getState().siteReport!;
  expect(report.week).toBe(1);
  expect(report.sites).toHaveLength(2);
  expect(report.sites[0]).toMatchObject({
    type: "OrganicHomestead",
    center: first,
    percent: 6,
    builders: 2,
    status: "working",
  });
  expect(report.sites[1]).toMatchObject({
    center: second,
    percent: 0,
    builders: 0,
    status: "waitingForBuilders",
  });
  expect(report.sites[0].id).not.toBe(report.sites[1].id);
  expect(countSitesByStatus(report.sites)).toEqual({
    working: 1,
    waitingForBuilders: 1,
    waitingForMaterials: 0,
    finished: 0,
  });
});

test("a site that is completed in the week is finished and then gone", () => {
  game.build("OrganicHomestead", first);
  game.grantResources({ wood: 10 });
  for (let week = 0; week < 16; week++) {
    game.calculateWeek();
  }
  const report = game.getState().siteReport!;
  expect(report.sites).toMatchObject([
    { center: first, percent: 100, status: "finished" },
  ]);
  expect(countSitesByStatus(report.sites).finished).toBe(1);
  game.calculateWeek();
  expect(game.getState().siteReport!.sites).toEqual([]);
});
