import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let net: typeof import("../../src/engine/edgeNetwork");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  net = await import("../../src/engine/edgeNetwork");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const course = () => board.getRiverCourse(board.GRID_RADIUS);
const bank = () => course().find((tile) => tile.r === 0)!;
const west = () => ({ q: bank().q - 1, r: 0 });
const east = () => ({ q: bank().q + 1, r: 0 });

const regionOf = (tile: HexCoordinates) =>
  new Set(
    net
      .getBoundaryCorners(
        board.getFootprint(
          board.getPlacedBuilding(tile)!.center,
          board.getFootprintRadius(
            board.getPlacedBuilding(tile)!.building.size,
          ),
        ),
      )
      .map((corner) => net.getRegion(net.getNodeId(corner))),
  );

test("a route across the river needs a bridge and is skipped without one", () => {
  expect(regionOf(west())).not.toEqual(regionOf(east()));
  const search = () => {
    const calculations = net.getDistanceFieldCalculations();
    const route = net.findEdgeRoute(west(), [east()]);
    return {
      route,
      searched: net.getDistanceFieldCalculations() > calculations,
    };
  };
  expect(search()).toEqual({ route: undefined, searched: false });

  board.placeBuilding(bank(), definitions.BuildingDefinition.Bridge, 16);
  expect(search()).toEqual({ route: undefined, searched: false }); // a site only

  board.placeBuilding(bank(), definitions.BuildingDefinition.Bridge, 0);
  const finished = search();
  expect(finished.route).toBeDefined();
  expect(finished.searched).toBe(true);

  expect(game.demolish(board.getPlacedBuilding(bank())!)).toBe(true);
  expect(search()).toEqual({ route: undefined, searched: false });
});

test("a route exists exactly when the regions match", () => {
  const tiles: HexCoordinates[] = [];
  for (let q = -6; q <= 6; q += 3) {
    for (let r = -4; r <= 4; r += 4) {
      tiles.push({ q: bank().q + q, r });
    }
  }
  const usable = tiles.filter(
    (tile) =>
      board.isOnBoard(tile) &&
      definitions.BuildingTypes[board.getBuilding(tile)!.type].category !==
        "WATER",
  );
  expect(usable.length).toBeGreaterThan(4);
  let split = 0;
  for (const a of usable) {
    for (const b of usable) {
      const shared = [...regionOf(a)].some((region) => regionOf(b).has(region));
      expect(net.findEdgeRoute(a, [b]) !== undefined).toBe(shared);
      if (!shared) {
        split++;
      }
    }
  }
  expect(split).toBeGreaterThan(0);
});
