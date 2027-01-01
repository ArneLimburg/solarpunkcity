import { getPlacedBuildings, type HexCoordinates } from "../../engine/board";
import { hexToPixel, tileKey } from "../../engine/hexGeometry";
import { getRailNetworks, RAIL_DIRECTIONS } from "../../engine/railNetwork";
import { part, type FarmPart } from "./farms";

// Track geometry (pure): the center lines and the rails of a narrow electric
// railway on timber sleepers with green between the rails, the parts that
// `doubleTrack.ts` builds on. The center lines run from the middle of the tile
// to every connected neighbor, a tile with two neighbors bends smoothly, a tile
// without neighbors shows a straight piece.

export type Point = { x: number; z: number };

export type TrackShape = {
  tile: HexCoordinates;
  // bit i is set if the neighbor in RAIL_DIRECTIONS[i] has a track
  mask: number;
  station: boolean;
  bridge: boolean;
};

// the middle of an edge, seen from the center of a hex of side 1
const INRADIUS = Math.sqrt(3) / 2;
const GAUGE = 0.1; // distance between the rails
const RAIL_WIDTH = 0.025;
const RAIL_HEIGHT = 0.03;
const SLEEPER_SPACING = 0.14;
const SLEEPER_LENGTH = 0.18;
const SLEEPER_HEIGHT = 0.02;
const CURVE_SEGMENTS = 5;
// the deck of a rail bridge lifts the rails
export const DECK_TOP = 0.02;

// the middle of the edge to the neighbor in the direction, relative to the
// tile center; the track of the neighbor starts at the same point
export function getEdgePoint(direction: number): Point {
  const { q, r } = RAIL_DIRECTIONS[direction];
  const { x, z } = hexToPixel(q, r);
  const length = Math.hypot(x, z);
  return { x: (x / length) * INRADIUS, z: (z / length) * INRADIUS };
}

const directionsOf = (mask: number) =>
  RAIL_DIRECTIONS.map((_, i) => i).filter((i) => (mask & (1 << i)) !== 0);

// The center lines of the tracks of a tile as polylines, each starting at the
// middle of an edge. Two neighbors are joined by a curve that leaves both
// edges at a right angle, three or more by one straight arm each; a dead end
// continues a bit past the center, a tile without neighbors is a straight
// piece from edge to edge.
export function getTrackPaths(mask: number): Point[][] {
  const directions = directionsOf(mask);
  if (directions.length === 0) {
    return [[getEdgePoint(0), getEdgePoint(3)]];
  }
  if (directions.length === 1) {
    const edge = getEdgePoint(directions[0]);
    return [[edge, { x: -edge.x / 2, z: -edge.z / 2 }]];
  }
  if (directions.length === 2) {
    const [a, b] = directions.map(getEdgePoint);
    const steps = a.x + b.x === 0 && a.z + b.z === 0 ? 2 : CURVE_SEGMENTS;
    // quadratic curve with the tile center as control point
    return [
      Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return {
          x: (1 - t) ** 2 * a.x + t ** 2 * b.x,
          z: (1 - t) ** 2 * a.z + t ** 2 * b.z,
        };
      }),
    ];
  }
  return directions.map((d) => [getEdgePoint(d), { x: 0, z: 0 }]);
}

export type Segment = {
  mid: Point;
  dir: Point;
  length: number;
  angle: number;
};

export function segmentsOf(path: Point[]): Segment[] {
  return path.slice(1).map((end, i) => {
    const start = path[i];
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    const dir = {
      x: (end.x - start.x) / length,
      z: (end.z - start.z) / length,
    };
    return {
      mid: { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 },
      dir,
      length,
      // part rotation that turns local X onto the direction
      angle: Math.atan2(-dir.z, dir.x),
    };
  });
}

// a box along a segment, shifted sideways by `side` and along it by `along`
export function along(
  segment: Segment,
  color: FarmPart["color"],
  side: number,
  y: number,
  size: [number, number, number], // length (null: whole segment), height, width
  at = 0,
  shape: FarmPart["shape"] = "openBox",
): FarmPart {
  const { mid, dir, angle } = segment;
  return part(
    shape,
    color,
    [mid.x + dir.x * at - dir.z * side, y, mid.z + dir.z * at + dir.x * side],
    [size[0] || segment.length + 0.01, size[1], size[2]],
    angle,
  );
}

export function rails(
  path: Point[],
  lift: number,
  spacing = SLEEPER_SPACING,
): FarmPart[] {
  const segments = segmentsOf(path);
  return segments.flatMap((segment) => {
    const count = Math.max(1, Math.round(segment.length / spacing));
    const sleepers = Array.from({ length: count }, (_, i) =>
      along(
        segment,
        "darkWood",
        0,
        lift + SLEEPER_HEIGHT / 2,
        [0.035, SLEEPER_HEIGHT, SLEEPER_LENGTH],
        ((i + 0.5) / count - 0.5) * segment.length,
      ),
    );
    return [
      ...sleepers,
      // green between the rails
      along(segment, "moss", 0, lift + SLEEPER_HEIGHT * 0.65, [
        0,
        SLEEPER_HEIGHT * 1.3,
        GAUGE - RAIL_WIDTH,
      ]),
      ...[-1, 1].map((side) =>
        along(
          segment,
          "steel",
          (side * GAUGE) / 2,
          lift + SLEEPER_HEIGHT + RAIL_HEIGHT / 2,
          [0, RAIL_HEIGHT, RAIL_WIDTH],
        ),
      ),
    ];
  });
}

// the shape of every finished track tile (rail bridges included): the
// neighbors it connects to and whether it carries a station
export function getTrackShapes(): TrackShape[] {
  const bridges = new Set(
    getPlacedBuildings()
      .filter(({ building }) => building.type === "RailBridge")
      .map(({ center }) => tileKey(center)),
  );
  const tracks = new Set(
    getPlacedBuildings()
      .filter(
        ({ building }) =>
          building.type === "Track" || building.type === "RailBridge",
      )
      .map(({ center }) => tileKey(center)),
  );
  return getRailNetworks().flatMap(({ tiles }) =>
    tiles.map(({ tile, station: isStation }) => ({
      tile,
      mask: RAIL_DIRECTIONS.reduce(
        (sum, { q, r }, i) =>
          tracks.has(tileKey({ q: tile.q + q, r: tile.r + r }))
            ? sum | (1 << i)
            : sum,
        0,
      ),
      station: isStation && !bridges.has(tileKey(tile)),
      bridge: bridges.has(tileKey(tile)),
    })),
  );
}
