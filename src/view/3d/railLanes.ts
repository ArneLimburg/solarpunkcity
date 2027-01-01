import { getBoardVersion, type HexCoordinates } from "../../engine/board";
import { HEX_SIZE, tileKey } from "../../engine/hexGeometry";
import { RAIL_DIRECTIONS } from "../../engine/railNetwork";
import { getEdgePoint, getTrackShapes } from "./track";

// Lanes of the double tracks (pure): every track tile has two lanes, so that
// trains in opposite directions do not meet on the same rails. Trains drive
// on the right: seen from above, a lane lies LANE_OFFSET to the right of the
// center line in the direction of travel. A lane leads from one edge of a tile
// to another (`from` and `to` are indices of RAIL_DIRECTIONS); lanes of
// neighboring tiles join at the edges in position and direction.
//   - two neighbors: one lane per direction along the curve of the track
//   - three or more: one lane for every ordered pair of different neighbors
//   - one neighbor (end of a track): one lane that enters, turns in a loop
//     around the tile center and leaves through the same edge
//   - no neighbors: no lanes
// Points are relative to the tile center, for a hex of side HEX_SIZE. The
// cache follows the board version.

type Point = { x: number; z: number };

export const LANE_OFFSET = 0.13;
export const LOOP_RADIUS = 0.45;
const CURVE_STEPS = 10;
const APPROACH_STEPS = 6;
const ARC_STEPS = 12;

export type Lane = {
  key: string;
  tile: HexCoordinates;
  from: number;
  to: number;
  loop: boolean;
  points: Point[];
  length: number;
  // where a train stops: the middle of the lane, of the loop on a loop
  stop: Point;
};

export type RailLanes = {
  lanes: Lane[];
  // the lanes that continue a lane at the neighboring tile, by lane key
  next: Map<string, Lane[]>;
};

const opposite = (direction: number) => (direction + 3) % 6;

// quadratic curve from edge a to edge b with the tile center as control
// point, moved to the right of the direction of travel
function curvePoints(a: number, b: number): Point[] {
  const start = getEdgePoint(a);
  const end = getEdgePoint(b);
  const steps = a === opposite(b) ? 2 : CURVE_STEPS;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const s = 1 - t;
    const dx = -2 * s * start.x + 2 * t * end.x;
    const dz = -2 * s * start.z + 2 * t * end.z;
    const length = Math.hypot(dx, dz);
    return {
      x: s * s * start.x + t * t * end.x + (LANE_OFFSET * dz) / length,
      z: s * s * start.z + t * t * end.z - (LANE_OFFSET * dx) / length,
    };
  });
}

// in through the edge, half a circle of LOOP_RADIUS around the tile center,
// out through the same edge; `u` runs to the edge, `w` is right of the way in
function loopPoints(edge: number): Point[] {
  const point = getEdgePoint(edge);
  const inradius = Math.hypot(point.x, point.z);
  const u = { x: point.x / inradius, z: point.z / inradius };
  const w = { x: -u.z, z: u.x };
  const at = (a: number, b: number) => ({
    x: a * u.x + b * w.x,
    z: a * u.z + b * w.z,
  });
  // approach with a smooth shift from the lane to the circle
  const approach = Array.from({ length: APPROACH_STEPS + 1 }, (_, i) => {
    const t = i / APPROACH_STEPS;
    return {
      a: inradius * (1 - t),
      b: LANE_OFFSET + (LOOP_RADIUS - LANE_OFFSET) * (3 * t * t - 2 * t ** 3),
    };
  });
  const arc = Array.from({ length: ARC_STEPS - 1 }, (_, i) => {
    const phi = ((i + 1) / ARC_STEPS) * Math.PI;
    return { a: -LOOP_RADIUS * Math.sin(phi), b: LOOP_RADIUS * Math.cos(phi) };
  });
  const leave = [...approach].reverse().map(({ a, b }) => ({ a, b: -b }));
  return [...approach, ...arc, ...leave].map(({ a, b }) => at(a, b));
}

function getLength(points: Point[]): number {
  return points
    .slice(1)
    .reduce(
      (sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.z - points[i].z),
      0,
    );
}

const lanePoints = (from: number, to: number) =>
  from === to ? loopPoints(from) : curvePoints(from, to);

// the lane pairs (from, to) of a tile by its neighbor mask; a dead end pairs
// its only neighbor with itself
function getLanePairs(mask: number): number[][] {
  const directions = RAIL_DIRECTIONS.map((_, i) => i).filter(
    (i) => (mask & (1 << i)) !== 0,
  );
  return directions.length === 1
    ? [[directions[0], directions[0]]]
    : directions.flatMap((a) =>
        directions.filter((b) => b !== a).map((b) => [a, b]),
      );
}

// The center lines of the lanes of a tile for a hex of side 1, relative to the
// tile center; a tile without neighbors shows two straight lanes (the game
// itself has no lanes there).
export function getLaneShapes(
  mask: number,
): { from: number; to: number; loop: boolean; points: Point[] }[] {
  const pairs =
    mask === 0
      ? [
          [0, 3],
          [3, 0],
        ]
      : getLanePairs(mask);
  return pairs.map(([from, to]) => ({
    from,
    to,
    loop: from === to,
    points: lanePoints(from, to),
  }));
}

function createLane(tile: HexCoordinates, from: number, to: number): Lane {
  const loop = from === to;
  const unit = (p: Point) => ({ x: p.x * HEX_SIZE, z: p.z * HEX_SIZE });
  const points = lanePoints(from, to).map(unit);
  return {
    key: `${tileKey(tile)}:${from}>${to}`,
    tile: { q: tile.q, r: tile.r },
    from,
    to,
    loop,
    points,
    length: getLength(points),
    // every lane has an odd number of points, symmetric around the middle one
    stop: points[(points.length - 1) / 2],
  };
}

function computeLanes(): RailLanes {
  const lanes = getTrackShapes().flatMap(({ tile, mask }) => {
    // one lane per neighbor pair
    return getLanePairs(mask).map(([from, to]) => createLane(tile, from, to));
  });
  const byEntry = new Map<string, Lane[]>();
  for (const lane of lanes) {
    const key = `${tileKey(lane.tile)}:${lane.from}`;
    byEntry.set(key, [...(byEntry.get(key) ?? []), lane]);
  }
  const next = new Map(
    lanes.map((lane) => {
      const { q, r } = RAIL_DIRECTIONS[lane.to];
      const key = `${tileKey({ q: lane.tile.q + q, r: lane.tile.r + r })}:${opposite(lane.to)}`;
      return [lane.key, byEntry.get(key)!];
    }),
  );
  return { lanes, next };
}

let cacheVersion = -1;
let cache: RailLanes = { lanes: [], next: new Map() };

// the lanes of all finished tracks and rail bridges
export function getRailLanes(): RailLanes {
  const version = getBoardVersion();
  if (version !== cacheVersion) {
    cacheVersion = version;
    cache = computeLanes();
  }
  return cache;
}

export function getLanesOfTile(tile: HexCoordinates): Lane[] {
  return getRailLanes().lanes.filter(
    (lane) => lane.tile.q === tile.q && lane.tile.r === tile.r,
  );
}

// The lanes from `start` (included) to the first lane on the tile of a
// station, the shortest way along the lanes in their direction, never
// reversing; undefined if there is none.
export function findLaneRoute(
  start: Lane,
  station: HexCoordinates,
): Lane[] | undefined {
  const { lanes, next } = getRailLanes();
  const first = lanes.find(({ key }) => key === start.key);
  if (!first) {
    return undefined;
  }
  const target = tileKey(station);
  const before = new Map<string, Lane | undefined>([[first.key, undefined]]);
  const queue = [first];
  for (let i = 0; i < queue.length; i++) {
    const lane = queue[i];
    if (tileKey(lane.tile) === target) {
      const route: Lane[] = [];
      for (let l: Lane | undefined = lane; l; l = before.get(l.key)) {
        route.unshift(l);
      }
      return route;
    }
    for (const follower of next.get(lane.key)!) {
      if (!before.has(follower.key)) {
        before.set(follower.key, lane);
        queue.push(follower);
      }
    }
  }
  return undefined;
}
