import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates, Orientation } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let net: typeof import("../../src/engine/edgeNetwork");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let reach: typeof import("../../src/population/reach");
let hex: typeof import("../../src/engine/hexGeometry");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  net = await import("../../src/engine/edgeNetwork");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  reach = await import("../../src/population/reach");
  hex = await import("../../src/engine/hexGeometry");
  // a test building of size 3: a supermarket on three tiles
  (definitions.BuildingDefinition.Supermarket as { size: number }).size = 3;
});

const ORIENTATIONS: Orientation[] = ["down", "up"];
const key = (tile: HexCoordinates) => `${tile.q},${tile.r}`;

test("both orientations give three mutually adjacent tiles, the center is the westernmost", () => {
  for (const orientation of ORIENTATIONS) {
    const center = { q: 4, r: -2 };
    const tiles = board.getTriangle(center, orientation);
    expect(tiles).toHaveLength(3);
    expect(tiles[0]).toEqual(center);
    for (const a of tiles) {
      for (const b of tiles.filter((tile) => tile !== a)) {
        expect(hex.hexDistance(a, b)).toBe(1);
      }
    }
    const x = (tile: HexCoordinates) => hex.hexToPixel(tile.q, tile.r).x;
    expect(Math.min(...tiles.map(x))).toBe(x(center));
    expect(tiles.filter((tile) => x(tile) === x(center))).toHaveLength(1);
  }
  expect(board.getTriangle({ q: 0, r: 0 }, "down")[2]).toEqual({ q: 0, r: 1 });
  expect(board.getTriangle({ q: 0, r: 0 }, "up")[2]).toEqual({ q: 1, r: -1 });
});

test("each corner inside the board has exactly one triangle", () => {
  const triangles = new Map<string, number>();
  const { qMin, qMax } = board.getBoardBounds();
  for (let q = qMin - 1; q <= qMax + 1; q++) {
    for (let r = -board.GRID_RADIUS - 1; r <= board.GRID_RADIUS + 1; r++) {
      for (const orientation of ORIENTATIONS) {
        const tiles = board.getTriangle({ q, r }, orientation);
        if (tiles.every(board.isOnBoard)) {
          const id = tiles.map(key).sort().join("/");
          triangles.set(id, (triangles.get(id) ?? 0) + 1);
        }
      }
    }
  }
  expect([...triangles.values()].every((count) => count === 1)).toBe(true);
  for (const tile of [
    { q: 0, r: 0 },
    { q: 7, r: -3 },
    { q: qMax - 2, r: 0 },
  ]) {
    for (const corner of net.getTileCorners(tile)) {
      if (corner.tiles.every(board.isOnBoard)) {
        const id = corner.tiles.map(key).sort().join("/");
        expect(triangles.get(id)).toBe(1);
      }
    }
  }
});

test("sizes 1, 7 and 19 keep their footprints", () => {
  const center = { q: 3, r: 3 };
  for (const [size, count] of [
    [1, 1],
    [7, 7],
    [19, 19],
  ]) {
    expect(board.getBuildingFootprint(size, center)).toHaveLength(count);
  }
  expect(board.getBuildingFootprint(7, center, "up")).toEqual(
    board.getFootprint(center, 1),
  );
});

test("a triangle is placed on its three tiles, from any of which the building is found", () => {
  const center = { q: 5, r: 5 };
  board.placeBuilding(
    center,
    definitions.BuildingDefinition.Supermarket,
    0,
    0,
    1,
    "up",
  );
  const placed = board.getPlacedBuilding(center)!;
  expect(placed.orientation).toBe("up");
  expect(board.getPlacedFootprint(placed)).toEqual(
    board.getTriangle(center, "up"),
  );
  for (const tile of board.getTriangle(center, "up")) {
    expect(board.getPlacedBuilding(tile)).toBe(placed);
  }
  expect(board.getBuilding({ q: 5, r: 6 })!.type).toBe("Forest");
});

test("a finished triangle site reports its orientation", () => {
  const center = { q: 5, r: 5 };
  board.placeBuilding(
    center,
    definitions.BuildingDefinition.Supermarket,
    10,
    0,
    1,
    "up",
  );
  expect(game.finishConstruction()).toEqual([
    { coords: center, type: "Supermarket", orientation: "up" },
  ]);
});

test("placement needs all three tiles on the board", () => {
  const { qMax } = board.getBoardBounds();
  expect(game.canPlace("Supermarket", { q: qMax - 1, r: 0 }, "down")).toBe(
    true,
  );
  // the east tile is off the board
  expect(game.canPlace("Supermarket", { q: qMax, r: 0 }, "down")).toBe(false);
  // the south tile is off the board
  expect(
    game.canPlace("Supermarket", { q: -10, r: board.GRID_RADIUS }, "down"),
  ).toBe(false);
  expect(
    game.canPlace("Supermarket", { q: -10, r: board.GRID_RADIUS }, "up"),
  ).toBe(true);
});

test("a river tile, a construction site or a building without recycling blocks it", () => {
  const center = { q: 10, r: 10 };
  expect(game.canPlace("Supermarket", center, "down")).toBe(true);
  // next to other buildings
  board.placeBuilding({ q: 12, r: 10 }, definitions.BuildingDefinition.Sawmill);
  board.placeBuilding({ q: 9, r: 10 }, definitions.BuildingDefinition.Sawmill);
  expect(game.canPlace("Supermarket", center, "down")).toBe(true);
  // every one of the three tiles blocks
  for (const tile of board.getTriangle(center, "down")) {
    const before = board.getPlacedBuilding(tile)!;
    board.setBuilding(tile, definitions.BuildingDefinition.River);
    expect(game.canPlace("Supermarket", center, "down")).toBe(false);
    board.setBuilding(tile, definitions.BuildingDefinition.WoodStorage);
    expect(game.canPlace("Supermarket", center, "down")).toBe(false);
    board.placeBuilding(tile, definitions.BuildingDefinition.Sawmill, 5);
    expect(game.canPlace("Supermarket", center, "down")).toBe(false);
    board.setBuilding(tile, before.building);
    expect(game.canPlace("Supermarket", center, "down")).toBe(true);
  }
  // the other orientation uses other tiles
  board.setBuilding({ q: 10, r: 11 }, definitions.BuildingDefinition.River);
  expect(game.canPlace("Supermarket", center, "down")).toBe(false);
  expect(game.canPlace("Supermarket", center, "up")).toBe(true);
});

test("forest on all three tiles gives back its wood", () => {
  const center = { q: 8, r: 8 };
  const tiles = board.getTriangle(center, "down");
  const wood = tiles.reduce(
    (sum, tile) => sum + game.getClearingResources(tile).wood,
    0,
  );
  expect(wood).toBe(9);
  game.grantResources({ wood: 100 });
  game.build("Supermarket", center, "down");
  const site = board.getPlacedBuilding(center)!;
  expect(site.remainingWork).toBeGreaterThan(0);
  expect(site.siteWood).toBe(9);
  expect(board.getPlacedFootprint(site)).toEqual(tiles);
});

test("demolishing from any of the three tiles leaves three tiles of cleared land", () => {
  for (const [index, orientation] of ORIENTATIONS.entries()) {
    for (const i of [0, 1, 2]) {
      const center = { q: 3 + 4 * i, r: 8 * index };
      board.placeBuilding(
        center,
        definitions.BuildingDefinition.Supermarket,
        0,
        0,
        1,
        orientation,
      );
      const tiles = board.getTriangle(center, orientation);
      const placed = board.getPlacedBuilding(tiles[i])!;
      expect(game.canDemolish(placed)).toBe(true);
      expect(game.demolish(placed)).toBe(true);
      for (const cleared of tiles) {
        expect(board.getBuilding(cleared)!.type).toBe("ClearedLand");
      }
      expect(
        board.getTileBuildings(0).filter(({ type }) => type === "ClearedLand"),
      ).toHaveLength(3 * (index * 3 + i + 1));
    }
  }
});

test("reach and routes start and end at the outer boundary of the three tiles", () => {
  const homeCenter = { q: 10, r: 0 };
  board.placeBuilding(
    homeCenter,
    definitions.BuildingDefinition.Supermarket,
    0,
    0,
    1,
    "down",
  );
  const home = board.getTriangle(homeCenter, "down");
  const inside = new Set(home.map(key));
  // the corner that the three tiles share is inside, no route touches it
  const shared = net
    .getTileCorners(home[0])
    .find((corner) => corner.tiles.every((tile) => inside.has(key(tile))))!;
  expect(shared).toBeDefined();
  for (const from of home) {
    const route = net.findEdgeRoute(from, [{ q: 14, r: 0 }])!;
    expect(route.length).toBeGreaterThan(0);
    for (const node of route) {
      expect(node.key).not.toBe(shared.key);
    }
    expect(route[0].tiles.some((tile) => !inside.has(key(tile)))).toBe(true);
    expect(route[0].tiles.some((tile) => inside.has(key(tile)))).toBe(true);
  }
  // a target next to the footprint is 2 steps away, one more tile 4
  expect(reach.getReachDistance(homeCenter, { q: 12, r: 0 })).toBe(2);
  expect(reach.getReachDistance(homeCenter, { q: 13, r: 0 })).toBe(4);
  // the orientation of a target triangle counts
  const target = { q: 10, r: -2 };
  expect(
    reach.getReachDistance(homeCenter, target, {
      size: 3,
      orientation: "down",
    }),
  ).toBe(2);
  expect(
    reach.getReachDistance(homeCenter, target, { size: 3, orientation: "up" }),
  ).toBe(3);
});
