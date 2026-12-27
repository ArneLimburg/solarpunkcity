import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let net: typeof import("../../src/engine/edgeNetwork");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  net = await import("../../src/engine/edgeNetwork");
  definitions = await import("../../src/engine/gameDefinitions");
});

type Node = import("../../src/engine/edgeNetwork").NetworkNode;

const house = () => definitions.BuildingDefinition.WoodenHouse;
const same = (a: HexCoordinates, b: HexCoordinates) =>
  a.q === b.q && a.r === b.r;

// an arbitrary but fixed preference per edge
const preference = (edgeKey: string) => {
  let hash = 7;
  for (const char of edgeKey) {
    hash = (hash * 31 + char.charCodeAt(0)) % 1009;
  }
  return hash % 4;
};

function edgeOf(a: Node, b: Node): string {
  const shared = a.tiles.filter((tile) => b.tiles.some((o) => same(tile, o)));
  return net.getEdgeKey(shared[0], shared[1]);
}

function routePreference(route: Node[]): number {
  let sum = 0;
  for (let i = 1; i < route.length; i++) {
    sum += preference(edgeOf(route[i - 1], route[i]));
  }
  return sum;
}

// the best preference sum among the shortest routes, by layers from the start
function bestPreference(start: HexCoordinates, destination: HexCoordinates) {
  const fromStart = net.getNetworkDistanceIds([start], 60);
  const toGoal = net.getNetworkDistanceIds([destination], 60);
  let shortest = Infinity;
  for (const [id, distance] of fromStart) {
    shortest = Math.min(shortest, distance + (toGoal.get(id) ?? Infinity));
  }
  const onPath = [...fromStart.keys()]
    .filter(
      (id) => fromStart.get(id)! + (toGoal.get(id) ?? Infinity) === shortest,
    )
    .sort((a, b) => fromStart.get(a)! - fromStart.get(b)!);
  const scores = new Map<number, number>();
  for (const id of onPath) {
    const node = net.getNodeById(id);
    let best = fromStart.get(id) === 0 ? 0 : -Infinity;
    for (const other of onPath) {
      const before = net.getNodeById(other);
      const shared = node.tiles.filter((tile) =>
        before.tiles.some((o) => same(tile, o)),
      );
      if (
        fromStart.get(other) === fromStart.get(id)! - 1 &&
        shared.length === 2 &&
        net.isEdgeWalkable(shared[0], shared[1])
      ) {
        best = Math.max(
          best,
          scores.get(other)! + preference(edgeOf(before, node)),
        );
      }
    }
    scores.set(id, best);
  }
  return {
    shortest,
    best: Math.max(
      ...onPath
        .filter((id) => toGoal.get(id) === 0)
        .map((id) => scores.get(id)!),
    ),
  };
}

test("routes keep the shortest length and the best preference sum", () => {
  const pairs: [HexCoordinates, HexCoordinates][] = [
    [
      { q: -8, r: 0 },
      { q: -3, r: 2 },
    ],
    [
      { q: -6, r: -2 },
      { q: -6, r: 3 },
    ],
    [
      { q: -2, r: 4 },
      { q: -9, r: 1 },
    ],
    [
      { q: -4, r: -4 },
      { q: -3, r: -3 },
    ],
    [
      { q: -7, r: 5 },
      { q: -1, r: -2 },
    ],
  ];
  for (const [start, destination] of pairs) {
    board.setBuilding(start, house());
    board.setBuilding(destination, house());
    const plain = net.findEdgeRoute(start, [destination])!;
    const preferred = net.findEdgeRoute(start, [destination], preference)!;
    const reference = bestPreference(start, destination);
    expect(plain.length - 1).toBe(reference.shortest);
    expect(preferred.length - 1).toBe(reference.shortest);
    expect(routePreference(preferred)).toBe(reference.best);
    expect(routePreference(plain)).toBeLessThanOrEqual(reference.best);
  }
});

test("100 settlers with one destination cause one distance calculation", () => {
  const destination = [{ q: -3, r: 2 }];
  board.setBuilding(destination[0], house());
  const starts: HexCoordinates[] = [];
  for (let i = 0; i < 100; i++) {
    const start = { q: -10 + (i % 10), r: -6 + Math.floor(i / 10) };
    if (same(start, destination[0])) {
      continue;
    }
    board.setBuilding(start, house());
    starts.push(start);
  }
  const before = net.getDistanceFieldCalculations();
  for (const start of starts) {
    expect(net.findEdgeRoute(start, destination)).toBeDefined();
  }
  expect(net.getDistanceFieldCalculations() - before).toBe(1);
  // a placed or demolished building causes a new calculation
  board.setBuilding({ q: 0, r: 5 }, house());
  net.findEdgeRoute(starts[0], destination);
  expect(net.getDistanceFieldCalculations() - before).toBe(2);
  board.setBuilding({ q: 0, r: 5 }, definitions.BuildingDefinition.Forest);
  net.findEdgeRoute(starts[0], destination);
  expect(net.getDistanceFieldCalculations() - before).toBe(3);
});

test("the 501st destination drops the least recently used one", () => {
  const start = { q: -10, r: 0 };
  board.setBuilding(start, house());
  const region = net.getRegion(net.getNodeId(net.getTileCorners(start)[0]));
  const destinations: HexCoordinates[] = [];
  for (let r = -30; r <= 30; r++) {
    for (
      let q = -30;
      q <= 30 && destinations.length <= net.MAX_STORED_FIELDS;
      q++
    ) {
      const tile = { q, r };
      if (
        board.isOnBoard(tile) &&
        !same(tile, start) &&
        net
          .getTileCorners(tile)
          .some((corner) => net.getRegion(net.getNodeId(corner)) === region)
      ) {
        destinations.push(tile);
      }
    }
  }
  const count = () => net.getDistanceFieldCalculations();
  for (const tile of destinations.slice(0, net.MAX_STORED_FIELDS)) {
    net.findEdgeRoute(start, [tile]);
  }
  // the first one is used again, so the second is the least recently used
  const stored = count();
  net.findEdgeRoute(start, [destinations[0]]);
  expect(count()).toBe(stored);
  net.findEdgeRoute(start, [destinations[net.MAX_STORED_FIELDS]]);
  expect(count()).toBe(stored + 1);
  net.findEdgeRoute(start, [destinations[0]]);
  expect(count()).toBe(stored + 1);
  net.findEdgeRoute(start, [destinations[1]]);
  expect(count()).toBe(stored + 2);
});
