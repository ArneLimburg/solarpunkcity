import { PYLON_REACH } from "../../engine/powerNetwork";
import { hexDistance, hexToPixel } from "../../engine/hexGeometry";
import { PYLON_ARM_Y } from "./pylon";

type Tile = { q: number; r: number };

export type Cable = { from: Tile; to: Tile };

// radius of the wire and the number of straight pieces per cable
export const CABLE_RADIUS = 0.012;
export const CABLE_SEGMENTS = 8;
// the cable sags by this share of its length at the middle
export const CABLE_SAG = 0.015;

// The cables to draw between finished pylons: every pair within reach, except
// a pair with a third pylon that is closer to both of them (the rules connect
// them anyway, through that pylon, which is within reach of both).
export function getCables(pylons: Tile[]): Cable[] {
  const cables: Cable[] = [];
  for (const [i, from] of pylons.entries()) {
    for (const to of pylons.slice(i + 1)) {
      const distance = hexDistance(from, to);
      if (
        distance <= PYLON_REACH &&
        !pylons.some(
          (other) =>
            hexDistance(from, other) < distance &&
            hexDistance(to, other) < distance,
        )
      ) {
        cables.push({ from, to });
      }
    }
  }
  return cables;
}

// The cables that a new pylon on the tile would create: the cables of the
// pylons with the new one that end at it (a pylon already on the tile adds none).
export function getPreviewCables(pylons: Tile[], tile: Tile): Cable[] {
  if (pylons.some(({ q, r }) => q === tile.q && r === tile.r)) {
    return [];
  }
  return getCables([...pylons, tile]).filter(
    ({ from, to }) => from === tile || to === tile,
  );
}

export type Point = [number, number, number];

// the points of a cable hanging between the tops of two pylons (y from the
// top of the tiles)
export function getCablePoints(cable: Cable): Point[] {
  const a = hexToPixel(cable.from.q, cable.from.r);
  const b = hexToPixel(cable.to.q, cable.to.r);
  const sag = CABLE_SAG * Math.hypot(b.x - a.x, b.z - a.z);
  return Array.from({ length: CABLE_SEGMENTS + 1 }, (_, i) => {
    const t = i / CABLE_SEGMENTS;
    return [
      a.x + (b.x - a.x) * t,
      PYLON_ARM_Y - 4 * sag * t * (1 - t),
      a.z + (b.z - a.z) * t,
    ];
  });
}

export type CableGeometry = {
  positions: number[];
  normals: number[];
  indices: number[];
  // RGBA per vertex, only with `getColor`
  colors?: number[];
};

// One merged geometry of all cables: each piece is a thin tube with four
// sides (8 triangles). `radius` is the radius of the tube; with `getColor`
// (RGB of a point) the vertices get colors.
export function getCableGeometry(
  cables: Cable[],
  // the points of a cable (default: hanging between the tops of two pylons)
  getPoints: (cable: Cable) => Point[] = getCablePoints,
  radius = CABLE_RADIUS,
  getColor?: (point: Point) => [number, number, number],
): CableGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const corners: [number, number][] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  for (const cable of cables) {
    const points = getPoints(cable);
    for (const [i, point] of points.entries()) {
      // rings of four vertices around each point; the sides are the quads
      // between neighboring rings
      for (const [dx, dy] of corners) {
        // the offset is across the cable: sideways in the plane and up
        const next = points[Math.min(i + 1, points.length - 1)];
        const previous = points[Math.max(i - 1, 0)];
        const length = Math.hypot(next[0] - previous[0], next[2] - previous[2]);
        const side = [
          (previous[2] - next[2]) / length,
          (next[0] - previous[0]) / length,
        ];
        positions.push(
          point[0] + side[0] * dx * radius,
          point[1] + dy * radius,
          point[2] + side[1] * dx * radius,
        );
        normals.push(side[0] * dx, dy, side[1] * dx);
        if (getColor) {
          colors.push(...getColor(point), 1);
        }
      }
    }
    const first = positions.length / 3 - points.length * 4;
    for (let i = 0; i < points.length - 1; i++) {
      for (let c = 0; c < 4; c++) {
        const a = first + i * 4 + c;
        const b = first + i * 4 + ((c + 1) % 4);
        indices.push(a, b, a + 4, b, b + 4, a + 4);
      }
    }
  }
  return getColor
    ? { positions, normals, indices, colors }
    : { positions, normals, indices };
}
