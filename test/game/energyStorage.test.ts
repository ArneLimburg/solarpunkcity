import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import type { PlacedBuilding } from "../../src/engine/board";
import { emptyResources } from "../../src/engine/resources";

// neutral weather: these tests check the storage rules, not the weather
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let production: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let nextQ = 0;

beforeEach(async () => {
  vi.resetModules();
  nextQ = 0;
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

function place(b: Building) {
  const center = { q: nextQ++, r: 5 };
  board.placeBuilding(center, b);
  return board.getPlacedBuilding(center)!;
}

// demolition: the tile is forest again
function remove(placed: PlacedBuilding) {
  board.setBuilding(placed.center, definitions.BuildingDefinition.Forest);
}

const battery = () => definitions.BuildingDefinition.BatteryStorage;

// one weekly distribution applied
function week() {
  const distribution = game.distributeEnergy();
  const surplus = production.applyEnergy(distribution);
  return { distribution, surplus };
}

const total = () => production.getEnergyStorage().total;

test("the battery storage is an energy building in the build menu", () => {
  const b = battery();
  expect(definitions.BuildingTypes.BatteryStorage.category).toBe("ENERGY");
  expect(definitions.isInBuildMenu("BatteryStorage")).toBe(true);
  expect(b.size).toBe(1);
  expect(b.ecology).toBe(0);
  expect(b.cost).toEqual({ ...emptyResources, planks: 20, labor: 200 });
  expect(b.consumes).toEqual(emptyResources);
  expect(b.produces).toEqual(emptyResources);
  expect(b.energyStorage).toEqual({
    capacity: 40,
    charge: 40,
    discharge: 40,
    efficiency: 0.9,
  });
});

test("a surplus of 10 adds 9 to the battery", () => {
  place(building(10, 0));
  place(battery());
  const { distribution, surplus } = week();
  expect(surplus).toBe(0);
  expect(total()).toEqual({
    stored: 9,
    capacity: 40,
    charged: 10,
    discharged: 0,
  });
  // charging counts as used
  expect(distribution.produced).toBe(10);
  expect(distribution.used).toBe(10);
});

test("the battery stops at its capacity and charges at most 40 per week", () => {
  place(building(100, 0));
  place(battery());
  let { surplus } = week();
  expect(surplus).toBe(60);
  expect(total().stored).toBe(36);
  // 4 are free: 4.444 energy are taken in
  ({ surplus } = week());
  expect(total().stored).toBe(40);
  expect(total().charged).toBe(4.444);
  expect(surplus).toBeCloseTo(95.556);
  ({ surplus } = week());
  expect(total().charged).toBe(0);
  expect(surplus).toBe(100);
});

test("in a deficit week the battery discharges and powers consumers", () => {
  const producer = place(building(10, 0));
  place(battery());
  week();
  remove(producer);
  const need = place(building(0, 5));
  const { distribution } = week();
  expect(distribution.unpowered.has(need)).toBe(false);
  expect(distribution.produced).toBe(5);
  expect(distribution.used).toBe(5);
  expect(total()).toEqual({
    stored: 4,
    capacity: 40,
    charged: 0,
    discharged: 5,
  });
});

test("the battery discharges up to 40 per week", () => {
  const producer = place(building(100, 0));
  place(battery());
  place(battery());
  week();
  week();
  expect(total().stored).toBe(80);
  remove(producer);
  const need = place(building(0, 60));
  const { distribution } = week();
  // two batteries of 40 cover 60, one alone would not
  expect(distribution.unpowered.has(need)).toBe(false);
  expect(total().discharged).toBe(60);
  expect(total().stored).toBe(20);
});

test("a battery that cannot cover the deficit is not drained for nothing", () => {
  const producer = place(building(100, 0));
  place(battery());
  week();
  week();
  remove(producer);
  const need = place(building(0, 50));
  const { distribution } = week();
  expect(distribution.unpowered.has(need)).toBe(true);
  expect(distribution.deficit).toBe(50);
  expect(total().stored).toBe(40);
  expect(total().discharged).toBe(0);
});

test("the leftover of a week with an unpowered consumer charges the battery", () => {
  place(building(5, 0));
  const small = place(building(0, 3));
  const big = place(building(0, 4));
  place(battery());
  // the first consumer gets 3 of 5, the second needs 4: 2 are left over
  const { distribution, surplus } = week();
  expect(distribution.unpowered.has(small)).toBe(false);
  expect(distribution.unpowered.has(big)).toBe(true);
  expect(surplus).toBe(0);
  expect(total()).toEqual({
    stored: 1.8,
    capacity: 40,
    charged: 2,
    discharged: 0,
  });
});

test("a permanently unpowered consumer is helped by the stored surplus", () => {
  place(building(30, 0));
  const need = place(building(0, 50));
  place(battery());
  let { distribution } = week();
  expect(distribution.unpowered.has(need)).toBe(true);
  expect(total().stored).toBe(27);
  ({ distribution } = week());
  expect(distribution.unpowered.has(need)).toBe(false);
  expect(total().discharged).toBe(20);
  expect(total().charged).toBe(0);
  expect(total().stored).toBe(7);
});

test("two batteries charge and discharge oldest first", () => {
  const producer = place(building(10, 0));
  const first = place(battery());
  const second = place(battery());
  week();
  let { storages } = production.getEnergyStorage();
  expect(storages.map(({ placed }) => placed)).toEqual([first, second]);
  expect(storages.map(({ stored }) => stored)).toEqual([9, 0]);
  remove(producer);
  place(building(0, 4));
  week();
  ({ storages } = production.getEnergyStorage());
  expect(storages.map(({ stored }) => stored)).toEqual([5, 0]);
  expect(storages.map(({ discharged }) => discharged)).toEqual([4, 0]);
});

test("the second battery takes what the first cannot", () => {
  place(building(100, 0));
  place(battery());
  place(battery());
  week();
  const { storages } = production.getEnergyStorage();
  expect(storages.map(({ stored }) => stored)).toEqual([36, 36]);
  expect(total().stored).toBe(72);
  expect(total().capacity).toBe(80);
});

test("stored energy survives weeks and is lost on demolition", () => {
  const producer = place(building(10, 0));
  const b = place(battery());
  week();
  remove(producer);
  week();
  week();
  expect(total().stored).toBe(9);
  remove(b);
  week();
  expect(production.getEnergyStorage().storages).toEqual([]);
  place(battery());
  week();
  expect(total().stored).toBe(0);
});
