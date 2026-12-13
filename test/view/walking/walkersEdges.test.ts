import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import type { Walker } from "../../../src/view/walking/walkers";

let board: typeof import("../../../src/engine/board");
let net: typeof import("../../../src/engine/edgeNetwork");
let settlers: typeof import("../../../src/view/walking/walkability") &
  typeof import("../../../src/view/walking/walkers");
let definitions: typeof import("../../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  net = await import("../../../src/engine/edgeNetwork");
  settlers = {
    ...(await import("../../../src/view/walking/walkability")),
    ...(await import("../../../src/view/walking/walkers")),
  };
  definitions = await import("../../../src/engine/gameDefinitions");
});

const START = { q: -8, r: 0 };
const GOAL = { q: -5, r: 0 };

function place(walker: Walker, tile: HexCoordinates) {
  walker.rest = tile;
  walker.x = settlers.tileX(tile);
  walker.z = settlers.tileZ(tile);
  walker.path = [];
  walker.step = 0;
}

function neighbors(tile: HexCoordinates): HexCoordinates[] {
  return settlers.DIRECTIONS.map(({ q, r }) => ({
    q: tile.q + q,
    r: tile.r + r,
  }));
}

// two houses with houses all around the first: the tile route has no way out
function wallInStart() {
  const house = definitions.BuildingDefinition.WoodenHouse;
  board.setBuilding(START, house);
  for (const tile of neighbors(START)) {
    board.setBuilding(tile, house);
  }
  board.setBuilding(GOAL, house);
}

function walkToWork(walker: Walker) {
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  const seen: string[] = [];
  for (let i = 0; i < 4000 && !walker.working; i++) {
    settlers.advanceWalker(walker, 0.1);
    seen.push(...settlers.drainEdges(walker));
  }
  return seen;
}

test("a settler walks between adjacent buildings and arrives", () => {
  wallInStart();
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  const seen = walkToWork(walker);
  expect(walker.blocked).toBe(false);
  expect(walker.working).toBe(true);
  expect(settlers.getStandingTile(walker)).toEqual(GOAL);
  expect(walker.x).toBe(settlers.tileX(GOAL));
  expect(walker.z).toBe(settlers.tileZ(GOAL));
  expect(seen.length).toBeGreaterThan(0);
});

test("the legs into and out of a tile go straight to and from a corner and are not reported", () => {
  wallInStart();
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  const path = [...walker.path];
  const first = path[0];
  const last = path[path.length - 1];
  const lastCorner = path[path.length - 2];
  // into the start corner and out of the goal corner: no edges
  expect(first.edge).toBeUndefined();
  expect(last.edge).toBeUndefined();
  expect(
    net
      .getTileCorners(START)
      .some((corner) => corner.x === first.x && corner.z === first.z),
  ).toBe(true);
  expect(
    net
      .getTileCorners(GOAL)
      .some((corner) => corner.x === lastCorner.x && corner.z === lastCorner.z),
  ).toBe(true);
  expect(last).toEqual({
    x: settlers.tileX(GOAL),
    z: settlers.tileZ(GOAL),
    edge: undefined,
  });
  // the first leg is a straight line from the settler to the corner
  settlers.advanceWalker(walker, 0.1);
  const fromX = settlers.tileX(START);
  const fromZ = settlers.tileZ(START);
  const cross =
    (first.x - fromX) * (walker.z - fromZ) -
    (first.z - fromZ) * (walker.x - fromX);
  expect(Math.abs(cross)).toBeLessThan(1e-9);
  // every edge in between is reported exactly once, in the order of the route
  const expected = path
    .filter(({ edge }) => edge)
    .map(({ edge }) => net.getEdgeKey(edge![0], edge![1]));
  expect(expected.length).toBe(path.length - 2);
  const seen = [...settlers.drainEdges(walker)];
  for (let i = 0; i < 4000 && !walker.working; i++) {
    settlers.advanceWalker(walker, 0.1);
    seen.push(...settlers.drainEdges(walker));
  }
  expect(seen).toEqual(expected);
  expect(settlers.drainEdges(walker)).toEqual([]);
});

test("an edge is reported once per traversal, also on the way back", () => {
  wallInStart();
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  const there = walkToWork(walker);
  settlers.clearTask(walker);
  settlers.startTask(walker, "home", [START]);
  settlers.planRoute(walker);
  const back: string[] = [];
  for (let i = 0; i < 4000 && !walker.working; i++) {
    settlers.advanceWalker(walker, 0.1);
    back.push(...settlers.drainEdges(walker));
  }
  expect(back.length).toBeGreaterThan(0);
  expect(new Set(there).size).toBe(there.length);
  expect(new Set(back).size).toBe(back.length);
});

test("a settler that is in the destination already walks to its center without edges", () => {
  const walker = settlers.createWalker(1, 3);
  place(walker, GOAL);
  walker.x += 0.3;
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  expect(walker.path).toEqual([
    { x: settlers.tileX(GOAL), z: settlers.tileZ(GOAL), edge: undefined },
  ]);
  expect(walkToWork(walker)).toEqual([]);
});

test("a settler without a route stands still and walks once the board changes", () => {
  const river = definitions.BuildingDefinition.River;
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  // two rings of water: every edge leaving the tile has water on both sides
  for (const tile of board.getFootprint(START, 2)) {
    if (tile.q !== START.q || tile.r !== START.r) {
      board.setBuilding(tile, river);
    }
  }
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  expect(walker.blocked).toBe(true);
  expect(walker.path).toEqual([]);
  const { x, z } = walker;
  for (let i = 0; i < 100; i++) {
    settlers.advanceWalker(walker, 0.1);
  }
  expect(walker).toMatchObject({ x, z, walking: false });
  // a gap in both rings
  board.setBuilding(
    { q: START.q + 1, r: START.r },
    definitions.BuildingDefinition.Forest,
  );
  board.setBuilding(
    { q: START.q + 2, r: START.r },
    definitions.BuildingDefinition.Forest,
  );
  settlers.replanRoute(walker);
  settlers.planRoute(walker);
  expect(walker.blocked).toBe(false);
  settlers.advanceWalker(walker, 1);
  expect(walker.walking).toBe(true);
});

test("a link between corners is no edge and is not reported", () => {
  const river = definitions.BuildingDefinition.River;
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  for (const tile of board.getFootprint(START, 2)) {
    if (tile.q !== START.q || tile.r !== START.r) {
      board.setBuilding(tile, river);
    }
  }
  net.addNetworkLink(net.getTileCorners(START)[0], net.getTileCorners(GOAL)[0]);
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  expect(walker.blocked).toBe(false);
  expect(walker.path).toHaveLength(3);
  expect(walker.path.every(({ edge }) => edge === undefined)).toBe(true);
  expect(settlers.isRouteBlocked(walker)).toBe(false);
});

test("a visit ends the route at its spot", () => {
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  const spot = { x: settlers.tileX(GOAL) + 0.2, z: settlers.tileZ(GOAL) };
  settlers.startVisit(walker, { site: "-5,0", ...spot, heading: 0 }, [GOAL]);
  settlers.planRoute(walker);
  expect(walker.path.at(-1)).toEqual({ ...spot, edge: undefined });
});

test("a walker off the board stands on the last tile it knew", () => {
  const walker = settlers.createWalker(1, 3);
  place(walker, START);
  walker.x = 1000;
  walker.z = 1000;
  expect(settlers.getStandingTile(walker)).toEqual(START);
});
