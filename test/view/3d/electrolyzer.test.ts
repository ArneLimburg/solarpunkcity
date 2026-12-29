import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../../src/engine/gameDefinitions";

// neutral weather: these tests check the electrolyzer rules, not the weather
vi.mock("../../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../../src/engine/board");
let game: typeof import("../../../src/game/game");
let definitions: typeof import("../../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  game = await import("../../../src/game/game");
  definitions = await import("../../../src/engine/gameDefinitions");
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
  game.grantResources({ wood: 100, planks: 100, labor: 100 });
});

function place(q: number, building: Building) {
  const center = { q, r: 5 };
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

// a building that only produces energy
function source(energy: number): Building {
  const { Forest } = definitions.BuildingDefinition;
  return {
    ...Forest,
    type: "Pylon", // a forest tile conducts no power
    produces: { ...Forest.produces, wood: 0, energy },
    consumes: { ...Forest.consumes, wood: 0 },
    recycling: undefined,
  };
}

// a well that needs no labor: the settlers' camp has only two adults, which
// the electrolyzer needs
function well(): Building {
  const { Well } = definitions.BuildingDefinition;
  return { ...Well, consumes: { ...Well.consumes, labor: 0 } };
}

// an electrolyzer with the given labor (the start has a single adult)
function electrolyzer(labor = 0): Building {
  const { Electrolyzer } = definitions.BuildingDefinition;
  return { ...Electrolyzer, consumes: { ...Electrolyzer.consumes, labor } };
}

// a building that only consumes energy and water and produces ore
function consumer(energy: number, water: number): Building {
  const { Forest } = definitions.BuildingDefinition;
  return {
    ...Forest,
    type: "Pylon", // a forest tile conducts no power
    produces: { ...Forest.produces, wood: 0, ore: 1 },
    consumes: { ...Forest.consumes, energy, water },
    storage: { ...Forest.produces, ore: 100 },
    recycling: undefined,
  };
}

const hydrogen = () => game.getState().resources.hydrogen;
const energyFigures = () => {
  const { energyProduced, energyUsed } = game.getState();
  return { produced: energyProduced, used: energyUsed };
};

test("the electrolyzer has the specified figures and is in the menu", () => {
  expect(definitions.BuildingDefinition.Electrolyzer).toMatchObject({
    size: 1,
    ecology: 0,
    cost: { planks: 40, labor: 300 },
    produces: { hydrogen: 12 },
    consumes: { labor: 2, energy: 66, water: 10.8 },
    storage: { hydrogen: 50 },
  });
  expect(definitions.BuildingTypes.Electrolyzer.category).toBe("ENERGY");
  expect(definitions.isInBuildMenu("Electrolyzer")).toBe(true);
  expect(game.canPlace("Electrolyzer", { q: 1, r: 1 })).toBe(true);
});

test("a surplus of 33 energy makes 6 hydrogen", () => {
  place(1, source(33));
  place(2, well());
  const placed = place(3, electrolyzer(1));
  game.calculateWeek();
  expect(hydrogen()).toBeCloseTo(6);
  expect(energyFigures()).toMatchObject({ produced: 33, used: 33 });
  expect(game.getState().resources.energy).toBeCloseTo(0);
  expect(game.getWaterFigures().used).toBeCloseTo(5.4);
  expect(game.getBuildingReport(placed.center)?.workers).toBe(1);
  expect(game.getBuildingReport(placed.center)?.status).toBeUndefined();
  expect(game.getState().workforce?.forestry).toBe(1);
});

test("with more than 66 energy it makes 12 hydrogen", () => {
  place(1, source(100));
  place(2, well());
  place(3, electrolyzer());
  game.calculateWeek();
  expect(hydrogen()).toBeCloseTo(12);
  expect(energyFigures().used).toBeCloseTo(66);
  expect(game.getState().resources.energy).toBeCloseTo(34);
  expect(game.getWaterFigures().used).toBeCloseTo(10.8);
});

test("without a surplus it makes nothing", () => {
  place(1, well());
  const placed = place(2, electrolyzer());
  game.calculateWeek();
  expect(hydrogen()).toBe(0);
  expect(game.getBuildingReport(placed.center)?.status).toBe(
    "missing-resources",
  );
  // the water is there, the energy is not: the full weekly demand of energy
  expect(game.getBuildingReport(placed.center)?.missing).toEqual([
    { resource: "energy", amount: 66 },
  ]);
});

test("other consumers never lose energy because of it", () => {
  // the electrolyzer is the oldest building
  const placed = place(1, electrolyzer());
  place(2, source(40));
  place(3, well());
  const other = place(4, consumer(30, 0));
  game.calculateWeek();
  expect(game.getBuildingReport(other.center)?.status).toBeUndefined();
  expect(game.getBuildingReport(other.center)?.produced.ore).toBe(1);
  expect(game.getBuildingReport(placed.center)?.produced.hydrogen).toBe(
    hydrogen(),
  );
  expect(hydrogen()).toBeCloseTo(10 / 5.5);
  expect(energyFigures()).toMatchObject({ produced: 40, used: 40 });
});

test("the water that other consumers leave limits the output", () => {
  place(1, source(100));
  place(2, well());
  place(3, consumer(0, 15));
  place(4, electrolyzer());
  game.calculateWeek();
  // 20 - 15 = 5 water
  expect(hydrogen()).toBeCloseTo(5 / 0.9);
  expect(game.getWaterFigures()).toEqual({ produced: 20, used: 20 });
});

test("an electrolyzer uses only the surplus of its own network", () => {
  // the source and the well are a network, the electrolyzer is another one
  place(1, source(100));
  place(2, well());
  const apart = place(5, electrolyzer());
  game.calculateWeek();
  expect(hydrogen()).toBe(0);
  expect(game.getBuildingReport(apart.center)?.status).toBe(
    "missing-resources",
  );
  // a pylon between them joins the networks
  board.placeBuilding({ q: 4, r: 5 }, definitions.BuildingDefinition.Pylon);
  place(3, definitions.BuildingDefinition.Pylon);
  game.calculateWeek();
  expect(hydrogen()).toBeCloseTo(12);
});

test("without water it makes nothing", () => {
  place(1, source(100));
  const placed = place(2, electrolyzer());
  game.calculateWeek();
  expect(hydrogen()).toBe(0);
  expect(game.getBuildingReport(placed.center)?.status).toBe(
    "missing-resources",
  );
  // the energy is there, the water is not: the full weekly demand of water
  expect(game.getBuildingReport(placed.center)?.missing).toEqual([
    { resource: "water", amount: 10.8 },
  ]);
});

test("it stops at its storage cap", () => {
  place(1, source(100));
  place(2, well());
  const placed = place(3, electrolyzer());
  game.grantResources({ hydrogen: 45 });
  game.calculateWeek();
  expect(hydrogen()).toBeCloseTo(50);
  expect(energyFigures().used).toBeCloseTo(5 * 5.5);
  game.calculateWeek();
  expect(hydrogen()).toBeCloseTo(50);
  expect(game.getBuildingReport(placed.center)?.status).toBe("not-needed");
  expect(energyFigures().used).toBe(0);
});

test("without labor it makes nothing", () => {
  place(1, source(100));
  place(2, well());
  const placed = place(3, electrolyzer(1000));
  game.calculateWeek();
  expect(hydrogen()).toBe(0);
  expect(game.getBuildingReport(placed.center)?.status).toBe("no-workers");
});

test("two electrolyzers share the surplus, oldest first", () => {
  place(1, source(80));
  place(2, well());
  const first = place(3, electrolyzer());
  const second = place(4, electrolyzer());
  game.calculateWeek();
  expect(game.getBuildingReport(first.center)?.produced.hydrogen).toBeCloseTo(
    12,
  );
  expect(game.getBuildingReport(second.center)?.produced.hydrogen).toBeCloseTo(
    14 / 5.5,
  );
  expect(hydrogen()).toBeCloseTo(12 + 14 / 5.5);
});
