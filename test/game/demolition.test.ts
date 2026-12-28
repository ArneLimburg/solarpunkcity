import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

function place(type: keyof typeof definitions.BuildingDefinition, q: number) {
  const center = { q, r: 0 };
  board.placeBuilding(center, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding(center)!;
}

test("cleared land cannot be built from the menu but can be built over", () => {
  expect(definitions.isInBuildMenu("ClearedLand")).toBe(false);
  const { ClearedLand } = definitions.BuildingDefinition;
  expect(ClearedLand).toMatchObject({ size: 1, resident: 0, ecology: 0.3 });
  board.setBuilding({ q: 10, r: 0 }, ClearedLand);
  expect(game.canPlace("WoodenHouse", { q: 10, r: 0 })).toBe(true);
});

test("a seven-tile building is demolished once from any tile", () => {
  const farm = place("Farm", -15);
  const footprint = board.getFootprint({ q: -15, r: 0 }, 1);
  const corner = board.getPlacedBuilding(footprint[0])!;
  expect(corner).toBe(farm);
  expect(game.demolish(corner)).toBe(true);
  expect(footprint).toHaveLength(7);
  for (const tile of footprint) {
    expect(board.getBuilding(tile)?.type).toBe("ClearedLand");
  }
  // the stale placed building is gone
  expect(game.demolish(farm)).toBe(false);
  expect(game.canDemolish(farm)).toBe(false);
});

test("the camp, forest, river and cleared land are not demolished", () => {
  const camp = board.getPlacedBuilding({ q: 0, r: 0 })!;
  const forest = board.getPlacedBuilding({ q: 5, r: 5 })!;
  const river = board.getPlacedBuilding(board.getRiverCourse(30)[10])!;
  board.setBuilding(
    { q: 12, r: 0 },
    definitions.BuildingDefinition.ClearedLand,
  );
  const cleared = board.getPlacedBuilding({ q: 12, r: 0 })!;
  for (const placed of [camp, forest, river, cleared]) {
    expect(game.canDemolish(placed)).toBe(false);
    expect(game.demolish(placed)).toBe(false);
  }
  expect(board.getBuilding({ q: 0, r: 0 })?.type).toBe("SettlersCamp");
});

test("a demolished hydro power plant leaves the river", () => {
  const tile = board.getRiverCourse(30)[10];
  board.placeBuilding(tile, definitions.BuildingDefinition.HydroPowerPlant);
  expect(game.demolish(board.getPlacedBuilding(tile)!)).toBe(true);
  expect(board.getBuilding(tile)?.type).toBe("River");
});

test.each([
  { stock: 0, recovered: 5, lost: 0 },
  { stock: 98, recovered: 2, lost: 3 },
  { stock: 100, recovered: 0, lost: 5 },
])(
  "demolition recovers what the preview says at $stock wood",
  ({ stock, recovered, lost }) => {
    place("WoodStorage", -20);
    game.grantResources({ wood: stock });
    const house = place("WoodenHouse", -10);
    const preview = game.getDemolitionPreview(house);
    expect(preview.recycling.wood).toBe(5);
    expect(preview.recovered.wood).toBe(recovered);
    expect(preview.lost.wood).toBe(lost);
    expect(preview.capacity.wood).toBe(100);
    expect(game.demolish(house)).toBe(true);
    expect(game.getState().resources.wood).toBe(stock + recovered);
  },
);

test("wood from a demolished building is lost without storage", () => {
  const house = place("WoodenHouse", -10);
  expect(game.getDemolitionPreview(house).lost.wood).toBe(5);
  game.demolish(house);
  expect(game.getState().resources.wood).toBe(0);
});

test("a wood storage is demolished and the wood that does not fit is lost", () => {
  const first = place("WoodStorage", -20);
  place("WoodStorage", -22);
  game.grantResources({ wood: 150 });
  const preview = game.getDemolitionPreview(first);
  expect(preview.lost.wood).toBe(50);
  expect(preview.capacity.wood).toBe(100);
  expect(game.demolish(first)).toBe(true);
  expect(board.getBuilding({ q: -20, r: 0 })?.type).toBe("ClearedLand");
  expect(game.getState().capacity.wood).toBe(100);
  expect(game.getState().resources.wood).toBe(100);
});

test("demolishing the only wood storage leaves no wood", () => {
  const storage = place("WoodStorage", -20);
  game.grantResources({ wood: 80 });
  expect(game.getDemolitionPreview(storage).lost.wood).toBe(80);
  expect(game.demolish(storage)).toBe(true);
  expect(game.getState().resources.wood).toBe(0);
});

test("a storage does not reduce the stock of a resource it does not store", () => {
  const storage = place("WoodStorage", -20);
  game.grantResources({ wood: 80, planks: 20 });
  const preview = game.getDemolitionPreview(storage);
  expect(preview.lost.planks).toBe(0);
  expect(game.demolish(storage)).toBe(true);
  expect(game.getState().resources.planks).toBe(20);
});

test("recycling and stock that do not fit are one loss per resource", () => {
  place("WoodStorage", -20);
  const sawmill = place("Sawmill", -22);
  game.grantResources({ wood: 100, planks: 50 });
  const preview = game.getDemolitionPreview(sawmill);
  expect(preview.recovered.wood).toBe(0);
  expect(preview.lost.wood).toBe(7); // recycling that does not fit
  expect(preview.lost.planks).toBe(50); // stock without storage
  expect(game.demolish(sawmill)).toBe(true);
  expect(game.getState().resources).toMatchObject({ wood: 100, planks: 0 });
});

test("a stock above the capacity does not change other demolitions", () => {
  game.grantResources({ wood: 30 });
  const house = place("WoodenHouse", -10);
  expect(game.demolish(house)).toBe(true);
  expect(game.getState().resources.wood).toBe(30);
});

test("demolishing a home never removes residents", () => {
  place("WoodenHouse", -10);
  game.setPopulation(7); // the camp holds 2, the house 5
  const house = board.getPlacedBuilding({ q: -10, r: 0 })!;
  expect(game.getOccupants(house)).toHaveLength(5);
  expect(game.demolish(house)).toBe(true);
  const state = game.getState();
  expect(state.population).toBe(7);
  expect(game.getResidents()).toHaveLength(7);
  const housed = game.getResidents().filter(({ id }) => game.getHome(id));
  expect(housed).toHaveLength(2);
  expect(state.housing).toBe(2);
});

function site(
  type: keyof typeof definitions.BuildingDefinition,
  q: number,
  siteWood = 0,
) {
  const center = { q, r: 0 };
  board.placeBuilding(
    center,
    definitions.BuildingDefinition[type],
    definitions.BuildingDefinition[type].cost.labor,
    siteWood,
  );
  return board.getPlacedBuilding(center)!;
}

test("a site right after placement on cleared land recovers nothing", () => {
  const farm = site("Farm", -15);
  expect(game.canDemolish(farm)).toBe(true);
  const preview = game.getDemolitionPreview(farm);
  expect(Object.values(preview.recovered).every((value) => value === 0)).toBe(
    true,
  );
  expect(game.demolish(farm)).toBe(true);
  expect(game.getState().resources.planks).toBe(0);
});

test("a site gives back the delivered material, used up or in its supply", () => {
  place("Sawmill", -25);
  place("ConcretePlant", -29);
  const plant = site("HydroPowerPlant", -10, 5);
  // 8 planks used up, 5 still in the supply, 15 still to be delivered
  plant.remainingWood = 12;
  plant.remainingConcrete = 35;
  const preview = game.getDemolitionPreview(plant);
  expect(preview.recovered).toMatchObject({ planks: 13, concrete: 25 });
  const steel = site("HydrogenStorage", -20);
  steel.remainingSteel = 10;
  expect(game.getDemolitionPreview(steel).recovered.steel).toBe(20);
  const before = game.getState().resources;
  expect(game.demolish(steel)).toBe(true);
  expect(game.getState().resources.steel).toBe(before.steel + 20);
  expect(game.demolish(plant)).toBe(true);
  expect(game.getState().resources).toMatchObject({
    planks: before.planks + 13,
    concrete: before.concrete + 25,
  });
});

test("material above the free capacity of a site is lost, steel never", () => {
  place("Sawmill", -25);
  const hydrogen = site("HydrogenStorage", -20, 20);
  hydrogen.remainingWood = 20;
  hydrogen.remainingSteel = 0;
  const capacity = game.getCapacity().planks;
  game.grantResources({ planks: capacity - 10 });
  const preview = game.getDemolitionPreview(hydrogen);
  expect(preview.recovered).toMatchObject({ planks: 10, steel: 30 });
  expect(preview.lost.planks).toBe(10);
  expect(preview.lost.steel).toBe(0);
  expect(game.demolish(hydrogen)).toBe(true);
  expect(game.getState().resources).toMatchObject({
    planks: capacity,
    steel: 30,
  });
});

test("demolishing a storage site keeps the stock of the finished storage", () => {
  place("Sawmill", -25);
  const capacity = game.getCapacity().planks;
  game.grantResources({ planks: capacity });
  const sawmillSite = site("Sawmill", -20);
  const preview = game.getDemolitionPreview(sawmillSite);
  expect(preview.lost.planks).toBe(0);
  expect(preview.capacity.planks).toBe(capacity);
  expect(game.demolish(sawmillSite)).toBe(true);
  expect(game.getState().resources.planks).toBe(capacity);
});

test("a seven-tile site is cleared from any tile and a hydro site leaves river", () => {
  const farm = site("Farm", -15);
  const footprint = board.getFootprint({ q: -15, r: 0 }, 1);
  expect(game.demolish(board.getPlacedBuilding(footprint[3])!)).toBe(true);
  for (const tile of footprint) {
    expect(board.getBuilding(tile)?.type).toBe("ClearedLand");
  }
  expect(game.canDemolish(farm)).toBe(false);
  const tile = board.getRiverCourse(30)[10];
  board.placeBuilding(
    tile,
    definitions.BuildingDefinition.HydroPowerPlant,
    120,
  );
  expect(game.demolish(board.getPlacedBuilding(tile)!)).toBe(true);
  expect(board.getBuilding(tile)?.type).toBe("River");
});

test("a demolished site is no longer a site and gets no workers", () => {
  const house = site("WoodenHouse", -10);
  game.calculateWeek();
  expect(board.getConstructionSites()).toContain(house);
  expect(game.demolish(house)).toBe(true);
  expect(board.getConstructionSites()).not.toContain(house);
  game.calculateWeek();
  expect(game.getBuildingReport({ q: -10, r: 0 })!.workers).toBe(0);
  expect(game.getState().constructionSites).toBe(0);
});

test("a demolished producer produces nothing in the next tick", () => {
  const farm = place("OrganicHomestead", -10);
  game.calculateWeek();
  expect(
    game.getBuildingReport({ q: -10, r: 0 })!.produced.food,
  ).toBeGreaterThan(0);
  game.demolish(farm);
  game.calculateWeek();
  // the cleared land that took its place does nothing
  const report = game.getBuildingReport({ q: -10, r: 0 })!;
  expect(report.workers).toBe(0);
  expect(report.produced.food).toBe(0);
});
