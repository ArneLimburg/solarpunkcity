import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../../src/engine/gameDefinitions";

// neutral weather: these tests check the steelworks rules, not the weather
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

// a well that needs no labor
function well(): Building {
  const { Well } = definitions.BuildingDefinition;
  return { ...Well, consumes: { ...Well.consumes, labor: 0 } };
}

// a steelworks with the given labor (the start has a single adult)
function steelworks(labor = 1): Building {
  const { Steelworks } = definitions.BuildingDefinition;
  return { ...Steelworks, consumes: { ...Steelworks.consumes, labor } };
}

const stock = () => game.getState().resources;

test("the steelworks has the specified figures and is in the menu", () => {
  expect(definitions.BuildingDefinition.Steelworks).toMatchObject({
    size: 1,
    ecology: -3,
    cost: { planks: 60, labor: 600 },
    produces: { steel: 20 },
    consumes: { ore: 30, hydrogen: 11, energy: 14, labor: 8, water: 0 },
    storage: { steel: 100 },
  });
  expect(definitions.BuildingTypes.Steelworks.category).toBe("MATERIALS");
  expect(definitions.isInBuildMenu("Steelworks")).toBe(true);
  expect(game.canPlace("Steelworks", { q: 1, r: 1 })).toBe(true);
});

test("with all inputs it turns 30 ore and 11 hydrogen into 20 steel", () => {
  place(1, source(14));
  const placed = place(2, steelworks());
  game.grantResources({ ore: 40, hydrogen: 15 });
  game.calculateWeek();
  expect(stock().steel).toBeCloseTo(20);
  expect(stock().ore).toBeCloseTo(10);
  expect(stock().hydrogen).toBeCloseTo(4);
  expect(game.getBuildingReport(placed.center)?.status).toBeUndefined();
});

test.each([
  ["ore", { hydrogen: 15 }, 14],
  ["hydrogen", { ore: 40 }, 14],
  ["energy", { ore: 40, hydrogen: 15 }, 0],
])("without %s it produces and consumes nothing", (_name, grant, energy) => {
  place(1, source(energy));
  const placed = place(2, steelworks());
  game.grantResources(grant);
  const before = { ...stock() };
  game.calculateWeek();
  expect(stock().steel).toBe(0);
  // the ore moves into the supply of the steelworks but is not used
  expect(stock().ore + (placed.plantOre ?? 0)).toBe(before.ore);
  expect(stock().hydrogen).toBe(before.hydrogen);
  expect(game.getBuildingReport(placed.center)?.status).toBe(
    "missing-resources",
  );
});

test("without labor it produces and consumes nothing", () => {
  place(1, source(14));
  const placed = place(2, steelworks(100));
  game.grantResources({ ore: 40, hydrogen: 15 });
  game.calculateWeek();
  expect(stock().steel).toBe(0);
  expect(stock().ore + (placed.plantOre ?? 0)).toBe(40);
  expect(game.getBuildingReport(placed.center)?.workers).toBe(0);
});

test("it stops at its storage cap", () => {
  place(1, source(14));
  const placed = place(2, steelworks());
  game.grantResources({ ore: 40, hydrogen: 15, steel: 100 });
  game.calculateWeek();
  expect(stock().steel).toBe(100);
  expect(stock().ore + (placed.plantOre ?? 0)).toBe(40);
  expect(game.getBuildingReport(placed.center)?.status).toBe("not-needed");
});

test("with 10 free steel storage it adds only that and still consumes the inputs", () => {
  place(1, source(14));
  place(2, steelworks());
  game.grantResources({ ore: 40, hydrogen: 15, steel: 90 });
  game.calculateWeek();
  expect(stock().steel).toBeCloseTo(100);
});

test("it gets its energy before the electrolyzers", () => {
  place(1, source(14));
  place(2, well());
  place(3, steelworks());
  place(4, definitions.BuildingDefinition.Electrolyzer);
  game.grantResources({ ore: 40, hydrogen: 15 });
  game.calculateWeek();
  expect(stock().steel).toBeCloseTo(20);
  // the electrolyzer finds no surplus
  expect(stock().hydrogen).toBeCloseTo(4);
});

test("hydrogen made in a week is used from the next week on", () => {
  place(1, source(100));
  place(2, well());
  place(3, steelworks(0));
  place(4, {
    ...definitions.BuildingDefinition.Electrolyzer,
    consumes: {
      ...definitions.BuildingDefinition.Electrolyzer.consumes,
      labor: 0,
    },
  });
  game.grantResources({ ore: 40 });
  game.calculateWeek();
  expect(stock().steel).toBe(0);
  expect(stock().hydrogen).toBeGreaterThan(11);
  game.calculateWeek();
  expect(stock().steel).toBeCloseTo(20);
});
