import { beforeEach, expect, test, vi } from "vitest";
import type { ExtensionType } from "../../src/engine/extensions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let population: typeof import("../../src/population/populationTick");
let reach: typeof import("../../src/population/reach");
let mobility: typeof import("../../src/population/mobility");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  population = await import("../../src/population/populationTick");
  reach = await import("../../src/population/reach");
  mobility = await import("../../src/population/mobility");
});

const CENTER = { q: 0, r: 0 };
const NEIGHBOR = { q: 3, r: 0 }; // next to the boundary of the house

type House = "HighRise" | "Skyscraper" | "ResidentialTower";

function place(type: House | "AppartmentBuilding", center = CENTER) {
  board.placeBuilding(center, definitions.BuildingDefinition[type]);
  game.unlockAll();
  return board.getPlacedBuilding(center)!;
}

function addPower() {
  game.setWeatherOverride({ sun: 1, wind: 0 });
  for (let i = 0; i < 8; i++) {
    board.setBuilding(
      { q: 0, r: 2 + i },
      definitions.BuildingDefinition.SolarField,
    );
  }
}

function extend(host: ReturnType<typeof place>, facility: ExtensionType) {
  expect(game.startExtension(host, facility)).toBe(true);
  game.finishConstruction();
}

function settle(count: number, hobby?: string) {
  game.setPopulation(count);
  for (const resident of [...game.getResidents()]) {
    game.setResidentAge(resident.id, 30);
    if (hobby) {
      game.setHobby(resident.id, hobby as never);
    }
  }
}

function tick() {
  game.grantResources({ food: 100 });
  return game.calculateWeek();
}

test.each(["HighRise", "Skyscraper"] as const)(
  "the residents of a %s reach its ground-floor supermarket at distance 2",
  (type) => {
    addPower();
    const host = place(type);
    extend(host, "Supermarket");
    settle(60);
    const state = tick();
    expect(state.groceryGaps.noSource).toBe(0);
    const report = population.getNeighborhoodReport(host);
    expect(report.food).toMatchObject({ type: "Supermarket", distance: 2 });
    expect(report.groceries.supplied).toBe(report.groceries.total);
    expect(report.groceries.total).toBeGreaterThanOrEqual(60);
  },
);

test("the residents of an apartment building next to a high-rise are supplied by its supermarket", () => {
  addPower();
  const apartment = place("AppartmentBuilding", NEIGHBOR);
  const host = place("HighRise");
  extend(host, "Supermarket");
  settle(12);
  expect(game.getOccupants(apartment)).toHaveLength(12);
  const state = tick();
  expect(state.groceryGaps.noSource).toBe(0);
  const report = population.getNeighborhoodReport(apartment);
  expect(report.food).toMatchObject({ type: "Supermarket" });
  expect(report.groceries.supplied).toBe(report.groceries.total);
  expect(report.groceries.total).toBeGreaterThanOrEqual(12);
});

test("the residents of a high-rise get access to its arcade, cinema, club and music school", () => {
  addPower();
  const host = place("HighRise");
  for (const facility of [
    "RetroArcade",
    "Cinema",
    "Club",
    "MusicSchool",
  ] as const) {
    extend(host, facility);
  }
  const hobbies = ["Arcade gaming", "Cinema", "Dancing", "Making music"];
  game.setPopulation(150);
  [...game.getResidents()].forEach((resident, index) => {
    game.setResidentAge(resident.id, 30);
    game.setHobby(resident.id, hobbies[index % 4] as never);
  });
  const state = tick();
  const types = new Set(state.leisure.sites.map(({ type }) => type));
  expect(types).toEqual(
    new Set(["RetroArcade", "Cinema", "Club", "MusicSchool"]),
  );
  const report = population.getNeighborhoodReport(host);
  // (the places of the offers are limited)
  expect(report.leisure.access).toBeGreaterThan(50);
});

test("a staffed bike workshop in a high-rise gives its residents bike reach, also after a restore", async () => {
  addPower();
  const host = place("HighRise");
  extend(host, "BikeWorkshop");
  settle(20);
  const ids = [...game.getResidents()].map(({ id }) => id);
  tick();
  expect(ids).toHaveLength(20);
  const bikers = () =>
    ids.filter((id) => population.getBikeResidents().has(id));
  expect(bikers()).toHaveLength(20);
  expect(mobility.getReach({ age: 30, home: host.center }, [host.center])).toBe(
    reach.BIKE_REACH,
  );
  expect(population.getBikeResidents(ids).size).toBe(20);
  const bikeRoutes = population.getBikeResidents().size;

  // the workshops are saved as plain centers: the shape comes from the board
  const { createSave, restoreSave } = await import("../../src/stats/savedGame");
  const text = createSave();
  expect(restoreSave(text).status).toBe("restored");
  expect(
    mobility.getReach({ age: 30, home: host.center }, [{ ...host.center }]),
  ).toBe(reach.BIKE_REACH);
  expect(population.getBikeResidents().size).toBe(bikeRoutes);
  expect(bikers()).toHaveLength(20);
});

test("the distance to a ground-floor facility in smaller houses is unchanged", () => {
  for (const type of ["AppartmentBuilding", "ResidentialTower"] as const) {
    board.setBuilding(CENTER, definitions.BuildingDefinition.ClearedLand);
    const host = place(type);
    extend(host, "Supermarket");
    const shape = { size: host.building.size, orientation: host.orientation };
    // the house itself and a neighbor at the boundary
    expect(reach.getReachDistance(host.center, host.center, shape)).toBe(2);
    expect(
      reach.getReachDistance(NEIGHBOR, host.center, shape),
    ).toBeGreaterThanOrEqual(2);
    expect(mobility.isNearWorkshop(host.center, [host.center])).toBe(true);
  }
});
