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

const farm = { q: 5, r: 0 };

test("only finished buildings that produce food are food producers", () => {
  const before = game.getState().foodProducers.length;
  game.build("Farm", farm);
  game.build("SolarField", { q: 7, r: 0 });
  expect(game.getState().foodProducers).toHaveLength(before); // sites
  game.finishConstruction();
  game.build("Farm", { q: -5, r: 0 }); // still a construction site
  const producers = game.getState().foodProducers;
  expect(producers).toHaveLength(before + 1);
  expect(producers.map(({ center }) => center)).toContainEqual(farm);
});

test("a food producer carries the status of the last tick", () => {
  game.build("Farm", farm);
  game.finishConstruction();
  game.calculateWeek();
  const found = game
    .getState()
    .foodProducers.find(({ center }) => center.q === farm.q);
  expect(found!.status).toBe(game.getBuildingReport(farm)?.status);
});
