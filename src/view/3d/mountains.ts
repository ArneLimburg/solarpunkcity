import type { HexCoordinates } from "../../engine/board";
import {
  HEX_SIZE,
  TILE_TOP,
  WATER_DEPTH,
  hexToPixel,
} from "../../engine/hexGeometry";
import { MOUNTAIN_ROWS } from "../../engine/areas";
import { FOREST_FLOOR_RGB, WATER_RGB } from "./groundColors";

// Pure geometry of the mountains beyond the mountain edge (r = -radius) of the board: one
// heightfield over a 60° sector with vertex colours.
//
// With an edge extension (tiles added at each end of the mountain edge) the sector is split at
// x = ±CORE_HALF_WIDTH and a straight band of `edgeExtension · √3 · HEX_SIZE` is inserted on each
// side: the core (river valley, three inner peaks) stays, the two outer peaks, the slope fade
// and the sector boundaries move outward by one band width. In the bands the range continues with
// peaks derived from their position (see `getBandPeaks`). Without extension nothing changes.

export const MOUNTAIN_SPACING = 1.5; // grid spacing in scene units
export const MOUNTAIN_RANGE = 100; // distance from the board center (the skybox edge)
// the inner part reaches this far behind the tile corners: the three mountain rows are flat
export const FLAT_DEPTH = 1.5 * MOUNTAIN_ROWS;
export const FOOTHILL_DEPTH = 30; // the foothills end here, the high mountains start
export const FOOTHILL_HEIGHT = 10; // height at the end of the foothills
export const SNOW_HEIGHT = 28; // above this height the peaks are white
export const MAX_SNOW_SLOPE = 1.2; // steeper slopes (height per unit) stay rock
export const VALLEY_LENGTH = 30; // length of the river valley behind the board edge
export const VALLEY_END_HEIGHT = 8; // height of the valley floor at its end
// the surface of the river on the board
export const RIVER_WATER_HEIGHT = TILE_TOP - WATER_DEPTH;
export const INNER_HEIGHT = TILE_TOP - 0.01; // just below the land tiles
export const ROCK_COLOR = [0.45, 0.4, 0.35] as const;
export const SNOW_COLOR = [1, 1, 1] as const;

const SLOPE_FADE = 10; // the height falls to 0 over this distance to the sector boundaries
const VALLEY_BLEND = 6; // width of the valley slopes
const STREAM_FADE = 5; // the stream fades into the spring over this length
export const CORE_HALF_WIDTH = 16; // the core with valley and inner peaks
export const BAND_PEAK_SPACING = 20; // about one band peak per this length
const BAND_PEAK_TAPER = 4; // band peaks fade out over this distance to the ends of a band
const COS_30 = Math.sqrt(3) / 2;
const SIN_30 = 0.5;

// peaks of the high mountains: position (x, depth behind the tile corners), height above the
// foothills and width
const PEAKS = [
  { x: 0, d: 48, height: 28, width: 13 },
  { x: -22, d: 44, height: 26, width: 12 },
  { x: 24, d: 46, height: 24, width: 12 },
  { x: -9, d: 38, height: 22, width: 10 },
  { x: 11, d: 37, height: 20, width: 10 },
];

export type BandPeak = {
  p: number; // distance from the core into the band
  d: number; // depth behind the tile corners
  height: number;
  width: number;
};

// width of one band
export const getBandWidth = (edgeExtension: number) =>
  edgeExtension * Math.sqrt(3) * HEX_SIZE;

// The peaks of one band, the same for both sides: evenly spread (about one every
// BAND_PEAK_SPACING), height 20–26, width 10–13, depth 36–46, derived from their index only.
export function getBandPeaks(edgeExtension: number): BandPeak[] {
  const width = getBandWidth(edgeExtension);
  const count = Math.ceil(width / BAND_PEAK_SPACING);
  return Array.from({ length: count }, (_, i) => ({
    p: ((i + 0.5) * width) / count,
    d: 36 + ((i * 7) % 5) * 2.5,
    height: 20 + ((i * 5) % 7),
    width: 10 + ((i * 3) % 4),
  }));
}

// x as seen by the core: the bands are cut out, the outer parts move inward, within a band the
// edge of the core is continued
function toCore(x: number, edgeExtension: number) {
  const outside = Math.abs(x) - CORE_HALF_WIDTH;
  if (outside <= 0) return x;
  const inner = Math.max(0, outside - getBandWidth(edgeExtension));
  return Math.sign(x) * (CORE_HALF_WIDTH + inner);
}

// the height of the band peaks at a point; 0 outside of the bands
function getBandRelief(x: number, depth: number, edgeExtension: number) {
  const width = getBandWidth(edgeExtension);
  const p = Math.abs(x) - CORE_HALF_WIDTH;
  if (p <= 0 || p >= width) return 0;
  const taper = Math.min(BAND_PEAK_TAPER, width / 2);
  const window = smoothstep(0, taper, p) * smoothstep(0, taper, width - p);
  return getBandPeaks(edgeExtension).reduce(
    (highest, peak) =>
      Math.max(
        highest,
        window *
          peak.height *
          Math.exp(
            -((p - peak.p) ** 2 + (depth - peak.d) ** 2) / peak.width ** 2,
          ),
      ),
    0,
  );
}

export type MountainData = {
  positions: number[];
  normals: number[];
  colors: number[]; // RGBA per vertex
  indices: number[];
};

type RiverCourse = HexCoordinates[];

function smoothstep(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// distance behind the outermost tile corners of the mountain edge
function getDepth(z: number, radius: number) {
  return -z - (1.5 * radius + HEX_SIZE);
}

// distance to the nearer sector boundary; negative outside of the sector
function getBoundaryDistance(x: number, z: number) {
  return Math.min(-COS_30 * x - SIN_30 * z, COS_30 * x - SIN_30 * z);
}

// the relief of the unfaded mountains at a depth behind the tile corners
function getRelief(x: number, depth: number, edgeExtension: number) {
  if (depth <= FLAT_DEPTH) return INNER_HEIGHT;
  if (depth <= FOOTHILL_DEPTH) {
    const t = (depth - FLAT_DEPTH) / (FOOTHILL_DEPTH - FLAT_DEPTH);
    return INNER_HEIGHT + (FOOTHILL_HEIGHT - INNER_HEIGHT) * t ** 1.3;
  }
  const core = toCore(x, edgeExtension);
  const ridge = 8 + 4 * Math.sin(0.21 * core + 1) * Math.sin(0.17 * depth);
  const mountain = PEAKS.reduce(
    (highest, peak) =>
      Math.max(
        highest,
        peak.height *
          Math.exp(
            -((core - peak.x) ** 2 + (depth - peak.d) ** 2) / peak.width ** 2,
          ),
      ),
    Math.max(ridge, getBandRelief(x, depth, edgeExtension)),
  );
  return FOOTHILL_HEIGHT + smoothstep(FOOTHILL_DEPTH, 42, depth) * mountain;
}

// x of the valley: the first tile of the river course, on the mountain edge
function getValleyX(course: RiverCourse) {
  return hexToPixel(course[0].q, course[0].r).x;
}

// Height of the mountains at a point: deterministic, flat in the inner part, falling to 0 at
// the sector boundaries and lowered into the valley of the river.
export function getMountainHeight(
  x: number,
  z: number,
  radius: number,
  course: RiverCourse,
  edgeExtension = 0,
): number {
  const depth = getDepth(z, radius);
  const core = toCore(x, edgeExtension);
  const fade = smoothstep(0, SLOPE_FADE, getBoundaryDistance(core, z));
  const raised = smoothstep(FLAT_DEPTH, FLAT_DEPTH + 2, depth);
  const height = getRelief(x, depth, edgeExtension) * (1 - raised * (1 - fade));

  // the valley starts at the line through the centres of the edge row
  const along = Math.max(0, depth + HEX_SIZE);
  // the floor is one tile wide at the edge and narrows to a V; right behind the edge it is at
  // least one grid cell wide so that no grid triangle reaches above the river tile
  const wide = Math.max(
    ((Math.sqrt(3) / 2) * HEX_SIZE * (VALLEY_LENGTH - along)) / VALLEY_LENGTH,
    MOUNTAIN_SPACING * (1 - Math.max(0, along - MOUNTAIN_SPACING) / 3),
  );
  // in the flat mountain rows the valley slopes are short (one tile width), so that the
  // ground under the tiles next to the empty valley tiles stays flat
  const narrow = smoothstep(0, 0.5, depth) * (1 - raised);
  const blend = VALLEY_BLEND + (HEX_SIZE - VALLEY_BLEND) * narrow;
  const across = Math.abs(core - getValleyX(course));
  const carve =
    (1 - smoothstep(Math.max(0, wide), Math.max(0, wide) + blend, across)) *
    (1 - smoothstep(VALLEY_LENGTH, VALLEY_LENGTH + 4, along));
  // below the water surface under the river tile, rising from the outer tile corners on
  const start = RIVER_WATER_HEIGHT - 0.01;
  const floor =
    start +
    (VALLEY_END_HEIGHT - start) *
      (Math.min(Math.max(0, along - HEX_SIZE), VALLEY_LENGTH - HEX_SIZE) /
        (VALLEY_LENGTH - HEX_SIZE)) **
        2;
  return Math.min(height, height + (floor - height) * carve);
}

// steepness (height per unit) at a point
export function getMountainSlope(
  x: number,
  z: number,
  radius: number,
  course: RiverCourse,
  edgeExtension = 0,
): number {
  const e = MOUNTAIN_SPACING / 3;
  const gradient = getGradient(x, z, e, radius, course, edgeExtension);
  return Math.hypot(gradient.x, gradient.z);
}

function getGradient(
  x: number,
  z: number,
  e: number,
  radius: number,
  course: RiverCourse,
  edgeExtension: number,
) {
  const h = (dx: number, dz: number) =>
    getMountainHeight(x + dx, z + dz, radius, course, edgeExtension);
  return {
    x: (h(e, 0) - h(-e, 0)) / (2 * e),
    z: (h(0, e) - h(0, -e)) / (2 * e),
  };
}

function mix(a: readonly number[], b: readonly number[], t: number) {
  return a.map((value, i) => value + (b[i] - value) * t);
}

// the colour of a point: green foothills, rock above, snow on the peaks unless it is steep
function getTerrainColor(height: number, slope: number) {
  if (height > SNOW_HEIGHT && slope <= MAX_SNOW_SLOPE) return [...SNOW_COLOR];
  return mix(FOREST_FLOOR_RGB, ROCK_COLOR, smoothstep(11, 15, height));
}

export function getRiverColor() {
  return [...WATER_RGB];
}

// Builds the heightfield: a grid aligned to the valley, every cell of which touches the sector
// and lies within range of the board center.
export function createMountainData(
  radius: number,
  course: RiverCourse,
  edgeExtension = 0,
): MountainData {
  const valleyX = getValleyX(course);
  const edgeZ = -1.5 * radius;
  const columns =
    Math.ceil(
      (MOUNTAIN_RANGE + getBandWidth(edgeExtension)) / MOUNTAIN_SPACING,
    ) + 1;
  const rows = Math.ceil((MOUNTAIN_RANGE - 1.5 * radius) / MOUNTAIN_SPACING);
  const point = (column: number, row: number) => ({
    x: valleyX + column * MOUNTAIN_SPACING,
    z: edgeZ - row * MOUNTAIN_SPACING,
  });

  const data: MountainData = {
    positions: [],
    normals: [],
    colors: [],
    indices: [],
  };
  const vertices = new Map<string, number>();
  const vertexOf = (column: number, row: number) => {
    const key = `${column},${row}`;
    let index = vertices.get(key);
    if (index === undefined) {
      index = vertices.size;
      vertices.set(key, index);
      const { x, z } = point(column, row);
      const height = getMountainHeight(x, z, radius, course, edgeExtension);
      const gradient = getGradient(
        x,
        z,
        MOUNTAIN_SPACING / 3,
        radius,
        course,
        edgeExtension,
      );
      const length = Math.hypot(gradient.x, gradient.z, 1);
      data.positions.push(x, height, z);
      data.normals.push(-gradient.x / length, 1 / length, -gradient.z / length);
      let color = getTerrainColor(height, Math.hypot(gradient.x, gradient.z));
      if (column === 0) {
        // the mountain stream follows the valley floor and ends in a spring
        const along = -z - 1.5 * radius;
        const stream = Math.min(1, (VALLEY_LENGTH - along) / STREAM_FADE);
        if (stream > 0) color = mix(color, getRiverColor(), stream);
      }
      data.colors.push(...color, 1);
    }
    return index;
  };

  for (let column = -columns; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const corners = [
        point(column, row),
        point(column + 1, row),
        point(column, row + 1),
        point(column + 1, row + 1),
      ];
      const touchesSector = corners.some(
        ({ x, z }) => getBoundaryDistance(toCore(x, edgeExtension), z) >= 0,
      );
      const inRange = corners.every(
        ({ x, z }) => Math.hypot(toCore(x, edgeExtension), z) <= MOUNTAIN_RANGE,
      );
      if (touchesSector && inRange) {
        // triangles at height 0 would be coplanar with the background ground
        const triangles = [
          [
            [column, row],
            [column, row + 1],
            [column + 1, row],
          ],
          [
            [column + 1, row],
            [column, row + 1],
            [column + 1, row + 1],
          ],
        ];
        for (const triangle of triangles) {
          const flat = triangle.every(([c, r]) => {
            const { x, z } = point(c, r);
            return getMountainHeight(x, z, radius, course, edgeExtension) <= 0;
          });
          if (!flat) {
            data.indices.push(...triangle.map(([c, r]) => vertexOf(c, r)));
          }
        }
      }
    }
  }
  return data;
}
