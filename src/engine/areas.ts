import {
  EXPANSION_STEP,
  GRID_RADIUS,
  getBoardBounds,
  getExpansions,
  getRiverCourse,
  isOnBoard,
  type HexCoordinates,
} from "./board";
import { createHexCorners, hexToPixel } from "./hexGeometry";
import { SEA_OUTER_DISTANCE, getSeaFraction } from "./sea";

// The hex grid continues beyond the sea edge and the mountain edge (pure): every position
// belongs to one area. `land` is the board (`isOnBoard`), `sea` the tiles that lie completely
// in the water of the sea, `mountain` the rows directly behind the mountain edge. The areas
// grow with the board and a tile never leaves its area.
export type Area = "land" | "sea" | "mountain";

// the mountain rows behind the mountain edge (r = -GRID_RADIUS)
export const MOUNTAIN_ROWS = 3;

const CORNERS = createHexCorners();
const COURSE = getRiverCourse(GRID_RADIUS);
// the valley of the river lies behind its first tile: the tiles within one tile width of it
// are left out
const VALLEY_X = hexToPixel(COURSE[0].q, COURSE[0].r).x;
const VALLEY_HALF_WIDTH = Math.sqrt(3) + 1e-6;
const EPSILON = 1e-6;

// whether the tile lies completely in the water of the sea (not on the beach, not in the
// river mouth); the shore moves outward with the edge extension (see sea.ts)
function isSea(coords: HexCoordinates, expansions: number): boolean {
  const center = hexToPixel(coords.q, coords.r);
  return CORNERS.every(({ x, z }) => {
    const pointZ = center.z + z;
    return (
      pointZ <= SEA_OUTER_DISTANCE &&
      // a corner on the shore is still in the water (rounding)
      getSeaFraction(center.x + x, pointZ, expansions * EXPANSION_STEP) <=
        1 + EPSILON
    );
  });
}

// the x range of the centers of the mountain edge row
function getEdgeRowRange(): { from: number; to: number } {
  const { qMin, qMax, sMin, sMax } = getBoardBounds();
  const r = -GRID_RADIUS;
  return {
    from: hexToPixel(Math.max(qMin, -sMax - r), r).x,
    to: hexToPixel(Math.min(qMax, -sMin - r), r).x,
  };
}

// the three rows behind the edge, as far as the edge row reaches, without the valley
function isMountain(coords: HexCoordinates): boolean {
  const behind = -GRID_RADIUS - coords.r;
  if (behind < 1 || behind > MOUNTAIN_ROWS) {
    return false;
  }
  const { x } = hexToPixel(coords.q, coords.r);
  const { from, to } = getEdgeRowRange();
  return (
    x >= from - EPSILON &&
    x <= to + EPSILON &&
    Math.abs(x - VALLEY_X) >= VALLEY_HALF_WIDTH
  );
}

// the area of a position for the current board size; undefined for beach, river mouth,
// river valley and everything outside
export function getArea(coords: HexCoordinates): Area | undefined {
  if (isOnBoard(coords)) {
    return "land";
  }
  if (isMountain(coords)) {
    return "mountain";
  }
  return isSea(coords, getExpansions()) ? "sea" : undefined;
}

// the tile of the edge row nearest to a position outside of the board: the sea edge row for
// r > 0, the mountain edge row otherwise
export function getNearestEdgeTile(coords: HexCoordinates): HexCoordinates {
  const r = coords.r > 0 ? GRID_RADIUS : -GRID_RADIUS;
  const { qMin, qMax, sMin, sMax } = getBoardBounds();
  const lowest = Math.max(qMin, -sMax - r);
  const highest = Math.min(qMax, -sMin - r);
  const x = hexToPixel(coords.q, coords.r).x;
  const q = Math.round((x - (Math.sqrt(3) / 2) * r) / Math.sqrt(3));
  // `+ 0` turns -0 into 0
  return { q: Math.min(highest, Math.max(lowest, q)) + 0, r };
}
