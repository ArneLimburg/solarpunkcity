import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let net: typeof import("../../src/engine/edgeNetwork");
let definitions: typeof import("../../src/engine/gameDefinitions");
let walkability: typeof import("../../src/view/walking/walkability");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  net = await import("../../src/engine/edgeNetwork");
  definitions = await import("../../src/engine/gameDefinitions");
  walkability = await import("../../src/view/walking/walkability");
});

const house = () => definitions.BuildingDefinition.WoodenHouse;
const river = () => definitions.BuildingDefinition.River;
const same = (a: HexCoordinates, b: HexCoordinates) =>
  a.q === b.q && a.r === b.r;

// the two tiles two consecutive corners of a route have in common
function sharedTiles(
  a: import("../../src/engine/edgeNetwork").NetworkNode,
  b: import("../../src/engine/edgeNetwork").NetworkNode,
) {
  return a.tiles.filter((tile) => b.tiles.some((other) => same(tile, other)));
}

function expectWalkableRoute(
  route: import("../../src/engine/edgeNetwork").NetworkNode[],
) {
  for (let i = 1; i < route.length; i++) {
    const shared = sharedTiles(route[i - 1], route[i]);
    expect(shared).toHaveLength(2);
    const lands = shared.filter(
      (tile) =>
        board.isOnBoard(tile) &&
        definitions.BuildingTypes[board.getBuilding(tile)!.type].category !==
          "WATER",
    );
    expect(lands.length).toBeGreaterThan(0);
    expect(board.getPlacedBuilding(shared[0])).not.toBe(
      board.getPlacedBuilding(shared[1]),
    );
  }
}

test("an edge has one key whichever tile it is addressed from", () => {
  const a = { q: 2, r: -1 };
  const b = { q: 3, r: -1 };
  expect(net.getEdgeKey(a, b)).toBe(net.getEdgeKey(b, a));
  expect(net.getEdgeKey(a, b)).not.toBe(net.getEdgeKey(a, { q: 2, r: 0 }));
});

test("a corner has one key whichever of its three tiles it is addressed from", () => {
  const a = { q: 0, r: 0 };
  const b = { q: 1, r: 0 };
  const c = { q: 0, r: 1 };
  const key = net.getCornerKey(a, b, c);
  expect(net.getCornerKey(c, a, b)).toBe(key);
  expect(net.getCornerKey(b, c, a)).toBe(key);
  const corners = [a, b, c].map((tile) =>
    net.getTileCorners(tile).map((corner) => corner.key),
  );
  for (const keys of corners) {
    expect(keys).toContain(key);
    expect(new Set(keys).size).toBe(6);
  }
  expect(net.getCorner(a, b, c)).toBe(net.getCorner(c, b, a));
});

test("corners lie one HEX_SIZE from the tile center and from each other", () => {
  const center = net.getCenterNode({ q: 0, r: 0 });
  const corners = net.getTileCorners({ q: 0, r: 0 });
  for (let i = 0; i < 6; i++) {
    const next = corners[(i + 1) % 6];
    expect(
      Math.hypot(corners[i].x - center.x, corners[i].z - center.z),
    ).toBeCloseTo(1);
    expect(
      Math.hypot(corners[i].x - next.x, corners[i].z - next.z),
    ).toBeCloseTo(1);
  }
});

test("a route passes between two adjacent buildings", () => {
  const start = { q: -8, r: 0 };
  board.setBuilding(start, house());
  for (const direction of walkability.DIRECTIONS) {
    board.setBuilding(
      { q: start.q + direction.q, r: start.r + direction.r },
      house(),
    );
  }
  const destination = { q: -5, r: 0 };
  board.setBuilding(destination, house());
  const route = net.findEdgeRoute(start, [destination])!;
  expect(route.length).toBeGreaterThan(1);
  expectWalkableRoute(route);
  expect(route[0].tiles.some((tile) => same(tile, start))).toBe(true);
  expect(
    route[route.length - 1].tiles.some((tile) => same(tile, destination)),
  ).toBe(true);
});

test("the route is empty if start and destination overlap", () => {
  expect(net.findEdgeRoute({ q: -3, r: 0 }, [{ q: -3, r: 0 }])).toEqual([]);
});

test("no route uses an edge inside a multi-tile footprint", () => {
  const center = { q: -10, r: 6 };
  board.placeBuilding(center, definitions.BuildingDefinition.SportsField);
  const inside = { q: center.q + 1, r: center.r };
  expect(net.isEdgeWalkable(center, inside)).toBe(false);
  const route = net.findEdgeRoute(inside, [{ q: -10, r: 10 }])!;
  expectWalkableRoute(route);
  // the start is on the outer boundary of the footprint
  expect(
    route[0].tiles.some(
      (tile) => !board.getFootprint(center, 1).some((t) => same(t, tile)),
    ),
  ).toBe(true);
});

test("edges at the board border are walkable only next to land", () => {
  expect(net.isEdgeWalkable({ q: -30, r: 0 }, { q: -31, r: 0 })).toBe(true);
  expect(net.isEdgeWalkable({ q: -31, r: 0 }, { q: -32, r: 0 })).toBe(false);
  const top = board.getRiverCourse(board.GRID_RADIUS)[0];
  expect(net.isEdgeWalkable(top, { q: top.q, r: top.r - 1 })).toBe(false);
});

test("the river separates the banks", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  const bank = course.find((tile) => tile.r === 0)!;
  const west = { q: bank.q - 1, r: 0 };
  const east = { q: bank.q + 1, r: 0 };
  expect(net.isEdgeWalkable(west, bank)).toBe(true);
  expect(net.isEdgeWalkable(bank, course[31])).toBe(false);
  expect(net.findEdgeRoute(west, [east])).toBeUndefined();
  const distances = net.getNetworkDistances([west], 200);
  for (const corner of net.getTileCorners(east)) {
    expect(distances.has(corner.key)).toBe(false);
  }
});

test("getNetworkDistances returns the lengths in edges up to maxLength", () => {
  const tile = { q: -5, r: 0 };
  const distances = net.getNetworkDistances([tile], 2);
  const corners = net.getTileCorners(tile);
  for (const corner of corners) {
    expect(distances.get(corner.key)).toBe(0);
  }
  // 6 corners, then 6 at distance 1 and 12 at distance 2 around a single tile
  expect([...distances.values()].sort()).toEqual(
    [...Array(6).fill(0), ...Array(6).fill(1), ...Array(12).fill(2)].sort(),
  );
  expect(Math.max(...distances.values())).toBe(2);
  expect(net.getNetworkDistances([tile], 0).size).toBe(6);
});

test("an additional link is used by routes and distances", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  const bank = course.find((tile) => tile.r === 0)!;
  const west = { q: bank.q - 1, r: 0 };
  const east = { q: bank.q + 1, r: 0 };
  const from = net.getTileCorners(west)[0];
  const to = net.getTileCorners(east)[3];
  net.addNetworkLink(from, to);
  const route = net.findEdgeRoute(west, [east])!;
  expect(route.map((node) => node.key)).toEqual([from.key, to.key]);
  expect(net.getNetworkDistances([west], 1).get(to.key)).toBe(1);
  // a link to a tile center
  const center = net.getCenterNode(west);
  net.addNetworkLink(center, from);
  expect(net.getNetworkDistances([west], 2).get(center.key)).toBe(1);
  net.clearNetworkLinks();
  expect(net.findEdgeRoute(west, [east])).toBeUndefined();
});

function routeEdgeKeys(
  route: import("../../src/engine/edgeNetwork").NetworkNode[],
): string[] {
  return route.slice(1).map((node, i) => {
    const [a, b] = sharedTiles(route[i], node);
    return net.getEdgeKey(a, b);
  });
}

test("among equally short routes the one along preferred edges is chosen, never a longer one", () => {
  const start = { q: -8, r: 0 };
  const destination = { q: -5, r: 0 };
  board.setBuilding(start, house());
  board.setBuilding(destination, house());
  const plain = net.findEdgeRoute(start, [destination])!;
  // without a preference or with a flat one the result is today's route
  expect(net.findEdgeRoute(start, [destination], () => 0)).toEqual(plain);
  const plainKeys = new Set(routeEdgeKeys(plain));
  // an equally short route that avoids the plain one
  const other = net.findEdgeRoute(start, [destination], (edge) =>
    plainKeys.has(edge) ? 0 : 1,
  )!;
  expect(other.length).toBe(plain.length);
  expect(other.map((node) => node.key)).not.toEqual(
    plain.map((node) => node.key),
  );
  // preferring its edges chooses exactly that route
  const otherKeys = new Set(routeEdgeKeys(other));
  const chosen = net.findEdgeRoute(start, [destination], (edge) =>
    otherKeys.has(edge) ? 1 : 0,
  )!;
  expect(chosen.map((node) => node.key)).toEqual(other.map((node) => node.key));
  // a preferred route that is longer does not win against the shorter one
  const farther = net.findEdgeRoute(start, [{ q: -2, r: 0 }])!;
  expect(farther.length).toBeGreaterThan(plain.length);
  const fartherKeys = new Set(routeEdgeKeys(farther));
  const kept = net.findEdgeRoute(start, [destination], (edge) =>
    fartherKeys.has(edge) ? 1000 : 0,
  )!;
  expect(kept.length).toBe(plain.length);
});

test("a link has no edge and counts as 0 in the preference", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  const bank = course.find((tile) => tile.r === 0)!;
  const west = { q: bank.q - 1, r: 0 };
  const east = { q: bank.q + 1, r: 0 };
  const from = net.getTileCorners(west)[0];
  const to = net.getTileCorners(east)[3];
  net.addNetworkLink(from, to);
  const route = net.findEdgeRoute(west, [east], () => 5)!;
  expect(route.map((node) => node.key)).toEqual([from.key, to.key]);
  net.clearNetworkLinks();
});

test("the graph is rebuilt when the board changes", () => {
  const start = { q: -8, r: 0 };
  const destination = { q: -5, r: 0 };
  board.setBuilding(start, house());
  board.setBuilding(destination, house());
  const before = net.findEdgeRoute(start, [destination])!;
  expect(before.length).toBeGreaterThan(1);
  // walling the destination in with rivers leaves no way to reach it
  for (const direction of walkability.DIRECTIONS) {
    board.setBuilding(
      { q: destination.q + direction.q, r: destination.r + direction.r },
      river(),
    );
  }
  const after = net.findEdgeRoute(start, [destination]);
  expect(after).toBeUndefined();
});

test("the same request gives the same route twice", async () => {
  const start = { q: -8, r: 2 };
  const destination = [{ q: -3, r: -4 }];
  board.setBuilding(start, house());
  const first = net.findEdgeRoute(start, destination);
  expect(net.findEdgeRoute(start, destination)).toEqual(first);
  vi.resetModules();
  const board2 = await import("../../src/engine/board");
  const net2 = await import("../../src/engine/edgeNetwork");
  const def2 = await import("../../src/engine/gameDefinitions");
  board2.setBuilding(start, def2.BuildingDefinition.WoodenHouse);
  expect(net2.findEdgeRoute(start, destination)).toEqual(first);
});

test("building the graph and 1,000 searches take less than 1,000 ms", () => {
  const starts: HexCoordinates[] = [];
  for (let i = 0; i < 1000; i++) {
    const from = { q: -20 + (i % 10), r: -10 + Math.floor(i / 100) };
    board.setBuilding(from, house());
    starts.push(from);
  }
  const started = performance.now();
  for (const from of starts) {
    net.findEdgeRoute(from, [{ q: from.q + 3, r: from.r + 3 }]);
  }
  expect(performance.now() - started).toBeLessThan(1000);
});

// ---- a hydro power plant in the river ----

const riverMiddle = () =>
  board.getRiverCourse(board.GRID_RADIUS).find((tile) => tile.r === 0)!;
const riverWest = () => ({ q: riverMiddle().q - 1, r: 0 });
const riverEast = () => ({ q: riverMiddle().q + 1, r: 0 });

function placePlant(remainingLabor: number) {
  board.placeBuilding(
    riverMiddle(),
    definitions.BuildingDefinition.HydroPowerPlant,
    remainingLabor,
  );
}

const isWaterLike = (tile: HexCoordinates) =>
  board.isOnBoard(tile) &&
  (definitions.BuildingTypes[board.getBuilding(tile)!.type].category ===
    "WATER" ||
    ["HydroPowerPlant", "Bridge"].includes(board.getBuilding(tile)!.type));

function expectNoWaterEdgeWalkable() {
  for (const tile of board.getRiverCourse(board.GRID_RADIUS)) {
    for (const direction of walkability.DIRECTIONS) {
      const other = { q: tile.q + direction.q, r: tile.r + direction.r };
      if (isWaterLike(tile) && isWaterLike(other)) {
        expect(net.isEdgeWalkable(tile, other)).toBe(false);
      }
    }
  }
}

test.each([
  ["finished", 0],
  ["under construction", 10],
])("a %s hydro power plant is no crossing", (_name, labor) => {
  placePlant(labor);
  const plant = riverMiddle();
  expectNoWaterEdgeWalkable();
  expect(net.findEdgeRoute(riverWest(), [riverEast()])).toBeUndefined();
  for (const direction of walkability.DIRECTIONS) {
    const other = { q: plant.q + direction.q, r: plant.r + direction.r };
    expect(net.isEdgeWalkable(plant, other)).toBe(!isWaterLike(other));
  }
  // reachable from both banks
  expect(net.findEdgeRoute(riverWest(), [plant])).toBeDefined();
  expect(net.findEdgeRoute(riverEast(), [plant])).toBeDefined();
});

test("with a bridge elsewhere the route between the banks uses the bridge, not the plant", () => {
  placePlant(0);
  const site = board
    .getRiverCourse(board.GRID_RADIUS)
    .find((tile) => tile.r === -4 && net.isBridgeSite(tile))!;
  board.placeBuilding(site, definitions.BuildingDefinition.Bridge, 0);
  expectNoWaterEdgeWalkable();
  const route = net.findEdgeRoute({ q: site.q - 1, r: site.r }, [
    { q: site.q + 1, r: site.r },
  ])!;
  expect(route).toBeDefined();
  expect(route.some((node) => node.key === net.getCenterNode(site).key)).toBe(
    true,
  );
  const plant = riverMiddle();
  expect(
    route.every((node) => node.tiles.every((tile) => !same(tile, plant))),
  ).toBe(true);
});
