import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// neutral weather: these tests check the energy rules, not the weather
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
  game.grantResources({ wood: 10, food: 10 });
});

const riverTile = () =>
  board.getRiverCourse(board.GRID_RADIUS).find(({ r }) => r === -10)!;

function placeHydro() {
  const tile = riverTile();
  board.placeBuilding(tile, definitions.BuildingDefinition.HydroPowerPlant);
  return tile;
}

// a plant next to the row of buildings that `place` fills, so that they share
// one power network
function placeHydroNear() {
  board.placeBuilding(
    { q: 0, r: 5 },
    definitions.BuildingDefinition.HydroPowerPlant,
  );
}

// a building that only consumes energy (and optionally produces food)
function consumer(
  energy: number,
  overrides: Partial<Building> = {},
  labor = 0,
): Building {
  const { Forest } = definitions.BuildingDefinition;
  return {
    ...Forest,
    // a forest tile conducts no power
    type: "Pylon",
    produces: { ...Forest.produces, wood: 0 },
    consumes: { ...Forest.consumes, labor, energy },
    recycling: undefined,
    ...overrides,
  };
}

function place(q: number, building: Building) {
  const center = { q, r: 5 };
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

test("a hydro power plant can only be placed on the river", () => {
  const tile = riverTile();
  expect(game.canPlace("HydroPowerPlant", tile)).toBe(true);
  // locked until planks and concrete have been produced
  expect(game.canBuild("HydroPowerPlant", tile)).toBe(false);
  game.unlockAll();
  expect(game.canBuild("HydroPowerPlant", tile)).toBe(true);
  expect(game.canBuild("HydroPowerPlant", { q: 1, r: 1 })).toBe(false);
  expect(game.canPlace("HydroPowerPlant", { q: 31, r: 0 })).toBe(false);
  board.setBuilding(
    { q: 2, r: 2 },
    definitions.BuildingDefinition.SettlersCamp,
  );
  expect(game.canPlace("HydroPowerPlant", { q: 2, r: 2 })).toBe(false);
  board.setBuilding({ q: 3, r: 3 }, definitions.BuildingDefinition.Sawmill);
  expect(game.canPlace("HydroPowerPlant", { q: 3, r: 3 })).toBe(false);
});

test("no other building can be placed on the river or over the plant", () => {
  const tile = riverTile();
  for (const type of Object.keys(definitions.BuildingDefinition)) {
    expect(
      game.canPlace(type as never, tile) &&
        type !== "HydroPowerPlant" &&
        type !== "Bridge" && // a bridge is built on the river
        type !== "RailBridge" &&
        type !== "Track", // a track on the river is a rail bridge
    ).toBe(false);
  }
  placeHydro();
  expect(game.canPlace("HydroPowerPlant", tile)).toBe(false);
  expect(game.canPlace("Sawmill", tile)).toBe(false);
});

test("the plant is built as a site for planks and concrete", () => {
  const tile = riverTile();
  game.unlockAll();
  game.build("HydroPowerPlant", tile);
  expect(game.getState().constructionSites).toBe(1);
  expect(board.getBuilding(tile)?.type).toBe("HydroPowerPlant");
  game.calculateWeek();
  expect(game.getState().energyProduced).toBe(0);
});

test("a finished plant yields energy without labor", () => {
  const tile = placeHydro();
  const state = game.calculateWeek();
  expect(state.energyProduced).toBe(10);
  expect(state.energyUsed).toBe(0);
  expect(state.buildingsWithoutEnergy).toBe(0);
  expect(state.resources.energy).toBe(10);
  expect(state.workforce).toMatchObject({ production: 0, forestry: 0 });
  expect(game.getBuildingReport(tile)).toEqual({
    workers: 0,
    produced: { ...definitions.BuildingDefinition.HydroPowerPlant.produces },
    consumed: { ...definitions.BuildingDefinition.HydroPowerPlant.consumes },
  });
});

test("a wind turbine can be placed on land but not on the river", () => {
  expect(game.canPlace("WindTurbine", { q: 1, r: 1 })).toBe(true);
  expect(game.canPlace("WindTurbine", riverTile())).toBe(false);
  expect(game.canPlace("WindTurbine", { q: 31, r: 0 })).toBe(false);
  const tile = placeHydro();
  expect(game.canPlace("WindTurbine", tile)).toBe(false);
});

test("a finished wind turbine yields 4 energy, a site nothing", () => {
  const tile = { q: 1, r: 1 };
  game.grantResources({ wood: 100, labor: 100 });
  game.build("WindTurbine", tile);
  expect(game.calculateWeek().energyProduced).toBe(0);
  board.placeBuilding(tile, definitions.BuildingDefinition.WindTurbine);
  expect(game.calculateWeek().energyProduced).toBe(4);
});

test("large wind turbines count as wind in the source split", () => {
  board.placeBuilding(
    { q: 1, r: 1 },
    definitions.BuildingDefinition.LargeWindTurbine,
  );
  const { sources } = game.distributeEnergy();
  expect(sources.wind).toBe(50);
  expect(sources.other).toBe(0);
});

test("a sawmill is powered by one finished wind turbine", () => {
  board.placeBuilding(
    { q: 1, r: 4 },
    definitions.BuildingDefinition.WindTurbine,
  );
  place(1, definitions.BuildingDefinition.Sawmill).sawmillWood = 4;
  const state = game.calculateWeek();
  expect(state.energyProduced).toBe(4);
  expect(state.buildingsWithoutEnergy).toBe(0);
  expect(state.resources.planks).toBe(2);
});

test("a sawmill two tiles away from the wind turbine gets no energy until pylons connect both", () => {
  const { WindTurbine, Pylon } = definitions.BuildingDefinition;
  board.placeBuilding({ q: 1, r: 3 }, WindTurbine);
  place(1, definitions.BuildingDefinition.Sawmill).sawmillWood = 4;
  const alone = game.distributeEnergy();
  expect(alone.produced).toBe(4);
  expect(alone.used).toBe(0);
  expect(alone.unpowered.size).toBe(1);
  board.placeBuilding({ q: 2, r: 3 }, Pylon);
  board.placeBuilding({ q: 2, r: 4 }, Pylon);
  expect(game.distributeEnergy().unpowered.size).toBe(0);
  const state = game.calculateWeek();
  expect(state.buildingsWithoutEnergy).toBe(0);
  expect(state.resources.planks).toBe(2);
});

test("the surplus of one network does not help the other, the sums add up", () => {
  const { WindTurbine } = definitions.BuildingDefinition;
  // network A (row 5): a turbine (4) and a consumer of 1; network B (row 0): a
  // consumer of 6 and a turbine (4)
  board.placeBuilding({ q: 1, r: 4 }, WindTurbine);
  const a = place(1, consumer(1));
  const farRow = { q: 10, r: -4 };
  board.placeBuilding(farRow, WindTurbine);
  board.placeBuilding({ q: 11, r: -4 }, consumer(6));
  const b = board.getPlacedBuilding({ q: 11, r: -4 })!;
  const result = game.distributeEnergy();
  expect(result).toMatchObject({
    produced: 8,
    used: 1,
    surplus: 7,
    deficit: 6,
  });
  expect([...result.unpowered]).toEqual([b]);
  expect(result.unpowered.has(a)).toBe(false);
});

test("a solar field can be placed on land but not on the river", () => {
  expect(game.canPlace("SolarField", { q: 1, r: 1 })).toBe(true);
  expect(game.canPlace("SolarField", riverTile())).toBe(false);
  expect(game.canPlace("SolarField", { q: 31, r: 0 })).toBe(false);
  const tile = placeHydro();
  expect(game.canPlace("SolarField", tile)).toBe(false);
});

test("a finished solar field yields 2 energy, a site nothing", () => {
  const tile = { q: 1, r: 1 };
  game.grantResources({ wood: 100, labor: 100 });
  game.build("SolarField", tile);
  expect(game.calculateWeek().energyProduced).toBe(0);
  board.placeBuilding(tile, definitions.BuildingDefinition.SolarField);
  expect(game.calculateWeek().energyProduced).toBe(2);
});

test("a sawmill is powered by one finished solar field", () => {
  board.placeBuilding(
    { q: 1, r: 4 },
    definitions.BuildingDefinition.SolarField,
  );
  place(1, definitions.BuildingDefinition.Sawmill).sawmillWood = 4;
  const state = game.calculateWeek();
  expect(state.energyProduced).toBe(2);
  expect(state.buildingsWithoutEnergy).toBe(0);
  expect(state.resources.planks).toBe(2);
});

test("building over a finished solar field gives back 2 wood", () => {
  const tile = { q: 1, r: 1 };
  board.placeBuilding(tile, definitions.BuildingDefinition.SolarField);
  const before = game.getState().resources.wood;
  // a wood storage is finished at once, so the recycled wood stays in stock
  game.build("WoodStorage", tile);
  expect(game.getState().resources.wood).toBe(before + 2);
});

test("a new settlement has no energy", () => {
  const state = game.getState();
  expect(state).toMatchObject({
    energyProduced: 0,
    energyUsed: 0,
    buildingsWithoutEnergy: 0,
  });
  expect(state.resources.energy).toBe(0);
});

test("energy goes to food producers first, then in placement order", () => {
  placeHydroNear();
  const s1 = place(1, consumer(6));
  const s2 = place(2, consumer(6));
  const food = place(
    3,
    consumer(3, { produces: { ...consumer(0).produces, food: 1 } }),
  );
  const small = place(4, consumer(1));
  const result = game.distributeEnergy();
  expect(result).toMatchObject({
    produced: 10,
    used: 10,
    surplus: 0,
    deficit: 6,
  });
  expect([...result.unpowered]).toEqual([s2]);
  expect(result.unpowered.has(s1)).toBe(false);
  expect(result.unpowered.has(food)).toBe(false);
  expect(result.unpowered.has(small)).toBe(false);
  const state = game.calculateWeek();
  expect(state).toMatchObject({
    energyProduced: 10,
    energyUsed: 10,
    buildingsWithoutEnergy: 1,
  });
  expect(state.resources.energy).toBe(0);
});

test("a food producer is supplied before an earlier sawmill", () => {
  const { Sawmill } = definitions.BuildingDefinition;
  placeHydroNear();
  const sawmill = place(1, {
    ...Sawmill,
    consumes: { ...Sawmill.consumes, energy: 8 },
  });
  const food = place(
    2,
    consumer(5, { produces: { ...consumer(0).produces, food: 1 } }),
  );
  const result = game.distributeEnergy();
  expect(result).toMatchObject({
    produced: 10,
    used: 5,
    surplus: 5,
    deficit: 8,
  });
  expect([...result.unpowered]).toEqual([sawmill]);
  expect(result.unpowered.has(food)).toBe(false);
});

test("energy does not carry over", () => {
  placeHydroNear();
  place(1, consumer(4));
  game.calculateWeek();
  const state = game.calculateWeek();
  expect(state.resources.energy).toBe(6);
  expect(state.energyUsed).toBe(4);
});

test("a food producer without energy produces no food", () => {
  placeHydroNear();
  const { Forest } = definitions.BuildingDefinition;
  const food = (amount: number, energy: number) =>
    consumer(energy, {
      produces: { ...Forest.produces, wood: 0, food: amount },
      consumes: { ...Forest.consumes, labor: 2, energy },
    });
  const unpowered = place(1, food(6, 20));
  const other = place(2, food(4, 0));
  const state = game.calculateWeek();
  expect(state.buildingsWithoutEnergy).toBe(1);
  expect(game.getBuildingReport(unpowered.center)).toEqual({
    workers: 0,
    produced: { ...Forest.produces, wood: 0 },
    consumed: { ...Forest.produces, wood: 0 },
    status: "missing-resources",
    missing: [{ resource: "energy", amount: 20 }],
  });
  expect(game.getBuildingReport(other.center)?.workers).toBe(1);
});

test("a sawmill without energy does not work and keeps its workers free", () => {
  const { Sawmill } = definitions.BuildingDefinition;
  const sawmill = place(1, {
    ...Sawmill,
    consumes: { ...Sawmill.consumes, energy: 5 },
  });
  const state = game.calculateWeek();
  expect(state.buildingsWithoutEnergy).toBe(1);
  expect(state.resources.planks).toBe(0);
  expect(state.workforce?.production).toBe(0);
  expect(game.getBuildingReport(sawmill.center)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
});

test("a sawmill with energy works", () => {
  placeHydroNear();
  const { Sawmill } = definitions.BuildingDefinition;
  place(1, {
    ...Sawmill,
    consumes: { ...Sawmill.consumes, energy: 5 },
  }).sawmillWood = 4;
  const state = game.calculateWeek();
  expect(state.resources.planks).toBe(2);
  expect(state.resources.energy).toBe(5);
  expect(state.workforce?.production).toBe(2);
});
