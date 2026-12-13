import type { HexCoordinates } from "../../engine/board";
import {
  HEX_SIZE,
  TILE_TOP,
  WATER_DEPTH,
  hexToPixel,
} from "../../engine/hexGeometry";

export type Point = { x: number; z: number };
// a convex polygon in the xz plane
export type Polygon = Point[];

export const SEA_OUTER_DISTANCE = 100; // from the board centre (the skybox edge)
export const BEACH_WIDTH = 1.5; // width of the side beaches and the beach in front of the tiles
export const BEACH_Y = TILE_TOP - 0.01; // just below the top of the land tiles
export const SEA_Y = TILE_TOP - WATER_DEPTH; // the water surface of the river

export type SeaSector = {
  // unit directions of the sector boundaries from the board centre
  left: Point;
  right: Point;
};

// the 60° sector from the centre through the centres of the corner tiles (-R, R) and (0, R)
export function getSeaSector(radius: number): SeaSector {
  const unit = (coords: HexCoordinates): Point => {
    const { x, z } = hexToPixel(coords.q, coords.r);
    const length = Math.hypot(x, z);
    return { x: x / length, z: z / length };
  };
  return {
    left: unit({ q: -radius, r: radius }),
    right: unit({ q: 0, r: radius }),
  };
}

// z of the centres of the sea edge row
export const getEdgeRowZ = (radius: number) => hexToPixel(0, radius).z;

// z of the straight coastline, beyond the outermost tile corners
export const getCoastZ = (radius: number) =>
  getEdgeRowZ(radius) + HEX_SIZE + BEACH_WIDTH;

// z of the outer end of the sea: the skybox wall
export const getOuterZ = () => SEA_OUTER_DISTANCE;

// the sea is a semicircle on the skybox wall, tangent to both side beaches
export const SEA_CENTER: Point = { x: 0, z: SEA_OUTER_DISTANCE };
export const SEA_RADIUS =
  SEA_OUTER_DISTANCE * Math.sin(Math.PI / 6) - BEACH_WIDTH;
export const SEA_SEGMENTS = 64;
export const SEA_RINGS = 8;

// Edge extension (tiles added at each end of the sea edge): the semicircle is split at the
// segments SEA_RIGHT_SPLIT and SEA_LEFT_SPLIT around its center. The core between them (with the
// river mouth) stays, the two outer pieces, the side beaches and the sector boundaries move
// outward by one band width; in the bands the shore is straight and the water reaches the skybox
// wall like the semicircle. Without extension nothing changes.
export const SEA_RIGHT_SPLIT = 24;
export const SEA_LEFT_SPLIT = SEA_SEGMENTS - SEA_RIGHT_SPLIT;

// width of one band
export const getSeaBandWidth = (edgeExtension: number) =>
  edgeExtension * Math.sqrt(3) * HEX_SIZE;

// x of a sector boundary at the given z, moved outward by the band width
const boundaryX = (direction: Point, z: number, band = 0) =>
  (direction.x / direction.z) * z + Math.sign(direction.x) * band;

// point of the semicircle at the given fraction of the radius and segment index
const seaPoint = (fraction: number, segment: number, shift = 0): Point => {
  const angle = (Math.PI * segment) / SEA_SEGMENTS;
  return {
    x: SEA_RADIUS * fraction * Math.cos(angle) + shift,
    z: SEA_CENTER.z - SEA_RADIUS * fraction * Math.sin(angle),
  };
};

// the outer pieces move outward: the right one for segments before SEA_RIGHT_SPLIT
const segmentShift = (segment: number, band: number) => {
  if (segment < SEA_RIGHT_SPLIT) return band;
  return segment >= SEA_LEFT_SPLIT ? -band : 0;
};

// the shore from x = -radius to x = +radius: the left piece, the core, the right piece
function getShore(band: number): Point[] {
  const at = (i: number, shift: number) => seaPoint(1, i, shift);
  const indices = Array.from({ length: SEA_SEGMENTS + 1 }, (_, i) => i);
  const points = [
    ...indices.filter((i) => i <= SEA_RIGHT_SPLIT).map((i) => at(i, band)),
    ...indices
      .filter((i) => i >= SEA_RIGHT_SPLIT && i <= SEA_LEFT_SPLIT)
      .map((i) => at(i, 0)),
    ...indices.filter((i) => i >= SEA_LEFT_SPLIT).map((i) => at(i, -band)),
  ].reverse();
  // without extension the split points are doubled
  return points.filter((p, i) => i === 0 || p.x !== points[i - 1].x);
}

// the round shore, from x = -radius to x = +radius
const shore = getShore(0);

// z of the (polygonal) shore at the given x
function shoreZ(x: number, line = shore) {
  const i = Math.max(
    line.findIndex((point, index) => index > 0 && point.x >= x),
    1,
  );
  const [a, b] = [line[i - 1], line[i]];
  return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
}

// the semicircle as rings of quads (the innermost ring as triangles); with an extension the
// outer pieces are moved and a quad per ring fills each band
export function getSeaRings(edgeExtension = 0): Polygon[] {
  const band = getSeaBandWidth(edgeExtension);
  const polygons: Polygon[] = [];
  for (let ring = 1; ring <= SEA_RINGS; ring++) {
    for (let segment = 0; segment < SEA_SEGMENTS; segment++) {
      const inner = ring - 1;
      const shift = segmentShift(segment, band);
      const quad = [
        seaPoint(ring / SEA_RINGS, segment, shift),
        seaPoint(ring / SEA_RINGS, segment + 1, shift),
        seaPoint(inner / SEA_RINGS, segment + 1, shift),
        seaPoint(inner / SEA_RINGS, segment, shift),
      ];
      polygons.push(ring === 1 ? quad.slice(0, 3) : quad);
    }
  }
  if (band > 0) {
    for (let ring = 1; ring <= SEA_RINGS; ring++) {
      for (const [split, shift] of [
        [SEA_RIGHT_SPLIT, band],
        [SEA_LEFT_SPLIT, -band],
      ]) {
        polygons.push([
          seaPoint(ring / SEA_RINGS, split),
          seaPoint(ring / SEA_RINGS, split, shift),
          seaPoint((ring - 1) / SEA_RINGS, split, shift),
          seaPoint((ring - 1) / SEA_RINGS, split),
        ]);
      }
    }
  }
  return polygons;
}

// How far a point of the sea is from the center of the semicircle, as a fraction of the radius
// (> 1 outside): the outer pieces count from their moved center, a point in a band from the
// edge of the core at the same z.
export function getSeaFraction(x: number, z: number, edgeExtension = 0) {
  const band = getSeaBandWidth(edgeExtension);
  const angle = (Math.PI * SEA_RIGHT_SPLIT) / SEA_SEGMENTS;
  const coreX = ((SEA_CENTER.z - z) * Math.cos(angle)) / Math.sin(angle);
  const across = Math.abs(x);
  const distanceX = Math.min(across, Math.max(coreX, across - band));
  return Math.hypot(distanceX, z - SEA_CENTER.z) / SEA_RADIUS;
}

// width of the water channel of the river mouth
export const getChannelWidth = () => Math.sqrt(3) * HEX_SIZE;

// the last tile of the river course lies on the sea edge row
function getMouthX(course: HexCoordinates[]) {
  const last = course[course.length - 1];
  return hexToPixel(last.q, last.r).x;
}

// x range of the water channel of the river mouth
function getChannelRange(course: HexCoordinates[]) {
  const mouth = getMouthX(course);
  const half = getChannelWidth() / 2;
  return { from: mouth - half, to: mouth + half };
}

// the beach: in front of the edge row (with a gap at the river mouth), and everything between the
// coastline, the semicircle and the skybox wall inside the sea sector (without the river mouth);
// with an edge extension the side beaches and the sector boundaries move outward by one band
// width and the coastline stays straight in the bands
export function getBeachPolygons(
  radius: number,
  course: HexCoordinates[],
  edgeExtension = 0,
): Polygon[] {
  const band = getSeaBandWidth(edgeExtension);
  const line = getShore(band);
  const { left, right } = getSeaSector(radius);
  const edge = getEdgeRowZ(radius);
  const coast = getCoastZ(radius);
  const outer = getOuterZ();
  const { from, to } = getChannelRange(course);
  const coastLeft = boundaryX(left, coast, band);
  const coastRight = boundaryX(right, coast, band);
  const outerRadius = SEA_RADIUS + band;
  // lower end of the beach at x: the coastline, or the sector boundary further out
  const bottom = (x: number) => {
    const side = x < 0 ? left : right;
    return Math.max(coast, (x - Math.sign(x) * band) / (side.x / side.z));
  };
  const polygons: Polygon[] = [
    [
      { x: boundaryX(left, edge, band), z: edge },
      { x: from, z: edge },
      { x: from, z: coast },
      { x: coastLeft, z: coast },
    ],
    [
      { x: to, z: edge },
      { x: boundaryX(right, edge, band), z: edge },
      { x: coastRight, z: coast },
      { x: to, z: coast },
    ],
  ];
  // vertical slabs between the coastline/sector boundary and the shore, without the channel
  const breaks = [
    ...line.map((point) => point.x),
    from,
    to,
    coastLeft,
    coastRight,
  ].sort((a, b) => a - b);
  for (let i = 1; i < breaks.length; i++) {
    const [x0, x1] = [breaks[i - 1], breaks[i]];
    const middle = (x0 + x1) / 2;
    if (middle > from && middle < to) continue;
    polygons.push([
      { x: x0, z: bottom(x0) },
      { x: x1, z: bottom(x1) },
      { x: x1, z: shoreZ(x1, line) },
      { x: x0, z: shoreZ(x0, line) },
    ]);
  }
  // the corners between the shore end, the skybox wall and the sector boundaries
  polygons.push(
    [
      { x: -outerRadius, z: bottom(-outerRadius) },
      { x: -outerRadius, z: outer },
      { x: boundaryX(left, outer, band), z: outer },
    ],
    [
      { x: outerRadius, z: bottom(outerRadius) },
      { x: boundaryX(right, outer, band), z: outer },
      { x: outerRadius, z: outer },
    ],
  );
  return polygons;
}

// the water channel of the river mouth, one tile wide, from the last river tile to the shore of
// the semicircle
export function getMouthChannel(
  radius: number,
  course: HexCoordinates[],
): Polygon[] {
  const edge = getEdgeRowZ(radius);
  const { from, to } = getChannelRange(course);
  const breaks = [
    from,
    ...shore.map((point) => point.x).filter((x) => x > from && x < to),
    to,
  ].sort((a, b) => a - b);
  const low = Math.min(...breaks.map((x) => shoreZ(x)));
  const polygons: Polygon[] = [
    [
      { x: from, z: edge },
      { x: to, z: edge },
      { x: to, z: low },
      { x: from, z: low },
    ],
  ];
  for (let i = 1; i < breaks.length; i++) {
    const [x0, x1] = [breaks[i - 1], breaks[i]];
    polygons.push([
      { x: x0, z: low },
      { x: x1, z: low },
      { x: x1, z: shoreZ(x1) },
      { x: x0, z: shoreZ(x0) },
    ]);
  }
  return polygons;
}
