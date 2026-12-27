import { HEX_SIZE, hexToPixel } from "../../engine/hexGeometry";
import type { Trail, TrailLevel } from "../walking/trails";
import {
  CORNER_RADIUS_FACTOR,
  CORNER_SEGMENTS,
  type Point,
} from "./hexCorners";

// Geometry of the wear trails (pure). A trail edge runs along the straight part of a hex edge
// (the edge minus the tangent length at both ends). Where two trail edges meet at a hex vertex,
// an arc follows the rounded corner of the tile that both edges border. An end of a straight
// piece without an arc of its own level gets a round cap.

export type Level = Exclude<TrailLevel, "none">;

export const LEVELS: readonly Level[] = ["narrow", "wide", "bikePath"];

// width of the strip per level
export const TRAIL_WIDTH: Record<Level, number> = {
  narrow: 0.08,
  wide: 0.18,
  bikePath: 0.25,
};
// height above TILE_TOP and depth bias per level: the higher level always wins where levels
// overlap (strictly increasing in LEVELS order)
export const TRAIL_LIFT: Record<Level, number> = {
  narrow: 0.004,
  wide: 0.006,
  bikePath: 0.008,
};
// constant depth bias (`zOffsetUnits`) per level, negative and strictly decreasing in LEVELS
// order; no slope-scaled bias, which would pull the path over what stands on it
export const TRAIL_Z_OFFSET_UNITS: Record<Level, number> = {
  narrow: -4,
  wide: -8,
  bikePath: -12,
};
// the center line of a bike path: width and height above the strip
export const CENTER_LINE_WIDTH = 0.02;
export const CENTER_LINE_LIFT = 0.002;
// height above TILE_TOP at which settlers stand: the center line of a bike path
export const SETTLER_LIFT = TRAIL_LIFT.bikePath + CENTER_LINE_LIFT;
// segments of the half disc of a cap
export const CAP_SEGMENTS = 6;

const DEGREE = Math.PI / 180;
// radius of the rounded tile corners and the length of the edge that they cut off at each end
export const CORNER_RADIUS = CORNER_RADIUS_FACTOR * HEX_SIZE;
export const TANGENT_LENGTH = CORNER_RADIUS / Math.tan(60 * DEGREE);

const RANK: Record<Level, number> = { narrow: 0, wide: 1, bikePath: 2 };

// a straight piece along an edge
export type TrailStraight = { start: Point; end: Point };
// an arc around the rounded corner of a tile: the points run from one straight part to the other
export type TrailArc = { center: Point; points: Point[] };
// a round end at a point; direction is the unit vector pointing away from the piece
export type TrailCap = { point: Point; direction: Point };

export type LevelGeometry = {
  straights: TrailStraight[];
  arcs: TrailArc[];
  caps: TrailCap[];
};

type EdgeInfo = {
  level: Level;
  // the keys of the two tiles that share the edge
  tiles: [string, string];
  // the two hex vertices at the ends of the edge
  vertices: [Point, Point];
};

const parseTile = (text: string) => {
  const [q, r] = text.split(",").map(Number);
  return hexToPixel(q, r);
};

function parseEdge(edge: string, level: Level): EdgeInfo {
  const tiles = edge.split("|") as [string, string];
  const [a, b] = tiles.map(parseTile);
  // the edge is perpendicular to the line between the two tile centers
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const half = HEX_SIZE / 2;
  const along = {
    x: (-(b.z - a.z) / length) * half,
    z: ((b.x - a.x) / length) * half,
  };
  const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  return {
    level,
    tiles,
    vertices: [
      { x: middle.x - along.x, z: middle.z - along.z },
      { x: middle.x + along.x, z: middle.z + along.z },
    ],
  };
}

const vertexKey = (point: Point) =>
  `${Math.round(point.x * 1000) + 0},${Math.round(point.z * 1000) + 0}`;

// the arc of the rounded corner of a tile at a hex vertex (same arc as in hexCorners.ts)
function getArc(tile: string, vertex: Point): TrailArc {
  const tileCenter = parseTile(tile);
  const angle = Math.atan2(vertex.z - tileCenter.z, vertex.x - tileCenter.x);
  // the arc center lies on the line from the tile center to the corner
  const distance = HEX_SIZE - CORNER_RADIUS / Math.sin(60 * DEGREE);
  const center = {
    x: tileCenter.x + distance * Math.cos(angle),
    z: tileCenter.z + distance * Math.sin(angle),
  };
  const points: Point[] = [];
  for (let s = 0; s <= CORNER_SEGMENTS; s++) {
    const arc = angle - 30 * DEGREE + (60 * DEGREE * s) / CORNER_SEGMENTS;
    points.push({
      x: center.x + CORNER_RADIUS * Math.cos(arc),
      z: center.z + CORNER_RADIUS * Math.sin(arc),
    });
  }
  return { center, points };
}

// the straight pieces, arcs and caps of every level
export function getTrailGeometry(
  trails: Trail[],
): Record<Level, LevelGeometry> {
  const result: Record<Level, LevelGeometry> = {
    narrow: { straights: [], arcs: [], caps: [] },
    wide: { straights: [], arcs: [], caps: [] },
    bikePath: { straights: [], arcs: [], caps: [] },
  };
  // the ends of the trail edges per hex vertex
  const vertices = new Map<
    string,
    { point: Point; cap: Point; direction: Point; edge: EdgeInfo }[]
  >();
  for (const trail of trails) {
    if (trail.level === "none") continue;
    const edge = parseEdge(trail.edge, trail.level);
    const [from, to] = edge.vertices;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    // unit vector from the first to the second vertex
    const unit = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
    result[edge.level].straights.push({
      start: {
        x: from.x + unit.x * TANGENT_LENGTH,
        z: from.z + unit.z * TANGENT_LENGTH,
      },
      end: {
        x: to.x - unit.x * TANGENT_LENGTH,
        z: to.z - unit.z * TANGENT_LENGTH,
      },
    });
    const { start, end: stop } = result[edge.level].straights.at(-1) as {
      start: Point;
      end: Point;
    };
    const ends = [
      { point: from, cap: start, direction: { x: -unit.x, z: -unit.z } },
      { point: to, cap: stop, direction: unit },
    ];
    for (const end of ends) {
      const key = vertexKey(end.point);
      vertices.set(key, [...(vertices.get(key) ?? []), { ...end, edge }]);
    }
  }
  for (const ends of vertices.values()) {
    // the ends whose own level has an arc here
    const joined = new Set<number>();
    ends.forEach((first, i) => {
      for (let j = i + 1; j < ends.length; j++) {
        const second = ends[j];
        const level =
          RANK[first.edge.level] <= RANK[second.edge.level]
            ? first.edge.level
            : second.edge.level;
        // two edges at a vertex border exactly one common tile
        const tile = first.edge.tiles.find((candidate) =>
          second.edge.tiles.includes(candidate),
        ) as string;
        result[level].arcs.push(getArc(tile, first.point));
        for (const k of [i, j]) {
          if (ends[k].edge.level === level) joined.add(k);
        }
      }
    });
    ends.forEach(({ cap, direction, edge }, i) => {
      if (!joined.has(i))
        result[edge.level].caps.push({ point: cap, direction });
    });
  }
  return result;
}

export type TrailMesh = {
  positions: number[];
  indices: number[];
  normals: number[];
  // the last vertices belong to the center line
  lineVertices: number;
};

// a strip along a polyline: left and right of every point, offset by half along its normal
function addStrip(
  mesh: TrailMesh,
  points: Point[],
  normals: Point[],
  half: number,
  y: number,
) {
  const first = mesh.positions.length / 3;
  points.forEach((point, i) => {
    const { x, z } = normals[i];
    mesh.positions.push(point.x - x * half, y, point.z - z * half);
    mesh.positions.push(point.x + x * half, y, point.z + z * half);
    if (i > 0) {
      const a = first + 2 * (i - 1);
      mesh.indices.push(a, a + 3, a + 1, a, a + 2, a + 3);
    }
  });
}

// a half disc that bulges in the direction of the cap
function addCap(mesh: TrailMesh, cap: TrailCap, half: number, y: number) {
  const { point, direction } = cap;
  const first = mesh.positions.length / 3;
  mesh.positions.push(point.x, y, point.z);
  for (let i = 0; i <= CAP_SEGMENTS; i++) {
    const angle = -Math.PI / 2 + (Math.PI * i) / CAP_SEGMENTS;
    const along = Math.cos(angle) * half;
    const side = Math.sin(angle) * half;
    mesh.positions.push(
      point.x + direction.x * along - direction.z * side,
      y,
      point.z + direction.z * along + direction.x * side,
    );
    if (i > 0) mesh.indices.push(first, first + i + 1, first + i);
  }
}

function addLevel(
  mesh: TrailMesh,
  geometry: LevelGeometry,
  half: number,
  y: number,
  caps: boolean,
) {
  for (const { start, end } of geometry.straights) {
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    const normal = {
      x: -(end.z - start.z) / length,
      z: (end.x - start.x) / length,
    };
    addStrip(mesh, [start, end], [normal, normal], half, y);
  }
  for (const { center, points } of geometry.arcs) {
    const normals = points.map((point) => ({
      x: (point.x - center.x) / CORNER_RADIUS,
      z: (point.z - center.z) / CORNER_RADIUS,
    }));
    addStrip(mesh, points, normals, half, y);
  }
  if (caps) {
    for (const cap of geometry.caps) addCap(mesh, cap, half, y);
  }
}

// The mesh of a level at height 0 as one merged geometry. With a center line, a thin strip over
// the straight parts and arcs (the last `lineVertices` vertices) lies just above it. A level
// without trails gets one degenerate triangle, so that the mesh keeps valid vertex data.
export function getTrailMesh(
  geometry: LevelGeometry,
  width: number,
  centerLine = false,
): TrailMesh {
  const mesh: TrailMesh = {
    positions: [],
    indices: [],
    normals: [],
    lineVertices: 0,
  };
  addLevel(mesh, geometry, width / 2, 0, true);
  if (mesh.indices.length === 0) {
    mesh.positions.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
    mesh.indices.push(0, 1, 2);
  }
  if (centerLine) {
    const before = mesh.positions.length;
    addLevel(mesh, geometry, CENTER_LINE_WIDTH / 2, CENTER_LINE_LIFT, false);
    mesh.lineVertices = (mesh.positions.length - before) / 3;
  }
  mesh.normals = mesh.positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  return mesh;
}
