import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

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
  // a game starts without food; these tests are about wood and need the
  // residents to survive without the camp
  game.grantResources({ food: 10 });
  // food is only kept up to the capacity: a forest with room for it
  const forest = definitions.BuildingDefinition.Forest;
  board.setBuilding(
    { q: 0, r: -30 },
    { ...forest, storage: { ...forest.produces, wood: 0, food: 10 } },
  );
});

// a construction site that gets no builders, so only its wood supply changes
function placeIdleSite(
  center: { q: number; r: number },
  wood: number,
  supply = 0,
) {
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  const building: Building = {
    ...homestead,
    cost: { ...homestead.cost, wood, labor: 10 },
    maxBuilders: 0,
  };
  board.placeBuilding(center, building, 10, supply);
}

// a wood storage and an empty stock
function addStorage() {
  game.build("WoodStorage", { q: 10, r: 0 });
  game.grantResources({ wood: -3 });
  expect(game.getState().resources.wood).toBe(0);
}

// the farm is built from planks; these tests check the wood rules of a large
// building, so it gets the former wood cost explicitly
function useWoodFarm() {
  const farm = definitions.BuildingDefinition.Farm;
  farm.cost = { ...farm.cost, wood: 25, planks: 0 };
  game.unlockAll();
}

test("a farm is placed without any wood: the cleared wood goes into the site", () => {
  useWoodFarm();
  expect(game.getState().capacity.wood).toBe(0);
  expect(game.canBuild("Farm", { q: -5, r: 0 })).toBe(true);
  game.build("Farm", { q: -5, r: 0 });
  const [site] = board.getConstructionSites();
  expect(site.siteWood).toBe(21);
  expect(site.remainingWood).toBe(25);
  expect(game.getState().resources.wood).toBe(0);
});

test("a farm without storage is finished after forestry delivered the missing wood", () => {
  useWoodFarm();
  game.build("Farm", { q: -5, r: 0 });
  let weeks = 0;
  while (board.getConstructionSites().length > 0 && weeks < 300) {
    const state = game.calculateWeek();
    weeks++;
    for (const site of board.getConstructionSites()) {
      expect(site.siteWood).toBeGreaterThanOrEqual(-1e-9);
      expect(site.remainingWood).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(state.resources.wood).toBe(0); // nothing reaches the stock
  }
  expect(board.getConstructionSites()).toEqual([]);
  expect(game.takeCompletedBuildings()).toEqual([
    { coords: { q: -5, r: 0 }, type: "Farm" },
  ]);
  expect(weeks).toBeGreaterThan(78); // 156 worker-weeks with 2 builders
}, 30_000);

test("a site without wood gets no workers, uses no labor and waits for wood", () => {
  game.build("OrganicHomestead", { q: 0, r: 0 }); // the camp gives no wood
  const state = game.calculateWeek();
  expect(state.sitesWaitingForWood).toBe(1);
  expect(board.getConstructionSites()[0].remainingWork).toBe(32);
  // the free labor has no forest to work in
  expect(board.getConstructionSites()[0].siteWood).toBe(0);
  expect(state.resources.wood).toBe(0);
  expect(state.resources.labor).toBe(2);
  // the site orders the wood that arrives and uses it in the same week
  game.grantResources({ wood: 1 });
  const next = game.calculateWeek();
  expect(board.getConstructionSites()[0].siteWood).toBeCloseTo(1 - 0.25);
  expect(next.sitesWaitingForWood).toBe(0);
  expect(board.getConstructionSites()[0].remainingWork).toBe(30);
});

test("workers are limited by the wood per worker-week", () => {
  game.build("OrganicHomestead", { q: 0, r: 0 });
  board.getConstructionSites()[0].siteWood = 0.15;
  game.calculateWeek();
  // floor(0.15 / 0.125) = 1 worker; nothing is ordered (no wood anywhere)
  expect(board.getConstructionSites()[0].remainingWork).toBe(31);
  expect(board.getConstructionSites()[0].siteWood).toBeCloseTo(0.025);
});

test("a site orders its remaining wood from the stock", () => {
  game.build("OrganicHomestead", { q: 0, r: 0 });
  game.grantResources({ wood: 5 });
  const state = game.calculateWeek();
  // the site orders the 4 wood it needs, 2 builders use 0.25 wood of it
  expect(state.resources.wood).toBe(1);
  expect(board.getConstructionSites()[0].siteWood).toBe(3.75);
  expect(state.sitesWaitingForWood).toBe(0);
});

test("the own supply is topped up from the stock", () => {
  game.build("OrganicHomestead", { q: 1, r: 0 }); // 3 wood into the site
  game.grantResources({ wood: 5 });
  board.getConstructionSites()[0].siteWood = 0.125;
  game.calculateWeek(); // orders the missing 3.875 wood, 0.25 are used
  expect(game.getState().resources.wood).toBe(1.125);
  expect(board.getConstructionSites()[0].siteWood).toBe(3.75);
});

test("the last work week uses exactly the remaining wood", () => {
  game.build("OrganicHomestead", { q: 1, r: 0 });
  const site = board.getConstructionSites()[0];
  site.remainingWork = 1;
  site.remainingWood = 1;
  site.siteWood = 1 - 1e-12; // a floating point remainder must not block it
  game.grantResources({ wood: 5 });
  game.calculateWeek();
  expect(board.getConstructionSites()).toEqual([]);
  expect(game.getState().resources.wood).toBeCloseTo(5);
});

test("sites order the wood of the stock oldest first", () => {
  placeIdleSite({ q: 1, r: 0 }, 5);
  placeIdleSite({ q: 2, r: 0 }, 5);
  game.grantResources({ wood: 2 });
  const state = game.calculateWeek();
  const [first, second] = board.getConstructionSites();
  // the stock goes to the oldest site first
  expect(first.siteWood).toBe(2);
  expect(second.siteWood).toBe(0);
  expect(state.resources.wood).toBe(0);
});

test("wood in site supplies does not count to the stock or the capacity", () => {
  addStorage();
  game.build("OrganicHomestead", { q: 1, r: 0 });
  expect(board.getConstructionSites()[0].siteWood).toBe(3);
  expect(game.getState().resources.wood).toBe(0);
  expect(game.getState().capacity.wood).toBe(100);
});

function getCamp() {
  return board
    .getPlacedBuildings()
    .find(({ building }) => building.type === "SettlersCamp")!;
}

test("forests do not work without storage room, even if a site has free supply space", () => {
  placeIdleSite({ q: 1, r: 0 }, 5);
  const state = game.calculateWeek();
  // only the camp works, into its yard
  expect(state.resources.labor).toBe(1);
  expect(board.getConstructionSites()[0].siteWood).toBe(0);
  expect(state.resources.wood).toBe(0);
  expect(getCamp().yard).toBe(1);
});

test("a site orders the wood of the yard of the camp", () => {
  placeIdleSite({ q: 1, r: 0 }, 5);
  game.calculateWeek();
  game.calculateWeek();
  expect(board.getConstructionSites()[0].siteWood).toBe(1);
  expect(getCamp().yard).toBe(1); // the camp worked again after the delivery
});

test("a camp with a full yard and forests without room keep their labor", () => {
  placeIdleSite({ q: 1, r: 0 }, 5, 5);
  getCamp().yard = 10;
  const state = game.calculateWeek();
  expect(state.resources.labor).toBe(2);
  expect(board.getConstructionSites()[0].siteWood).toBe(5);
  expect(state.resources.wood).toBe(0);
  expect(getCamp().yard).toBe(10);
});

test("sites keep supply and progress, they only wait", () => {
  game.build("OrganicHomestead", { q: 0, r: 0 });
  const site = board.getConstructionSites()[0];
  site.remainingWork = 2;
  site.remainingWood = 2;
  // no wood arrives: the site keeps its progress and only waits
  for (let week = 0; week < 3; week++) {
    game.calculateWeek();
  }
  expect(board.getConstructionSites()).toHaveLength(1);
  expect(site.remainingWork).toBe(2);
  game.grantResources({ wood: 2 });
  for (let week = 0; week < 5; week++) {
    game.calculateWeek();
  }
  expect(board.getConstructionSites()).toEqual([]);
});

test("a site without wood cost needs no wood", () => {
  board.placeBuilding(
    { q: 1, r: 0 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      cost: {
        ...definitions.BuildingDefinition.OrganicHomestead.cost,
        wood: 0,
      },
    },
    4,
  );
  const state = game.calculateWeek();
  expect(state.sitesWaitingForWood).toBe(0);
  expect(board.getConstructionSites()[0].remainingWork).toBe(2);
});

test("a building with a wood cost but no labor is paid in full and finished", () => {
  const storage = definitions.BuildingDefinition.WoodStorage;
  storage.cost = { ...storage.cost, wood: 2 };
  game.grantResources({ wood: 3 });
  expect(game.canBuild("WoodStorage", { q: 10, r: 0 })).toBe(true);
  game.build("WoodStorage", { q: 10, r: 0 });
  expect(board.isUnderConstruction({ q: 10, r: 0 })).toBe(false);
  expect(game.getState().resources.wood).toBe(3 + 3 - 2);
});
