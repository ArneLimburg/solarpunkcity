import { beforeEach, expect, test, vi } from "vitest";

// full work efficiency: the way to work does not change the output here
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  // the real forest is harvested by woodcutters only (woodcutter.test.ts);
  // these tests are about other rules and use one that produces passively
  definitions.BuildingDefinition.Forest.produces.wood = 0.5;
  definitions.BuildingDefinition.Forest.consumes.labor = 1;
  // a food source near the camp, so that the groceries factor does not lower
  // the satisfaction and with it the output; the worker of the supermarket is
  // made up by a third adult in a house, fed from the start
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  board.setBuilding({ q: 3, r: 1 }, definitions.BuildingDefinition.WoodenHouse);
  game.setPopulation(3);
  for (const { id } of game.getResidents()) {
    game.setResidentAge(id, 30);
  }
  game.grantResources({ food: 100 });
});

const SAWMILL = { q: -5, r: 3 };
const SECOND_SAWMILL = { q: -6, r: 3 };
// within 4 steps of the wood storage, so that its wood arrives at once
const SITE = { q: -6, r: 7 };

function addSawmill(coords = SAWMILL) {
  // one power plant next to the sawmills powers all of these tests
  const river = { q: -4, r: 3 };
  if (board.getBuilding(river)?.type !== "HydroPowerPlant") {
    board.placeBuilding(river, definitions.BuildingDefinition.HydroPowerPlant);
  }
  board.setBuilding(coords, definitions.BuildingDefinition.Sawmill);
  return board.getPlacedBuilding(coords)!;
}

function addWoodStorage() {
  board.setBuilding(
    { q: -6, r: 5 },
    definitions.BuildingDefinition.WoodStorage,
  );
}

test("a sawmill is supplied by a woodcutter yard, then it saws", () => {
  const sawmill = addSawmill();
  // a woodcutter with wood in its yard next to the sawmill
  board.setBuilding({ q: -5, r: 2 }, definitions.BuildingDefinition.Woodcutter);
  const yard = board.getPlacedBuilding({ q: -5, r: 2 })!;
  yard.yard = 4;
  game.calculateWeek();
  // the order after the work of the week fills the supply
  expect(sawmill.sawmillWood).toBe(4);
  expect(game.getState().resources.wood).toBe(0);
  const state = game.calculateWeek();
  // 2 planks at efficiency 1
  expect(state.resources.planks).toBeCloseTo(2);
  expect(game.getBuildingReport(SAWMILL)).toMatchObject({
    workers: 2,
    consumed: { wood: 4, labor: 2 },
  });
  // the yard of the woodcutter refilled the supply after the work
  expect(sawmill.sawmillWood).toBe(4);
});

test("a sawmill does not use the wood stock of the city", () => {
  const sawmill = addSawmill();
  game.grantResources({ wood: 8 });
  game.calculateWeek();
  expect(sawmill.sawmillWood).toBeCloseTo(4); // granted wood has no building
  // the wood of the camp's yard would take a carrier away from the sawmill
  board.getPlacedBuilding({ q: 0, r: 0 })!.yard = 0;
  const state = game.calculateWeek();
  expect(state.resources.planks).toBeGreaterThan(0);
});

test("a sawmill with a full plank storage does not work and keeps its supply", () => {
  const sawmill = addSawmill();
  sawmill.sawmillWood = 4;
  game.grantResources({ planks: 20 });
  const { workforce } = game.calculateWeek();
  // only the worker of the supermarket
  expect(workforce!.production).toBe(1);
  expect(sawmill.sawmillWood).toBe(4);
  expect(game.getState().resources.wood).toBe(0);
});

test("the supply never exceeds the consumption of a week", () => {
  const sawmill = addSawmill();
  sawmill.sawmillWood = 3.5;
  game.grantResources({ planks: 20, wood: 5 });
  game.calculateWeek();
  expect(sawmill.sawmillWood).toBe(4);
  expect(game.getState().resources.wood).toBeCloseTo(4.5);
});

test("construction sites are supplied before sawmills, sawmills before the stock", () => {
  const first = addSawmill(SAWMILL);
  const second = addSawmill(SECOND_SAWMILL);
  addWoodStorage();
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  board.placeBuilding(SITE, { ...homestead, maxBuilders: 0 }, 4, 3.5);
  // plank storage is full: sawmills do not work
  game.grantResources({ planks: 40, wood: 1 });
  first.sawmillWood = 3.75;
  second.sawmillWood = 0;
  game.calculateWeek(); // 1 wood to order: site 0.5, first 0.25, second 0.25
  const [site] = board.getConstructionSites();
  expect(site.siteWood).toBeCloseTo(4);
  expect(first.sawmillWood).toBeCloseTo(4);
  expect(second.sawmillWood).toBeCloseTo(0.25);
});

test("a sawmill below its consumption consumes nothing and keeps its supply", () => {
  const sawmill = addSawmill();
  addWoodStorage();
  sawmill.sawmillWood = 1;
  game.grantResources({ wood: 2 });
  game.calculateWeek();
  expect(game.getBuildingReport(SAWMILL)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
  // the stock is not used for the work; the order only fills the supply
  expect(sawmill.sawmillWood).toBe(3);
});

test("a sawmill works with its supply only and orders the stock afterwards", () => {
  const sawmill = addSawmill();
  addWoodStorage();
  sawmill.sawmillWood = 4;
  game.grantResources({ wood: 5 });
  const { resources } = game.calculateWeek();
  expect(resources.planks).toBe(2);
  // 4 wood consumed, the supply is refilled from the 5 of the stock
  expect(sawmill.sawmillWood).toBe(4);
  expect(resources.wood).toBe(1);
  expect(game.getBuildingReport(SAWMILL)!.consumed.wood).toBe(4);
});

test("replacing a sawmill discards its supply", () => {
  const sawmill = addSawmill();
  sawmill.sawmillWood = 4;
  game.build("OrganicHomestead", SAWMILL);
  const replaced = board.getPlacedBuilding(SAWMILL)!;
  expect(replaced).not.toBe(sawmill);
  expect(replaced.sawmillWood).toBeUndefined();
});
