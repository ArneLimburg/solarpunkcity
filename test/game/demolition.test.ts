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

test("the camp, forest, river, cleared land and sites are not demolished", () => {
  const camp = board.getPlacedBuilding({ q: 0, r: 0 })!;
  const forest = board.getPlacedBuilding({ q: 5, r: 5 })!;
  const river = board.getPlacedBuilding(board.getRiverCourse(30)[10])!;
  board.setBuilding(
    { q: 12, r: 0 },
    definitions.BuildingDefinition.ClearedLand,
  );
  const cleared = board.getPlacedBuilding({ q: 12, r: 0 })!;
  board.placeBuilding({ q: 14, r: 0 }, definitions.BuildingDefinition.Farm, 10);
  const site = board.getPlacedBuilding({ q: 14, r: 0 })!;
  for (const placed of [camp, forest, river, cleared, site]) {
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
    expect(preview.blocked).toBe(false);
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

test("a wood storage is blocked until its wood is used", () => {
  const first = place("WoodStorage", -20);
  place("WoodStorage", -22);
  game.grantResources({ wood: 150 });
  const blocked = game.getDemolitionPreview(first);
  expect(blocked.blocked).toBe(true);
  expect(blocked.toFree.wood).toBe(50);
  expect(blocked.capacity.wood).toBe(100);
  expect(game.demolish(first)).toBe(false);
  expect(board.getBuilding({ q: -20, r: 0 })?.type).toBe("WoodStorage");
  expect(game.getState().resources.wood).toBe(150);

  game.grantResources({ wood: -50 });
  const allowed = game.getDemolitionPreview(first);
  expect(allowed.blocked).toBe(false);
  expect(allowed.toFree.wood).toBe(0);
  expect(game.demolish(first)).toBe(true);
  expect(game.getState().capacity.wood).toBe(100);
  expect(game.getState().resources.wood).toBe(100);
});

test("a stock above the capacity does not block other buildings", () => {
  game.grantResources({ wood: 30 });
  const house = place("WoodenHouse", -10);
  expect(game.getDemolitionPreview(house).blocked).toBe(false);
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
  expect(state.residents).toHaveLength(7);
  const housed = state.residents.filter(({ id }) => game.getHome(id));
  expect(housed).toHaveLength(2);
  expect(state.housing).toBe(2);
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
