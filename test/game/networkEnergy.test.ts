import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import { emptyResources } from "../../src/engine/resources";

vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let production: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  production = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
});

function building(energyProduced: number, energyConsumed: number): Building {
  return {
    ...definitions.BuildingDefinition.SolarField,
    produces: { ...emptyResources, energy: energyProduced },
    consumes: { ...emptyResources, energy: energyConsumed },
    recycling: undefined,
  };
}

function place(q: number, b: Building) {
  board.placeBuilding({ q, r: 5 }, b);
}

function week() {
  production.applyEnergy(game.distributeEnergy());
}

test("a building in an area without a source is not connected", () => {
  game.unlockAll();
  place(10, building(5, 0));
  place(0, building(0, 1));
  week();
  expect(game.getBuildingNetwork({ q: 0, r: 5 })).toEqual({
    used: 0,
    produced: 0,
    reason: { kind: "notConnected" },
  });
  expect(game.getBuildingNetwork({ q: 10, r: 5 })).toEqual({
    used: 0,
    produced: 5,
    reason: undefined,
  });
});

test("a network with too little energy tells how much is missing", () => {
  game.unlockAll();
  place(0, building(2, 0));
  place(1, building(0, 1));
  place(2, building(0, 3));
  week();
  expect(game.getBuildingNetwork({ q: 2, r: 5 })).toEqual({
    used: 1,
    produced: 2,
    reason: { kind: "short", missing: 3 },
  });
  // a building that got energy has no reason
  expect(game.getBuildingNetwork({ q: 1, r: 5 })?.reason).toBeUndefined();
});

test("empty tiles and buildings of no network have no network", () => {
  game.unlockAll();
  place(0, building(2, 0));
  week();
  expect(game.getBuildingNetwork({ q: 5, r: 5 })).toBeUndefined();
  // placed after the last tick
  place(10, building(0, 1));
  expect(game.getBuildingNetwork({ q: 10, r: 5 })).toBeUndefined();
});

test("the list shows missing energy first and sums up unconnected buildings", () => {
  game.unlockAll();
  place(0, building(5, 0)); // network A: enough
  place(1, building(0, 1));
  place(10, building(1, 0)); // network B: too little
  place(11, building(0, 3));
  place(20, building(0, 1)); // not connected
  place(30, building(0, 1)); // not connected
  week();
  const listing = game.getNetworkListingOfWeek();
  expect(listing.visible).toBe(true);
  expect(listing.notConnected).toBe(2);
  expect(listing.networks.map(({ missing }) => missing)).toEqual([3, 0]);
});

test("the list is hidden with a single network", () => {
  game.unlockAll();
  place(0, building(5, 0));
  place(1, building(0, 1));
  week();
  const listing = game.getNetworkListingOfWeek();
  expect(listing.visible).toBe(false);
  expect(listing.networks).toHaveLength(1);
  expect(listing.notConnected).toBe(0);
});
