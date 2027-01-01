import { buildGeometry } from "./farmGeometry";
import { part, rotateY, type FarmPart } from "./farms";
import { getLaneShapes, LANE_OFFSET } from "./railLanes";
import {
  along,
  DECK_TOP,
  getEdgePoint,
  rails,
  type Point,
  type Segment,
} from "./track";

// Double track model (pure, not on the map yet): the rails follow the lanes of
// `railLanes.ts`, two parallel tracks on straight tiles and curves, a turning
// loop on an end tile, rails for every pair of neighbors on a tile with three
// neighbors. On tiles with four or more neighbors the rails end at a level
// gravel area in the middle. Stations have a platform with a green roof on
// each outer side of the tracks (one platform in the middle of the loop on an
// end tile), on a rail bridge timber decks. The deck of a bridge lies under
// both tracks, the girders on the outer sides.

// platforms, roofs and girders keep this distance from the center of a lane
export const MIN_CLEARANCE = 0.1;
const MAX_TRIANGLES = 1000;
// shorter and narrower platforms for tight curves and crowded junctions
const PLATFORM_SIZES = [
  { length: 0.3, width: 0.14 },
  { length: 0.2, width: 0.14 },
  { length: 0.12, width: 0.14 },
  { length: 0.2, width: 0.1 },
  { length: 0.12, width: 0.1 },
];
const PLATFORM_SHIFTS = [0, 0.03, 0.06, 0.1, 0.14]; // further from the lane
const PLATFORM_ARM_SPOTS = [0.62, 0.55, 0.7]; // distance from the center
const PLATFORM_SPOTS = [0, -1, 1, -2, 2]; // points along the lane
const PLATFORM_WIDTH = 0.14;
const PLATFORM_GAP = 0.15; // from the lane to the platform
const BRIDGE_PLATFORM_GAP = 0.2; // beyond the girder
const LOOP_PLATFORM = { length: 0.5, width: 0.2 };
const DECK_WIDTH = 0.3; // under one lane, the decks of two lanes overlap
const GIRDER_SIDE = 0.17;
const GIRDER_PIECE = 0.15;
const JUNCTION_NEIGHBORS = 4;
const ARM_END = 0.36; // the rails of a junction end here
const GRAVEL_RADIUS = 0.4;
const SLEEPER_HEIGHT = 0.02;
// the boxes of a segment stick out by 0.005, the girder beside it (the
// widest part) turns a slanted end further out
const END_TRIM = 0.01;
const WIDEST_BOX = GIRDER_SIDE + 0.02;

// coarser rails for tiles with many lanes: every step-th point of a lane and
// a larger distance between the sleepers
const LEVELS = [
  { step: 1, spacing: 0.14 },
  { step: 2, spacing: 0.18 },
  { step: 3, spacing: 0.24 },
  { step: 5, spacing: 0.3 },
  { step: 5, spacing: 0.5 },
  { step: 10, spacing: 0.8 },
  { step: 100, spacing: 1 },
];

// the corners, edge middles and center of the footprint of a part
export function getFootprint({
  x,
  z,
  width,
  depth,
  rotation,
}: FarmPart): Point[] {
  return [-0.5, 0, 0.5].flatMap((a) =>
    [-0.5, 0, 0.5].map((b) => {
      const turned = rotateY({ x: a * width, z: b * depth }, rotation);
      return { x: x + turned.x, z: z + turned.z };
    }),
  );
}

const INRADIUS = Math.sqrt(3) / 2;

// whether the footprint of a part lies inside the hex tile
function isInside(piece: FarmPart): boolean {
  return [0, 1, 2, 3, 4, 5].every((d) => {
    const edge = getEdgePoint(d);
    return getFootprint(piece).every(
      (p) => (p.x * edge.x + p.z * edge.z) / INRADIUS <= INRADIUS - 0.005,
    );
  });
}

function distanceToPath(p: Point, path: Point[]): number {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const start = path[i - 1];
    const dx = path[i].x - start.x;
    const dz = path[i].z - start.z;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p.x - start.x) * dx + (p.z - start.z) * dz) / (dx * dx + dz * dz),
      ),
    );
    nearest = Math.min(
      nearest,
      Math.hypot(p.x - start.x - t * dx, p.z - start.z - t * dz),
    );
  }
  return nearest;
}

// the distance of a part from the nearest of the paths
export function getClearance(piece: FarmPart, paths: Point[][]): number {
  return Math.min(
    ...getFootprint(piece).flatMap((p) =>
      paths.map((path) => distanceToPath(p, path)),
    ),
  );
}

const directionsOf = (mask: number) =>
  [0, 1, 2, 3, 4, 5].filter((i) => (mask & (1 << i)) !== 0);

const unit = (p: Point): Point => {
  const length = Math.hypot(p.x, p.z);
  return { x: p.x / length, z: p.z / length };
};

// every neighbor of a junction: the inbound track right of the way in, the
// outbound track on the other side, both ending at the gravel area
function getArms(mask: number): Point[][] {
  return directionsOf(mask).flatMap((direction) => {
    const edge = getEdgePoint(direction);
    const u = unit(edge);
    const at = (a: number, b: number) => ({
      x: a * u.x - b * u.z,
      z: a * u.z + b * u.x,
    });
    const inradius = Math.hypot(edge.x, edge.z);
    return [
      [at(inradius, LANE_OFFSET), at(ARM_END, LANE_OFFSET)],
      [at(ARM_END, -LANE_OFFSET), at(inradius, -LANE_OFFSET)],
    ];
  });
}

// the middle of the edge that the point lies on
const findEdge = (p: Point) =>
  [0, 1, 2, 3, 4, 5]
    .map(getEdgePoint)
    .find((e) => p.x * e.x + p.z * e.z >= e.x ** 2 + e.z ** 2 - 1e-9);

// every step-th point of a path; an end at the edge of the tile moves inwards
// so that the boxes of the segment stay inside the edge, also if the segment
// is slanted to it
function decimate(points: Point[], step: number): Point[] {
  const count = Math.max(1, Math.ceil((points.length - 1) / step));
  const sampled = Array.from(
    { length: count + 1 },
    (_, i) => points[Math.round((i * (points.length - 1)) / count)],
  );
  const last = count;
  const pull = (end: Point, next: Point) => {
    const edge = findEdge(end);
    if (!edge) {
      return end;
    }
    const length = Math.hypot(next.x - end.x, next.z - end.z);
    const inradius = Math.hypot(edge.x, edge.z);
    const inwards =
      ((next.x - end.x) * -edge.x + (next.z - end.z) * -edge.z) /
      (length * inradius);
    // the way along the path that moves the end away from the edge
    const trim =
      END_TRIM + WIDEST_BOX * Math.sqrt(Math.max(0, 1 - inwards ** 2));
    const move = Math.min(trim / inwards, length / 2);
    return {
      x: end.x + ((next.x - end.x) / length) * move,
      z: end.z + ((next.z - end.z) / length) * move,
    };
  };
  return sampled.map((p, i) =>
    i === 0 ? pull(p, sampled[1]) : i === last ? pull(p, sampled[last - 1]) : p,
  );
}

// a platform of the given size beside the point `origin`, `lateral` to the
// right of the direction `dir`
function platform(
  origin: Point,
  dir: Point,
  lateral: number,
  size: { length: number; width: number },
  posts: number[],
  bridge: boolean,
): FarmPart[] {
  const { length, width } = size;
  const segment: Segment = {
    mid: origin,
    dir,
    length,
    angle: Math.atan2(-dir.z, dir.x),
  };
  // `along` shifts to the left
  const on = (
    color: FarmPart["color"],
    v: number,
    y: number,
    box: [number, number, number],
    at = 0,
  ) => along(segment, color, -(lateral + v), y, box, at, "box");
  if (bridge) {
    return [
      on("plank", 0, DECK_TOP + 0.03, [length, 0.06, width]),
      // piles into the water
      ...[-1, 1].map((side) =>
        on("darkWood", 0, -0.05, [0.04, 0.2, 0.04], side * length * 0.4),
      ),
    ];
  }
  return [
    on("concrete", 0, 0.03, [length, 0.06, width]),
    ...posts.flatMap((v) =>
      [-1, 1].map((side) =>
        on("darkWood", v, 0.14, [0.03, 0.16, 0.03], side * length * 0.4),
      ),
    ),
    on("moss", 0, 0.24, [length + 0.04, 0.03, width + 0.06]),
    on("wood", -posts[0] / 2, 0.09, [0.12, 0.025, 0.04]),
  ];
}

const stations = new Map<number, FarmPart[]>();

// the parts of the station of a tile (platforms, roofs, decks), for hex size
// 1, built once per neighbor combination
export function getStationParts(mask: number, bridge: boolean): FarmPart[] {
  const key = mask * 2 + (bridge ? 1 : 0);
  let parts = stations.get(key);
  if (!parts) {
    parts = buildStationParts(mask, bridge);
    stations.set(key, parts);
  }
  return parts;
}

function buildStationParts(mask: number, bridge: boolean): FarmPart[] {
  const gap = bridge ? BRIDGE_PLATFORM_GAP : PLATFORM_GAP;
  const lateral = gap + PLATFORM_WIDTH / 2;
  const count = directionsOf(mask).length;
  if (count === 1) {
    // one platform in the middle of the turning loop
    return platform(
      { x: 0, z: 0 },
      unit(getEdgePoint(directionsOf(mask)[0])),
      0,
      LOOP_PLATFORM,
      [-LOOP_PLATFORM.width * 0.3, LOOP_PLATFORM.width * 0.3],
      bridge,
    );
  }
  const shapes = getLaneShapes(mask).map(({ points }) => points);
  // the platform that keeps the most distance from the lanes, at most
  // MIN_CLEARANCE counts
  const score = (parts: FarmPart[]) =>
    Math.min(
      MIN_CLEARANCE,
      ...parts.map((p) => (isInside(p) ? getClearance(p, shapes) : -1)),
    );
  const best = (candidates: (() => FarmPart[])[]) =>
    pick(candidates, score, MIN_CLEARANCE);
  if (count > 2) {
    // beside the two tracks of an arm, the arm with the most room first; a
    // platform that cannot keep its distance is left out
    const crowd = (d: number) =>
      [1, 5].filter((n) => (mask & (1 << (d + n) % 6)) !== 0).length;
    const arms = directionsOf(mask)
      .sort((a, b) => crowd(a) - crowd(b))
      .map((d) => () => {
        const u = unit(getEdgePoint(d));
        return [-1, 1].map((side) =>
          best(
            PLATFORM_SHIFTS.flatMap((extra) =>
              PLATFORM_ARM_SPOTS.flatMap((rho) =>
                PLATFORM_SIZES.map(
                  (size) => () =>
                    platform(
                      { x: u.x * rho, z: u.z * rho },
                      u,
                      side * (LANE_OFFSET + lateral + extra),
                      size,
                      [side * size.width * 0.3],
                      bridge,
                    ),
                ),
              ),
            ),
          ),
        );
      });
    // a side that keeps its distance counts 1, others less
    const armScore = (sides: FarmPart[][]) =>
      sides.reduce((sum, parts) => sum + score(parts) / MIN_CLEARANCE, 0);
    return pick(arms, armScore, 2)
      .filter((parts) => score(parts) >= MIN_CLEARANCE)
      .flat();
  }
  // beside the middle of every lane, on its right; in a tight curve the
  // platform gets shorter or moves along the lane until it keeps its distance
  return shapes.flatMap((points) => {
    const middle = (points.length - 1) / 2;
    return best(
      PLATFORM_SHIFTS.flatMap((extra) =>
        PLATFORM_SPOTS.flatMap((shift) =>
          PLATFORM_SIZES.map((size) => () => {
            const i = Math.max(1, Math.min(points.length - 2, middle + shift));
            const before = points[i - 1];
            const after = points[i + 1];
            return platform(
              points[i],
              unit({ x: after.x - before.x, z: after.z - before.z }),
              lateral + extra,
              size,
              [size.width * 0.3],
              bridge,
            );
          }),
        ),
      ),
    );
  });
}

// the first candidate that scores at least `enough`, else the best one
function pick<T>(
  candidates: (() => T)[],
  score: (candidate: T) => number,
  enough: number,
): T {
  let top = candidates[0]();
  let topScore = score(top);
  for (const make of candidates.slice(1)) {
    if (topScore >= enough) {
      break;
    }
    const candidate = make();
    const candidateScore = score(candidate);
    if (candidateScore > topScore) {
      top = candidate;
      topScore = candidateScore;
    }
  }
  return top;
}

const countTriangles = (parts: FarmPart[]) =>
  buildGeometry(parts).indices.length / 3;

// Parts of a tile with double tracks relative to its center, for a hex of side
// hexSize (designed for 1). Pure and deterministic.
export function getDoubleTrackLayout(
  hexSize: number,
  mask: number,
  isStation: boolean,
  isBridge: boolean,
): FarmPart[] {
  const lanes = getLaneShapes(mask).map(({ points }) => points);
  const junction = directionsOf(mask).length >= JUNCTION_NEIGHBORS;
  const drawn = junction ? getArms(mask) : lanes;
  const lift = isBridge ? DECK_TOP : 0;
  const fixed = [
    ...(junction
      ? [
          ...(isBridge
            ? [
                part(
                  "cylinder",
                  "plank",
                  [0, DECK_TOP - 0.02, 0],
                  [GRAVEL_RADIUS * 2, 0.04, GRAVEL_RADIUS * 2],
                ),
              ]
            : []),
          part(
            "cylinder",
            "gravel",
            [0, lift + SLEEPER_HEIGHT / 2, 0],
            [GRAVEL_RADIUS * 2, SLEEPER_HEIGHT, GRAVEL_RADIUS * 2],
          ),
        ]
      : []),
    ...(isStation ? getStationParts(mask, isBridge) : []),
  ];
  let parts: FarmPart[] = [];
  for (const { step, spacing } of LEVELS) {
    const paths = drawn.map((path) => decimate(path, step));
    parts = [
      ...paths.flatMap((path) => rails(path, lift, spacing)),
      ...(isBridge ? paths.flatMap((path) => bridgeParts(path, lanes)) : []),
      ...fixed,
    ];
    if (countTriangles(parts) <= MAX_TRIANGLES) {
      break;
    }
  }
  return parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}

// timber deck under a track and a girder on its right, left out where another
// lane is too close
function bridgeParts(path: Point[], lanes: Point[][]): FarmPart[] {
  return path.slice(1).flatMap((end, i) => {
    const start = path[i];
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    const dir = {
      x: (end.x - start.x) / length,
      z: (end.z - start.z) / length,
    };
    const segment: Segment = {
      mid: { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 },
      dir,
      length,
      angle: Math.atan2(-dir.z, dir.x),
    };
    // the girder in short pieces, so that a lane that comes close takes away
    // only a piece
    const pieces = Math.ceil(length / GIRDER_PIECE);
    const girders = Array.from({ length: pieces }, (_, j) =>
      along(
        segment,
        "steel",
        -GIRDER_SIDE,
        DECK_TOP + 0.02,
        [length / pieces, 0.1, 0.03],
        ((j + 0.5) / pieces - 0.5) * length,
        "openBox",
      ),
    ).filter((girder) => getClearance(girder, lanes) >= MIN_CLEARANCE);
    return [
      along(
        segment,
        "plank",
        0,
        DECK_TOP - 0.02,
        [0, 0.04, DECK_WIDTH],
        0,
        "openBox",
      ),
      ...girders,
    ];
  });
}
