import { beforeEach, expect, test, vi } from "vitest";
import type { ExtensionType } from "../../src/engine/extensions";
import { hexDistance } from "../../src/engine/hexGeometry";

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
    const facility = host.facilities![0];
    // the rules measure to the bare center tile, as before
    expect(mobility.getFacilityShape(facility)).toEqual({
      size: 1,
      orientation: facility.orientation,
    });
    const footprint = board.getPlacedFootprint(host);
    const keys = new Set(footprint.map(({ q, r }) => `${q},${r}`));
    const around = footprint
      .flatMap(({ q, r }) =>
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, -1],
          [-1, 1],
        ].flatMap(([dq, dr]) =>
          keys.has(`${q + dq},${r + dr}`) ? [] : [{ q: q + dq, r: r + dr }],
        ),
      )
      .concat(footprint);
    expect(around.length).toBeGreaterThan(footprint.length);
    for (const home of around) {
      const old = reach.getReachDistance(home, host.center);
      expect(
        reach.getReachDistance(
          home,
          host.center,
          mobility.getFacilityShape(facility),
        ),
      ).toBe(old);
      expect(mobility.isNearWorkshop(home, [host.center])).toBe(
        old <= reach.WALK_REACH,
      );
    }
  }
});

test("the workshop check of a residential tower measures to its center tile only", () => {
  const host = place("ResidentialTower");
  extend(host, "BikeWorkshop");
  const shape = { size: 3, orientation: host.orientation };
  let differs = 0;
  for (let q = -10; q <= 10; q++) {
    for (let r = -10; r <= 10; r++) {
      const home = { q, r };
      if (hexDistance(home, host.center) > 10) {
        continue;
      }
      const old = reach.getReachDistance(home, host.center);
      expect(mobility.isNearWorkshop(home, [host.center])).toBe(
        old <= reach.WALK_REACH,
      );
      if (
        old > reach.WALK_REACH &&
        reach.getReachDistance(home, host.center, shape) <= reach.WALK_REACH
      ) {
        differs++;
      }
    }
  }
  expect(differs).toBeGreaterThan(0);
});

test("a workshop center without a building is measured as a single tile", () => {
  expect(mobility.isNearWorkshop({ q: 0, r: 0 }, [{ q: 999, r: 999 }])).toBe(
    false,
  );
});

test("the ground-floor facility of a high-rise has the shape of its house", () => {
  const host = place("HighRise");
  extend(host, "Supermarket");
  expect(mobility.getFacilityShape(host.facilities![0])).toEqual({
    size: 7,
    orientation: host.orientation,
  });
});
