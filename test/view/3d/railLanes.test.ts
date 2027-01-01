import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";

let board: typeof import("../../../src/engine/board");
let rail: typeof import("../../../src/engine/railNetwork");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let lanes: typeof import("../../../src/view/3d/railLanes");
let track: typeof import("../../../src/view/3d/track");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  rail = await import("../../../src/engine/railNetwork");
  definitions = await import("../../../src/engine/gameDefinitions");
  lanes = await import("../../../src/view/3d/railLanes");
  track = await import("../../../src/view/3d/track");
});

type Point = { x: number; z: number };

const at = (q: number, r: number): HexCoordinates => ({ q, r });
const neighbor = (tile: HexCoordinates, direction: number) => ({
  q: tile.q + rail.RAIL_DIRECTIONS[direction].q,
  r: tile.r + rail.RAIL_DIRECTIONS[direction].r,
});

function lay(tiles: HexCoordinates[]) {
  for (const tile of tiles) {
    board.placeBuilding(tile, definitions.BuildingDefinition.Track, 0);
  }
}

// a center tile with a track on the neighbors in the given directions
function star(center: HexCoordinates, directions: number[]) {
  lay([center, ...directions.map((d) => neighbor(center, d))]);
}

// a straight row of tiles going east
const row = (q: number, r: number, count: number) =>
  Array.from({ length: count }, (_, i) => at(q + i, r));

function laneOf(tile: HexCoordinates, from: number, to: number) {
  const lane = lanes
    .getLanesOfTile(tile)
    .find((l) => l.from === from && l.to === to);
  expect(lane).toBeDefined();
  return lane!;
}

const unit = (from: Point, to: Point) => {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
};

function distanceToPolyline(p: Point, polyline: Point[]) {
  return Math.min(
    ...polyline.slice(1).map((b, i) => {
      const a = polyline[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz),
        ),
      );
      return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
    }),
  );
}

test("a straight tile has one lane per direction, 0.13 to the right", () => {
  const center = at(-25, 10);
  lay(row(-26, 10, 3));
  expect(lanes.getLanesOfTile(center)).toHaveLength(2);
  // east is +x, the right side of it is -z
  const east = laneOf(center, 3, 0);
  expect(east.loop).toBe(false);
  for (const p of east.points) {
    expect(p.z).toBeCloseTo(-0.13);
  }
  expect(east.points[0].x).toBeCloseTo(-Math.sqrt(3) / 2);
  expect(east.points[east.points.length - 1].x).toBeCloseTo(Math.sqrt(3) / 2);
  expect(east.length).toBeCloseTo(Math.sqrt(3));
  expect(east.stop.x).toBeCloseTo(0);
  expect(east.stop.z).toBeCloseTo(-0.13);
  const west = laneOf(center, 0, 3);
  for (const p of west.points) {
    expect(p.z).toBeCloseTo(0.13);
  }
  expect(west.stop.z).toBeCloseTo(0.13);
});

test.each([
  ["a gentle curve", [0, 2]],
  ["a sharp curve", [0, 1]],
])("%s has a lane per direction along the track", (_, directions) => {
  const center = at(-25, 10);
  star(center, directions);
  const [a, b] = directions;
  expect(lanes.getLanesOfTile(center)).toHaveLength(2);
  const forward = laneOf(center, a, b);
  const edgeA = track.getEdgePoint(a);
  const edgeB = track.getEdgePoint(b);
  // starts beside the edge, at a right angle to it, right of the way
  const first = forward.points[0];
  expect(Math.hypot(first.x - edgeA.x, first.z - edgeA.z)).toBeCloseTo(0.13);
  const start = unit(first, forward.points[1]);
  expect(start.x * -edgeA.z + start.z * edgeA.x).toBeCloseTo(0, 1);
  expect(start.x * edgeA.x + start.z * edgeA.z).toBeLessThan(0);
  const last = forward.points[forward.points.length - 1];
  expect(Math.hypot(last.x - edgeB.x, last.z - edgeB.z)).toBeCloseTo(0.13);
  // the lane follows the center line of getTrackPaths
  const path = track.getTrackPaths((1 << a) | (1 << b))[0];
  expect(path[0]).toEqual(edgeA);
  for (const p of forward.points) {
    expect(distanceToPolyline(p, path)).toBeGreaterThan(0.1);
    // the lane is a polyline, so a little off the exact offset curve
    expect(distanceToPolyline(p, path)).toBeLessThan(0.15);
  }
  expect(laneOf(center, b, a).points[0].x).not.toBeCloseTo(first.x);
});

test("a branch has a lane for every ordered pair of different neighbors", () => {
  const center = at(-25, 10);
  star(center, [0, 2, 3]);
  const pairs = lanes
    .getLanesOfTile(center)
    .map(({ from, to }) => `${from}>${to}`)
    .sort();
  expect(pairs).toEqual(["0>2", "0>3", "2>0", "2>3", "3>0", "3>2"]);
  expect(lanes.getLanesOfTile(center).every((l) => !l.loop)).toBe(true);
});

test("the end of a track has one lane with a turning loop", () => {
  const tiles = row(-26, 10, 3);
  lay(tiles);
  const end = tiles[2];
  const [lane, ...others] = lanes.getLanesOfTile(end);
  expect(others).toEqual([]);
  expect(lane).toMatchObject({ loop: true, from: 3, to: 3 });
  // in and out through the same edge, on the two lanes
  const edge = track.getEdgePoint(3);
  const first = lane.points[0];
  const last = lane.points[lane.points.length - 1];
  expect(first.x).toBeCloseTo(edge.x);
  expect(last.x).toBeCloseTo(edge.x);
  expect(first.z).toBeCloseTo(-last.z);
  // the way in heads east to the center on the right lane (-z), straight
  expect(first.z).toBeCloseTo(-0.13);
  expect(Math.abs(unit(first, lane.points[1]).z)).toBeLessThan(0.2);
  expect(unit(first, lane.points[1]).x).toBeGreaterThan(0);
  expect(unit(lane.points[lane.points.length - 2], last).x).toBeLessThan(0);
  // the loop runs around the center with a radius of about 0.45
  const radii = lane.points.map((p) => Math.hypot(p.x, p.z));
  expect(Math.min(...lane.points.map((p) => p.z))).toBeCloseTo(-0.45);
  expect(Math.max(...lane.points.map((p) => p.z))).toBeCloseTo(0.45);
  expect(Math.max(...lane.points.map((p) => p.x))).toBeCloseTo(0.45);
  expect(Math.min(...radii)).toBeGreaterThan(0.12);
  expect(lane.stop.x).toBeCloseTo(0.45);
  expect(lane.stop.z).toBeCloseTo(0);
});

test("a single tile has no lanes", () => {
  lay([at(-25, 10)]);
  expect(lanes.getLanesOfTile(at(-25, 10))).toEqual([]);
  expect(lanes.getRailLanes().lanes).toEqual([]);
});

// straight tiles, both kinds of curves, a branch and an end in one go
function layEverything() {
  lay(row(-30, 10, 5));
  star(at(-20, 16), [0, 1]);
  star(at(-12, 16), [0, 2]);
  star(at(-30, 14), [0, 3, 5]);
  // a ring of six tiles around (-22, 10)
  lay(
    [at(1, 0), at(1, -1), at(0, -1), at(-1, 0), at(-1, 1), at(0, 1)].map(
      ({ q, r }) => at(-22 + q, 10 + r),
    ),
  );
}

test("lanes of opposite directions are at least 0.24 apart", () => {
  layEverything();
  let checked = 0;
  for (const lane of lanes.getRailLanes().lanes) {
    const back = lanes
      .getLanesOfTile(lane.tile)
      .find((l) => l.from === lane.to && l.to === lane.from);
    if (lane.loop || lane.from > lane.to || !back) {
      continue;
    }
    // only tiles with two neighbors: curves and straight pieces
    if (lanes.getLanesOfTile(lane.tile).length !== 2) {
      continue;
    }
    checked++;
    for (const p of lane.points) {
      expect(distanceToPolyline(p, back.points)).toBeGreaterThanOrEqual(0.24);
    }
    for (const p of back.points) {
      expect(distanceToPolyline(p, lane.points)).toBeGreaterThanOrEqual(0.24);
    }
  }
  expect(checked).toBeGreaterThanOrEqual(8);
});

test("neighboring lanes join in position and direction", () => {
  layEverything();
  const { lanes: all, next } = lanes.getRailLanes();
  expect(all.length).toBeGreaterThan(30);
  const world = (tile: HexCoordinates, p: Point) => ({
    x: p.x + Math.sqrt(3) * (tile.q + tile.r / 2),
    z: p.z + 1.5 * tile.r,
  });
  for (const lane of all) {
    const followers = next.get(lane.key)!;
    expect(followers.length).toBeGreaterThan(0);
    const end = world(lane.tile, lane.points[lane.points.length - 1]);
    const before = unit(
      lane.points[lane.points.length - 2],
      lane.points[lane.points.length - 1],
    );
    for (const follower of followers) {
      expect(follower.from).toBe((lane.to + 3) % 6);
      const start = world(follower.tile, follower.points[0]);
      expect(start.x).toBeCloseTo(end.x);
      expect(start.z).toBeCloseTo(end.z);
      const after = unit(follower.points[0], follower.points[1]);
      expect(before.x * after.x + before.z * after.z).toBeGreaterThan(0.95);
    }
  }
});

test("the lanes are cached until the board changes", () => {
  lay(row(-30, 10, 3));
  const first = lanes.getRailLanes();
  expect(lanes.getRailLanes()).toBe(first);
  lay([at(-27, 10)]);
  expect(lanes.getRailLanes()).not.toBe(first);
  expect(lanes.getRailLanes().lanes).toHaveLength(first.lanes.length + 2);
});

test("on a line the route behind a station leads through the loop at the end", () => {
  const tiles = row(-30, 10, 13);
  lay(tiles);
  expect(rail.isStation(tiles[0])).toBe(true);
  expect(rail.isStation(tiles[6])).toBe(true);
  expect(rail.isStation(tiles[12])).toBe(true);
  // at the middle station, heading east (away from the station behind it)
  const route = lanes.findLaneRoute(laneOf(tiles[6], 3, 0), tiles[0])!;
  expect(route).toHaveLength(19);
  expect(route[0]).toBe(laneOf(tiles[6], 3, 0));
  expect(route.map(({ tile }) => tile)).toEqual([
    ...tiles.slice(6),
    ...tiles.slice(0, 12).reverse(),
  ]);
  expect(route.filter(({ loop }) => loop).map(({ tile }) => tile)).toEqual([
    tiles[12],
    tiles[0],
  ]);
  expect(route[6].loop).toBe(true);
  // it passes the middle station again on the other lane
  expect(route[12]).toBe(laneOf(tiles[6], 0, 3));
  // a lane that already stands on the station is the whole route
  expect(lanes.findLaneRoute(laneOf(tiles[6], 3, 0), tiles[6])).toEqual([
    laneOf(tiles[6], 3, 0),
  ]);
});

test("on a branch the route never turns back", () => {
  const center = at(-25, 10);
  // three arms that do not touch each other
  star(center, [0, 2, 4]);
  const east = neighbor(center, 0);
  const north = neighbor(center, 2);
  const southWest = neighbor(center, 4);
  // from the east end to the north arm: in, across, out
  const across = lanes.findLaneRoute(laneOf(east, 3, 3), north)!;
  expect(across).toEqual([
    laneOf(east, 3, 3),
    laneOf(center, 0, 2),
    laneOf(north, 5, 5),
  ]);
  // heading to the east arm the train has to turn in the loop there
  const back = lanes.findLaneRoute(laneOf(center, 2, 0), southWest)!;
  expect(back).toEqual([
    laneOf(center, 2, 0),
    laneOf(east, 3, 3),
    laneOf(center, 0, 4),
    laneOf(southWest, 1, 1),
  ]);
});

test("on a ring without ends the route goes around in the direction of travel", () => {
  const center = at(-22, 10);
  const ring = [at(1, 0), at(1, -1), at(0, -1), at(-1, 0), at(-1, 1), at(0, 1)];
  const tiles = ring.map(({ q, r }) => at(center.q + q, center.r + r));
  lay(tiles);
  expect(lanes.getRailLanes().lanes).toHaveLength(12);
  // from (1, 0) to (1, -1): the way on to the next tile of the ring
  const start = lanes.getLanesOfTile(tiles[0]).find((l) => l.to === 2)!;
  const forward = lanes.findLaneRoute(start, tiles[1])!;
  expect(forward.map(({ tile }) => tile)).toEqual([tiles[0], tiles[1]]);
  // the neighbor behind it takes the whole ring, as there is no reversing
  const around = lanes.findLaneRoute(start, tiles[5])!;
  expect(around.map(({ tile }) => tile)).toEqual([...tiles.slice(0, 6)]);
  expect(around.every(({ loop }) => !loop)).toBe(true);
});

test("there is no route to a tile without lanes, in another network or from a stale lane", () => {
  const tiles = row(-30, 10, 3);
  lay(tiles);
  const other = row(-30, 14, 3);
  lay(other);
  const start = laneOf(tiles[1], 3, 0);
  expect(lanes.findLaneRoute(start, other[1])).toBeUndefined();
  expect(lanes.findLaneRoute(start, at(-20, 0))).toBeUndefined();
  board.clearTile(tiles[1]);
  expect(lanes.findLaneRoute(start, tiles[0])).toBeUndefined();
});
