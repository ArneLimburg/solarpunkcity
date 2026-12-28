import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// the weather is set by each test
const weather = vi.hoisted(() => ({ sun: 1, wind: 1 }));
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", ...weather }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let homeEnergy: typeof import("../../src/engine/homeEnergy");

beforeEach(async () => {
  vi.resetModules();
  weather.sun = 1;
  weather.wind = 1;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  homeEnergy = await import("../../src/engine/homeEnergy");
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
  game.grantResources({ wood: 10, food: 10 });
});

// an apartment building with a different number of places
function apartment(resident: number): Building {
  return { ...definitions.BuildingDefinition.AppartmentBuilding, resident };
}

// a building that only consumes energy (and optionally produces food)
function consumer(energy: number, food = 0): Building {
  const { Forest } = definitions.BuildingDefinition;
  return {
    ...Forest,
    type: "Pylon", // a forest tile conducts no power
    produces: { ...Forest.produces, wood: 0, food },
    consumes: { ...Forest.consumes, labor: 0, energy },
    recycling: undefined,
  };
}

function place(q: number, building: Building) {
  const center = { q, r: 5 };
  board.placeBuilding(center, building);
  game.finishConstruction(); // assigns the residents to their homes
  return board.getPlacedBuilding(center)!;
}

// next to the row that `place` fills, so that all share one power network
function placeHydro() {
  board.placeBuilding(
    { q: 0, r: 5 },
    definitions.BuildingDefinition.HydroPowerPlant,
  );
}

test("the energy of a home depends on its occupants and the weather", () => {
  const { WoodenHouse } = definitions.BuildingDefinition;
  const apartmentBuilding = apartment(15);
  expect(homeEnergy.getHomeEnergy(apartmentBuilding, 15, weather)).toEqual({
    gross: 385,
    rooftop: 50,
    exported: 0,
    request: 335,
  });
  expect(homeEnergy.getHomeEnergy(apartmentBuilding, 0, weather)).toEqual({
    gross: 40,
    rooftop: 40,
    exported: 10,
    request: 0,
  });
  expect(homeEnergy.isApartment(WoodenHouse)).toBe(false);
  expect(homeEnergy.isHome(WoodenHouse)).toBe(true);
  expect(homeEnergy.isHome(definitions.BuildingDefinition.Forest)).toBe(false);
  expect(homeEnergy.milli(0.013)).toBe(13);
});

test("a full wooden house exports in a sunny week and requests in a storm", () => {
  const { WoodenHouse } = definitions.BuildingDefinition;
  // Sunny June week
  expect(
    homeEnergy.getHomeEnergy(WoodenHouse, 5, { sun: 2.08, wind: 0.7 }),
  ).toEqual({
    gross: 135,
    rooftop: 135,
    // 0.150 × 2.08 + 0.020 × 0.7 − 0.135
    exported: 191,
    request: 0,
  });
  // Storm December week
  expect(
    homeEnergy.getHomeEnergy(WoodenHouse, 5, { sun: 0.1, wind: 0 }),
  ).toEqual({ gross: 135, rooftop: 15, exported: 0, request: 120 });
});

test("an empty apartment exports in a windy and requests in a storm week", () => {
  const empty = apartment(0);
  expect(
    homeEnergy.getHomeEnergy(empty, 0, { sun: 1, wind: 1.6 }),
  ).toMatchObject({ exported: 40, request: 0 }); // 0.050 × 1.6 − 0.040
  expect(homeEnergy.getHomeEnergy(empty, 0, { sun: 1, wind: 0 })).toMatchObject(
    { rooftop: 0, exported: 0, request: 40 },
  );
});

test("an empty apartment building exports its surplus rooftop power", () => {
  const home = place(1, apartment(0));
  const result = game.distributeEnergy();
  expect(result.produced).toBe(0.01);
  expect(result.used).toBe(0);
  expect(result.surplus).toBe(0.01);
  expect(result.deficit).toBe(0);
  expect(result.unpowered.has(home)).toBe(false);
  game.calculateWeek();
  expect(game.getHomeEnergyReport(home.center)).toEqual({
    demand: 0.04,
    rooftop: 0.04,
    exported: 0.01,
    grid: 0,
    unmet: 0,
  });
});

test("exported rooftop power supplies another consumer in the same tick", () => {
  place(1, apartment(0)); // exports 0.010
  const other = place(2, consumer(0.01));
  const second = place(3, consumer(0.001));
  const result = game.distributeEnergy();
  expect(result).toMatchObject({
    produced: 0.01,
    used: 0.01,
    surplus: 0,
    deficit: 0.001,
  });
  expect(result.unpowered.has(other)).toBe(false);
  expect(result.unpowered).toEqual(new Set([second]));
});

test("a wooden house with residents uses its rooftop first", () => {
  weather.sun = 0.5; // 0.075 + 0.020 = 0.095
  const house = place(1, definitions.BuildingDefinition.WoodenHouse);
  const occupants = game.getOccupants(house).length;
  const demand = 0.02 + occupants * 0.023;
  const result = game.distributeEnergy();
  expect(result.homes.get(house)).toEqual({
    demand,
    rooftop: Math.min(demand, 0.095),
    exported: Math.max(0, Math.round((0.095 - demand) * 1000) / 1000),
    grid: 0,
    unmet: Math.max(0, Math.round((demand - 0.095) * 1000) / 1000),
  });
});

test("an apartment building with one resident requests 0.013", () => {
  placeHydro();
  const home = place(1, apartment(1));
  const state = game.calculateWeek();
  expect(game.getHomeEnergyReport(home.center)).toEqual({
    demand: 0.063,
    rooftop: 0.05,
    exported: 0,
    grid: 0.013,
    unmet: 0,
  });
  expect(state.energyUsed).toBe(0.013);
  expect(state.resources.energy).toBe(9.987);
  expect(state.buildingsWithoutEnergy).toBe(0);
});

test("an unfinished apartment building adds no demand", () => {
  placeHydro();
  const site = { q: 2, r: 5 };
  board.placeBuilding(site, apartment(15), 240, 0);
  const result = game.distributeEnergy();
  expect(result.used).toBe(0);
  expect(result.homes.size).toBe(0);
  expect(game.getHomeEnergyReport(site)).toBeUndefined();
  expect(game.calculateWeek().energyUsed).toBe(0);
});

test("food producers, apartments, then others get energy, oldest first", () => {
  placeHydro();
  const other = place(1, consumer(0.5));
  const first = place(2, apartment(1));
  const second = place(3, apartment(1));
  const food = place(4, consumer(9.98, 1));
  const result = game.distributeEnergy();
  expect(result).toMatchObject({
    produced: 10,
    used: 9.993,
    surplus: 0.007,
    deficit: 0.513,
  });
  expect(result.unpowered).toEqual(new Set([second, other]));
  expect(result.unpowered.has(first)).toBe(false);
  expect(result.unpowered.has(food)).toBe(false);
});

test("an unpowered apartment building keeps its residents", () => {
  const home = place(1, apartment(1));
  const state = game.calculateWeek();
  expect(state.buildingsWithoutEnergy).toBe(1);
  expect(state.population).toBe(2);
  expect(game.getOccupants(home)).toHaveLength(1);
  expect(game.getHomeEnergyReport(home.center)).toEqual({
    demand: 0.063,
    rooftop: 0.05,
    exported: 0,
    grid: 0,
    unmet: 0.013,
  });
});

test("moving residents changes the demand of the next weekly report", () => {
  const a = place(1, apartment(2));
  const b = place(2, apartment(2));
  game.calculateWeek();
  // both residents live in the older building
  expect(game.getHomeEnergyReport(a.center)?.demand).toBe(0.086);
  expect(game.getHomeEnergyReport(b.center)?.demand).toBe(0.04);
  // a smaller building replaces the first one: its residents move out
  const smaller = place(1, apartment(1));
  game.calculateWeek();
  const demands = [smaller, b].map(
    ({ center }) => game.getHomeEnergyReport(center)?.demand,
  );
  expect(demands[0]).not.toBe(0.086);
  expect(demands[1]).not.toBe(0.04);
});
