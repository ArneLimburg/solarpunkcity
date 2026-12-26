import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let net: typeof import("../../src/engine/edgeNetwork");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let achievements: typeof import("../../src/engine/achievements");
let reach: typeof import("../../src/population/reach");
let groceries: typeof import("../../src/population/groceries");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  net = await import("../../src/engine/edgeNetwork");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  achievements = await import("../../src/engine/achievements");
  reach = await import("../../src/population/reach");
  groceries = await import("../../src/population/groceries");
});

const course = () => board.getRiverCourse(board.GRID_RADIUS);
// a river tile in the middle of the board: land on both banks
const bank = () => course().find((tile) => tile.r === 0)!;
const west = () => ({ q: bank().q - 1, r: 0 });
const east = () => ({ q: bank().q + 1, r: 0 });

function placeBridge(finished: boolean) {
  const { Bridge } = definitions.BuildingDefinition;
  board.placeBuilding(bank(), Bridge, finished ? 0 : 16);
}

test("the bridge has the specified figures and is hidden from the menu", () => {
  const { Bridge } = definitions.BuildingDefinition;
  expect(Bridge).toMatchObject({
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { planks: 8, labor: 16 },
    maxBuilders: 2,
    recycling: { planks: 4 },
  });
  expect(definitions.BuildingTypes.Bridge.category).toBe("MOBILITY");
  expect(definitions.isInBuildMenu("Bridge")).toBe(false);
});

test("a bridge needs a river tile with land on both banks", () => {
  expect(game.canPlace("Bridge", bank())).toBe(true);
  // land
  expect(game.canPlace("Bridge", west())).toBe(false);
  // off the board
  expect(game.canPlace("Bridge", { q: 100, r: 0 })).toBe(false);
  // the river mouth
  const mouth = course()[course().length - 1];
  expect(game.canPlace("Bridge", mouth)).toBe(false);
  // a river tile without a bank on one side
  board.setBuilding(west(), definitions.BuildingDefinition.River);
  expect(game.canPlace("Bridge", bank())).toBe(true); // other west neighbors
  for (const dir of [
    { q: 0, r: -1 },
    { q: -1, r: 1 },
  ]) {
    board.setBuilding(
      { q: bank().q + dir.q, r: bank().r + dir.r },
      definitions.BuildingDefinition.River,
    );
  }
  expect(game.canPlace("Bridge", bank())).toBe(false);
});

test("a tile with a hydro power plant takes no bridge, and a bridge no building", () => {
  board.placeBuilding(bank(), definitions.BuildingDefinition.HydroPowerPlant);
  expect(game.canPlace("Bridge", bank())).toBe(false);
  expect(net.isBridgeSite(bank())).toBe(false);
  board.setBuilding(bank(), definitions.BuildingDefinition.River);
  placeBridge(true);
  expect(game.canPlace("WoodenHouse", bank())).toBe(false);
  expect(game.canPlace("Bridge", bank())).toBe(false);
});

test("a hydro power plant next to the tile is no bank", () => {
  board.placeBuilding(east(), definitions.BuildingDefinition.HydroPowerPlant);
  board.setBuilding(
    { q: bank().q + 1, r: -1 },
    definitions.BuildingDefinition.River,
  );
  board.setBuilding(
    { q: bank().q, r: 1 },
    definitions.BuildingDefinition.River,
  );
  expect(game.canPlace("Bridge", bank())).toBe(false);
});

test("the bridge is locked until planks are achieved", () => {
  const achieved = new Set(achievements.INITIAL_ACHIEVED);
  expect(achievements.isUnlocked("Bridge", achieved)).toBe(false);
  expect(achievements.getLockReason("Bridge", achieved)).toEqual(["planks"]);
  expect(game.canBuild("Bridge", bank())).toBe(false);
  achieved.add("planks");
  expect(achievements.isUnlocked("Bridge", achieved)).toBe(true);
  expect(achievements.getLockReason("Bridge", achieved)).toBeUndefined();
});

test("only a finished bridge crosses the river, not before and not after demolition", () => {
  const crosses = () => net.findEdgeRoute(west(), [east()]) !== undefined;
  expect(crosses()).toBe(false);
  placeBridge(false); // a construction site
  expect(crosses()).toBe(false);
  board.getPlacedBuilding(bank())!.remainingWork = 0;
  board.completeSites();
  expect(crosses()).toBe(true);
  const route = net.findEdgeRoute(west(), [east()])!;
  expect(route).toHaveLength(3);
  expect(route[1].key).toBe(net.getCenterNode(bank()).key);
  const distances = net.getNetworkDistances([west()], 4);
  expect(
    Math.min(
      ...net
        .getTileCorners(east())
        .map((corner) => distances.get(corner.key) ?? Infinity),
    ),
  ).toBe(2);
  // the edges between river tiles stay blocked
  const next = course().find((tile) => tile.r === 1)!;
  expect(net.isEdgeWalkable(bank(), next)).toBe(false);
  // demolition removes the links and leaves the river
  expect(game.demolish(board.getPlacedBuilding(bank())!)).toBe(true);
  expect(board.getBuilding(bank())!.type).toBe("River");
  expect(crosses()).toBe(false);
});

test("a home across the river gets local food once the bridge is finished", () => {
  board.placeBuilding(west(), definitions.BuildingDefinition.WoodenHouse);
  board.placeBuilding(east(), definitions.BuildingDefinition.Supermarket);
  const source = [{ type: "Supermarket" as const, center: east() }];
  expect(groceries.hasFoodSource(west(), source)).toBe(false);
  placeBridge(false);
  expect(groceries.hasFoodSource(west(), source)).toBe(false);
  board.getPlacedBuilding(bank())!.remainingWork = 0;
  board.completeSites();
  expect(groceries.hasFoodSource(west(), source)).toBe(true);
  expect(reach.getReachDistance(west(), east())).toBe(4);
});

test("a bridge tile is no land for the tiles around it", () => {
  placeBridge(true);
  const next = course().find((tile) => tile.r === 1)!;
  expect(net.isLand(bank())).toBe(false);
  expect(net.isLand(next)).toBe(false);
  expect(net.isLand(west() as HexCoordinates)).toBe(true);
});
