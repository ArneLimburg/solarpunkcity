import { beforeEach, expect, test, vi } from "vitest";
import {
  BuildingDefinition,
  BuildingTypes,
  isInBuildMenu,
} from "../../src/engine/gameDefinitions";
import { emptyResources } from "../../src/engine/resources";
import { getWoodOutput } from "../../src/engine/woodcutter";

let game: typeof import("../../src/game/game");
let board: typeof import("../../src/engine/board");
let woodcutter: typeof import("../../src/engine/woodcutter");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  woodcutter = await import("../../src/engine/woodcutter");
});

// far from the river and the camp, every tile in reach is forest
const HOME = { q: -20, r: 5 };
// within 4 steps of HOME, so its wood arrives in the same week
const STORAGE = { q: -20, r: 7 };
const OTHER = { q: -20, r: 3 };

function place(type: "Woodcutter" | "WoodStorage" | "Sawmill", at = HOME) {
  game.build(type, at);
  game.finishConstruction();
  return board.getPlacedBuilding(at)!;
}

// builds wood storages on all tiles in reach of a center but `keep` of them
function blockAllBut(center: { q: number; r: number }, keep: number) {
  const tiles = board
    .getFootprint(center, 3)
    .filter(({ q, r }) => q !== center.q || r !== center.r)
    .filter(board.isOnBoard);
  for (const tile of tiles.slice(keep)) {
    place("WoodStorage", tile);
  }
}

const woodStock = () => game.getState().resources.wood;

test("the definition of the woodcutter", () => {
  expect(BuildingTypes.Woodcutter.category).toBe("PRODUCTION");
  expect(BuildingDefinition.Woodcutter).toEqual({
    type: "Woodcutter",
    size: 1,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 3, labor: 8 },
    maxBuilders: 1,
    produces: emptyResources,
    consumes: { ...emptyResources, labor: 2 },
    recycling: { ...emptyResources, wood: 1 },
  });
  expect(isInBuildMenu("Woodcutter")).toBe(true);
  expect(isInBuildMenu("Sawmill")).toBe(true);
  expect(BuildingDefinition.Forest.produces).toEqual(emptyResources);
  expect(BuildingDefinition.Forest.consumes).toEqual(emptyResources);
  expect(BuildingDefinition.Forest.recycling?.wood).toBe(3);
});

test("a woodcutter is finished from the clearing wood without any stock", () => {
  expect(game.canBuild("Woodcutter", HOME)).toBe(true);
  game.build("Woodcutter", HOME);
  expect(board.getConstructionSites()[0].siteWood).toBe(3);
  for (let week = 0; week < 8; week++) {
    expect(board.isUnderConstruction(HOME)).toBe(true);
    game.calculateWeek();
    expect(woodStock()).toBe(0);
  }
  expect(board.isUnderConstruction(HOME)).toBe(false);
});

test("the harvest area is the forest within 3 hexes without its own tile", () => {
  const cutter = place("Woodcutter");
  place("WoodStorage", { q: HOME.q + 1, r: HOME.r });
  const tiles = woodcutter.assignHarvestTiles([cutter]).get(cutter)!;
  // 36 tiles in reach minus the built one
  expect(tiles).toHaveLength(35);
  expect(tiles).not.toContainEqual(HOME);
  expect(tiles).not.toContainEqual({ q: HOME.q + 1, r: HOME.r });
  expect(tiles).not.toContainEqual({ q: HOME.q + 4, r: HOME.r });
});

test("tiles off the board do not count", () => {
  const corner = place("Woodcutter", { q: 30, r: 0 });
  expect(woodcutter.assignHarvestTiles([corner]).get(corner)).toHaveLength(15);
});

test("with enough capacity a woodcutter delivers 4 wood with two workers", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  const before = woodStock();
  game.calculateWeek();
  expect(woodStock() - before).toBe(4);
  expect(game.getBuildingReport(cutter.center)).toEqual({
    workers: 2,
    produced: { ...emptyResources, wood: 4 },
    consumed: { ...emptyResources, labor: 2 },
  });
  expect(game.getState().workforce).toMatchObject({ forestry: 2, free: 0 });
});

test("a woodcutter is staffed before the construction sites", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  // the sites still have clearing wood in their supply
  game.build("Woodcutter", OTHER);
  game.build("Woodcutter", { q: -20, r: 20 });
  const before = woodStock();
  game.calculateWeek();
  expect(woodStock() - before).toBe(4);
  expect(game.getBuildingReport(cutter.center)?.workers).toBe(2);
  expect(game.getState().workforce).toMatchObject({
    forestry: 2,
    construction: 0,
    free: 0,
  });
});

test("a second woodcutter without a free worker reports no workers", () => {
  place("WoodStorage", STORAGE);
  place("Woodcutter");
  const second = place("Woodcutter", OTHER);
  const before = woodStock();
  game.calculateWeek();
  expect(woodStock() - before).toBe(4);
  expect(game.getBuildingReport(second.center)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("a woodcutter without room for its output leaves all labor to construction", () => {
  const cutter = place("Woodcutter");
  cutter.yard = woodcutter.YARD_CAPACITY;
  // the yard of the settlers' camp is full too, it does not gather
  board.getPlacedBuilding({ q: 0, r: 0 })!.yard = woodcutter.YARD_CAPACITY;
  game.build("Woodcutter", OTHER);
  game.calculateWeek();
  expect(game.getBuildingReport(cutter.center)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(game.getState().workforce).toMatchObject({
    forestry: 0,
    construction: 1,
  });
});

test("with 4 eligible tiles a woodcutter delivers at most 2 wood", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  blockAllBut(HOME, 4);
  expect(woodcutter.assignHarvestTiles([cutter]).get(cutter)).toHaveLength(4);
  game.calculateWeek();
  expect(game.getBuildingReport(cutter.center)).toMatchObject({
    workers: 1,
    produced: { ...emptyResources, wood: 2 },
  });
});

test("a woodcutter without a forest in reach stays idle", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  blockAllBut(HOME, 0);
  game.calculateWeek();
  expect(game.getBuildingReport(cutter.center)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});

test("overlapping woodcutters never count a tile twice, the nearer one gets it", () => {
  const first = place("Woodcutter");
  const second = place("Woodcutter", { q: HOME.q + 2, r: HOME.r });
  const assigned = woodcutter.assignHarvestTiles([second, first]);
  const all = [...assigned.get(first)!, ...assigned.get(second)!];
  expect(new Set(all.map(({ q, r }) => `${q},${r}`)).size).toBe(all.length);
  // 2 x 35 tiles in reach, 12 are shared
  expect(all.length).toBeLessThan(70);
  // nearer to the second
  expect(assigned.get(second)).toContainEqual({ q: HOME.q + 3, r: HOME.r });
  expect(assigned.get(first)).not.toContainEqual({ q: HOME.q + 3, r: HOME.r });
  // nearer to the first
  expect(assigned.get(first)).toContainEqual({ q: HOME.q - 1, r: HOME.r });
  expect(assigned.get(second)).not.toContainEqual({
    q: HOME.q - 1,
    r: HOME.r,
  });
});

test("placement order breaks a tie in the distance", () => {
  const second = place("Woodcutter", { q: HOME.q + 2, r: HOME.r });
  const first = place("Woodcutter");
  const shared = { q: HOME.q + 1, r: HOME.r };
  const assigned = woodcutter.assignHarvestTiles([first, second]);
  // the woodcutter at q + 2 is older although the other one was passed first
  expect(assigned.get(second)).toContainEqual(shared);
  expect(assigned.get(first)).not.toContainEqual(shared);
});

test("a full yard and a full storage leave the workers of the woodcutter free", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  cutter.yard = woodcutter.YARD_CAPACITY;
  // the yard of the settlers' camp is full too, it does not gather
  board.getPlacedBuilding({ q: 0, r: 0 })!.yard = woodcutter.YARD_CAPACITY;
  game.grantResources({ wood: 100 - woodStock() });
  game.calculateWeek();
  expect(woodStock()).toBe(100);
  expect(cutter.yard).toBe(woodcutter.YARD_CAPACITY);
  expect(game.getBuildingReport(cutter.center)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
  expect(game.getState().workforce?.free).toBe(2);
});

test("a partly free yard caps the harvest and the report", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  cutter.yard = woodcutter.YARD_CAPACITY - 2;
  game.grantResources({ wood: 100 - woodStock() });
  game.calculateWeek();
  expect(woodStock()).toBe(100);
  expect(cutter.yard).toBe(woodcutter.YARD_CAPACITY);
  expect(game.getBuildingReport(cutter.center)).toEqual({
    workers: 1,
    produced: { ...emptyResources, wood: 2 },
    consumed: { ...emptyResources, labor: 1 },
    woodLimit: "storage",
  });
});

// a woodcutter with one worker (2 wood) next to a construction site that has
// one worker too; the site is built over a finished building and so starts
// with only `recycled` of its 3 wood, and uses 0.375 of it in the first week
function sitesSawmillStorage(
  over: "Woodcutter" | "CommunityGarden",
  sawmillSupply: number,
) {
  place("WoodStorage", STORAGE);
  const sawmill = place("Sawmill", { q: -20, r: 6 });
  sawmill.sawmillWood = sawmillSupply;
  place("Woodcutter");
  game.build(over, OTHER);
  game.finishConstruction();
  game.build("Woodcutter", OTHER);
  const site = board.getConstructionSites()[0];
  // an empty storage cannot supply the sites and the sawmill: they order from
  // the yard of the woodcutter, the storage orders what is left
  game.grantResources({ wood: -woodStock() });
  const before = woodStock();
  game.calculateWeek();
  return { site, sawmill, before };
}

test("construction sites get wood before sawmills and storage", () => {
  // recycling 1 wood: the site is 2 wood short, the woodcutter delivers 4
  const { site, sawmill, before } = sitesSawmillStorage("Woodcutter", 0);
  expect(site.remainingWood! - site.siteWood!).toBeCloseTo(0);
  expect(sawmill.sawmillWood).toBeCloseTo(2);
  expect(woodStock()).toBe(before);
});

test("sawmills get wood before the storage", () => {
  // recycling 2 wood: the site is 1 wood short, the sawmill takes the rest
  const { site, sawmill, before } = sitesSawmillStorage("CommunityGarden", 0);
  expect(site.remainingWood! - site.siteWood!).toBeCloseTo(0);
  expect(sawmill.sawmillWood).toBeCloseTo(3);
  expect(woodStock()).toBe(before);
});

test("the storage gets what sites and sawmills cannot take", () => {
  const { site, sawmill, before } = sitesSawmillStorage("CommunityGarden", 4);
  expect(site.remainingWood! - site.siteWood!).toBeCloseTo(0);
  expect(sawmill.sawmillWood).toBe(4);
  expect(woodStock() - before).toBeCloseTo(3);
});

test("a harvested forest tile does not also produce passively", () => {
  place("WoodStorage", STORAGE);
  const west = { q: -29, r: 1 };
  const cutter = place("Woodcutter", west);
  // keep only (-30, 0), the first forest tile of the board
  const keep = { q: -30, r: 0 };
  for (const tile of board.getFootprint(west, 3)) {
    const isKept = tile.q === keep.q && tile.r === keep.r;
    const isCenter = tile.q === west.q && tile.r === west.r;
    if (board.isOnBoard(tile) && !isKept && !isCenter) {
      place("WoodStorage", tile);
    }
  }
  expect(woodcutter.assignHarvestTiles([cutter]).get(cutter)).toEqual([keep]);
  const before = woodStock();
  game.calculateWeek();
  // only the woodcutter harvests, and one tile allows less than a whole stand
  // (the wood of the settlers' camp lies in its yard until the next week)
  expect(woodStock() - before).toBe(0);
  expect(game.getBuildingReport(keep)).toBeUndefined();
  const working = board
    .getPlacedBuildings()
    .filter(({ building }) => building.type === "Forest")
    .filter(({ center }) => game.getBuildingReport(center)?.workers);
  expect(working).toHaveLength(0);
});

test("a board with only forest and no woodcutter produces no wood", () => {
  // next to the camp, so that its wood arrives without a carrier
  place("WoodStorage", { q: 2, r: 0 });
  // only the settlers' camp gathers wood, one per week at most; it lies in
  // the yard of the camp and reaches the storage with the orders of the next week
  let expected = woodStock();
  let gathered = 0;
  for (let week = 0; week < 3; week++) {
    const { resources } = game.calculateWeek();
    expected += gathered;
    expect(resources.wood).toBe(expected);
    gathered = game.getBuildingReport({ q: 0, r: 0 })?.produced.wood ?? 0;
  }
  expect(game.getState().workforce?.forestry).toBeLessThanOrEqual(1);
});

test("the wood output is limited by workers, tiles, capacity and 4", () => {
  expect(getWoodOutput(30, 2, 100)).toBe(4);
  expect(getWoodOutput(30, 1, 100)).toBe(2);
  expect(getWoodOutput(8, 2, 100)).toBe(4);
  expect(getWoodOutput(4, 2, 100)).toBe(2);
  expect(getWoodOutput(30, 2, 1.5)).toBe(1.5);
  expect(getWoodOutput(30, 2, -1)).toBe(0);
  expect(getWoodOutput(30, 0, 100)).toBe(0);
  // the work efficiency scales the harvest, the free capacity still caps it
  expect(getWoodOutput(30, 2, 100, 1.25)).toBe(5);
  expect(getWoodOutput(30, 1, 100, 0.75)).toBe(1.5);
  expect(getWoodOutput(30, 2, 3, 1.25)).toBe(3);
});
