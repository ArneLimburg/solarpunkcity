import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import { emptyResources } from "../../src/engine/resources";

// neutral weather: these tests check the sign rules, not the weather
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

// a building that only produces and consumes energy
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

// one weekly distribution applied
function week() {
  production.applyEnergy(game.distributeEnergy());
}

test("a separate area with several buildings has one sign above the oldest", () => {
  game.unlockAll();
  place(10, building(5, 0)); // a plant of its own area
  place(0, building(0, 1));
  place(1, building(0, 1));
  place(2, building(0, 1));
  week();
  expect(game.getPowerSignCenters()).toEqual([{ q: 0, r: 5 }]);
});

test("a connected area, a network with too little energy and a self-sufficient home have none", () => {
  game.unlockAll();
  place(0, building(5, 0));
  place(1, building(0, 1));
  place(10, building(1, 0));
  place(11, building(0, 3)); // a plant that produces too little
  board.placeBuilding(
    { q: 20, r: 5 },
    definitions.BuildingDefinition.WoodenHouse,
  );
  week();
  expect(production.getUnpowered().size).toBe(1);
  expect(game.getPowerSignCenters()).toEqual([]);
});

test("a home that exports rooftop energy supplies its area", () => {
  game.unlockAll();
  place(10, building(5, 0)); // a plant elsewhere
  place(0, building(0, 1));
  board.placeBuilding(
    { q: 1, r: 5 },
    definitions.BuildingDefinition.WoodenHouse,
  );
  week();
  expect(production.getUnpowered().size).toBe(1);
  expect(game.getPowerSignCenters()).toEqual([]);
});

test("a charged storage supplies its area", () => {
  game.unlockAll();
  place(0, building(5, 0));
  board.placeBuilding(
    { q: 1, r: 5 },
    definitions.BuildingDefinition.BatteryStorage,
  );
  week(); // the surplus charges the battery
  expect(game.getPowerSignCenters()).toEqual([]);
  // the plant is gone, a consumer takes its place and the battery runs dry
  board.setBuilding({ q: 0, r: 5 }, definitions.BuildingDefinition.Forest);
  place(2, building(0, 40));
  week();
  expect(game.getPowerSignCenters()).toEqual([]);
  // the charge is too small for the consumer, which stays without energy, but
  // the area still has a source
  expect(production.getUnpowered().size).toBe(1);
  expect(production.getEnergyStorage().total.stored).toBeGreaterThan(0);
});

test("there are no signs before the first power plant", () => {
  place(0, building(0, 1));
  week();
  expect(game.getPowerSignCenters()).toEqual([]);
});
