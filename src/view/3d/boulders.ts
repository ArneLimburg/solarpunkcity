import { GRID_RADIUS, getBoardBounds } from "../../engine/board";
import type { HexCoordinates } from "../../engine/board";
import { MOUNTAIN_ROWS, getArea } from "../../engine/areas";
import { HEX_SIZE, TILE_TOP, hexToPixel } from "../../engine/hexGeometry";
import { createRandom } from "./forest";

// Boulders on the free mountain tiles (pure): 3 to 6 grey, faceted rocks per tile. Number,
// size, position and rotation derive from the tile coordinates only. Every boulder is the
// same unit shape (a flat-shaded icosahedron, 20 triangles) scaled to its size.

export const MIN_BOULDERS = 3;
export const MAX_BOULDERS = 6;
export const MIN_BOULDER_WIDTH = 0.1;
export const MAX_BOULDER_WIDTH = 0.5;
export const MAX_BOULDER_HEIGHT = 0.4;
export const BOULDER_TRIANGLES = 20;
// how far a boulder sinks into the ground
const SINK = 0.04;
// distance between the border of a boulder and the edge of the tile
const MARGIN = 0.03;
const INRADIUS = (HEX_SIZE * Math.sqrt(3)) / 2;

export type Boulder = {
  // offset of the boulder from the tile center
  x: number;
  z: number;
  // edge length of the square footprint and height
  width: number;
  height: number;
  rotation: number;
  // grey value of the color
  shade: number;
};

function tileSeed({ q, r }: HexCoordinates): number {
  return (Math.imul(q, 83492791) ^ Math.imul(r, 2654435761) ^ 0xb01d) >>> 0;
}

// the boulders of a mountain tile, always the same for the same tile
export function getBoulders(tile: HexCoordinates): Boulder[] {
  const random = createRandom(tileSeed(tile));
  const count =
    MIN_BOULDERS + Math.floor(random() * (MAX_BOULDERS - MIN_BOULDERS + 1));
  const boulders: Boulder[] = [];
  for (let i = 0; i < count; i++) {
    const width =
      MIN_BOULDER_WIDTH +
      random() ** 1.5 * (MAX_BOULDER_WIDTH - MIN_BOULDER_WIDTH);
    const height = Math.min(MAX_BOULDER_HEIGHT, width * (0.5 + random() * 0.4));
    // the whole square footprint stays within the inscribed circle of the tile
    const reach = INRADIUS - (width * Math.SQRT2) / 2 - MARGIN;
    const distance = Math.sqrt(random()) * reach;
    const angle = random() * 2 * Math.PI;
    boulders.push({
      x: distance * Math.cos(angle),
      z: distance * Math.sin(angle),
      width,
      height,
      rotation: random() * Math.PI,
      shade: 0.4 + random() * 0.2,
    });
  }
  return boulders;
}

// the four corners of the footprint of a boulder in the scene
export function getBoulderCorners(tile: HexCoordinates, boulder: Boulder) {
  const center = hexToPixel(tile.q, tile.r);
  const cos = Math.cos(boulder.rotation);
  const sin = Math.sin(boulder.rotation);
  const half = boulder.width / 2;
  return [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ].map(([x, z]) => ({
    x: center.x + boulder.x + x * cos + z * sin,
    z: center.z + boulder.z - x * sin + z * cos,
  }));
}

// the matrix (16 floats, Babylon order) that scales the unit shape to the boulder, turns it
// and puts it on the ground of the tile
export function getBoulderMatrix(
  tile: HexCoordinates,
  boulder: Boulder,
): number[] {
  const center = hexToPixel(tile.q, tile.r);
  const cos = Math.cos(boulder.rotation);
  const sin = Math.sin(boulder.rotation);
  const { width, height } = boulder;
  return [
    width * cos,
    0,
    -width * sin,
    0,
    0,
    height,
    0,
    0,
    width * sin,
    0,
    width * cos,
    0,
    center.x + boulder.x,
    TILE_TOP + height / 2 - SINK,
    center.z + boulder.z,
    1,
  ];
}

// the mountain tiles of the current board (free or not)
export function getMountainTiles(): HexCoordinates[] {
  const { qMin, qMax } = getBoardBounds();
  const tiles: HexCoordinates[] = [];
  for (let row = 1; row <= MOUNTAIN_ROWS; row++) {
    const r = -GRID_RADIUS - row;
    // the rows shift by half a tile per row
    for (let q = qMin - MOUNTAIN_ROWS; q <= qMax + MOUNTAIN_ROWS; q++) {
      if (getArea({ q, r }) === "mountain") {
        tiles.push({ q, r });
      }
    }
  }
  return tiles;
}

const PHI = (1 + Math.sqrt(5)) / 2;
// the vertices of an icosahedron, scaled to the box -0.5..0.5
const VERTICES = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1],
].map((vertex) => vertex.map((value) => value / (2 * PHI)));
const FACES = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
];

// the unit boulder with flat facets: every triangle has its own vertices and one normal
export function getBoulderGeometry() {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const face of FACES) {
    const corners = face.map((index) => VERTICES[index]);
    // the face normal points away from the center of the shape
    const normal = [0, 1, 2].map((axis) =>
      corners.reduce((sum, corner) => sum + corner[axis], 0),
    );
    const length = Math.hypot(...normal);
    for (const corner of corners) {
      indices.push(positions.length / 3);
      positions.push(...corner);
      normals.push(...normal.map((value) => value / length));
    }
  }
  return { positions, normals, indices };
}
