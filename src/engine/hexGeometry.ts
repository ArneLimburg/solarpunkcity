import type { HexCoordinates, Orientation } from "./board";

// the six neighbors of a hex
export const DIRECTIONS: readonly HexCoordinates[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const HEX_SIZE = 1; // side length of hex (in scene units)

export const TILE_TOP = 0.1; // y of the top surface of a hex tile
export const WATER_DEPTH = 0.05; // how far the water surface lies below the land tiles

export const tileKey = (coords: HexCoordinates) => `${coords.q},${coords.r}`;

// edge of a spatial chunk (sector) of tiles: 16 x 16 tiles; ground and forest share them. Every
// visible chunk costs one draw call per ground layer and one for its canopy, so large chunks keep
// the draw calls low when the far plane reaches over a grown board.
export const CHUNK_SIZE = 16 * HEX_SIZE * Math.sqrt(3);

// the chunk a scene position belongs to
export const getChunkKey = (x: number, z: number) =>
  `${Math.floor(x / CHUNK_SIZE)}_${Math.floor(z / CHUNK_SIZE)}`;

// the center of a chunk in the scene
export function getChunkCenter(key: string): { x: number; z: number } {
  const [i, j] = key.split("_").map(Number);
  return { x: (i + 0.5) * CHUNK_SIZE, z: (j + 0.5) * CHUNK_SIZE };
}

// corners of the hex polygon (flat top) used for the tiles
export type PlanePoint = { x: number; z: number };

export function createHexCorners(): PlanePoint[] {
  const corners: PlanePoint[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i + 30); // +30 for flat-top orientation
    corners.push({
      x: HEX_SIZE * Math.cos(angle),
      z: HEX_SIZE * Math.sin(angle),
    });
  }
  return corners;
}

export function pixelToHex(position: PlanePoint): HexCoordinates {
  const qf =
    ((Math.sqrt(3) / 3) * position.x - (1 / 3) * position.z) / HEX_SIZE;
  const rf = ((2 / 3) * position.z) / HEX_SIZE;

  // cube coords
  const xCube = qf;
  const zCube = rf;
  const yCube = -xCube - zCube;

  // round to nearest cube
  let rx = Math.round(xCube);
  let ry = Math.round(yCube);
  let rz = Math.round(zCube);

  const dx = Math.abs(rx - xCube);
  const dy = Math.abs(ry - yCube);
  const dz = Math.abs(rz - zCube);

  if (dx > dy && dx > dz) {
    rx = -ry - rz;
  } else if (dy > dz) {
    ry = -rx - rz;
  } else {
    rz = -rx - ry;
  }

  // "+ 0" turns -0 into 0
  return { q: rx + 0, r: rz + 0 };
}

// the three tiles whose centers are nearest to a point: the tiles around the
// nearest hex corner, as the westernmost tile and the orientation of the
// triangle (see getTriangle); the tiles may lie off the board
export function getNearestTriangle(position: PlanePoint): {
  center: HexCoordinates;
  orientation: Orientation;
} {
  const tile = pixelToHex(position);
  const middle = hexToPixel(tile.q, tile.r);
  const corners = createHexCorners();
  let nearest = 0;
  corners.forEach((corner, i) => {
    const distance = (c: PlanePoint) =>
      Math.hypot(middle.x + c.x - position.x, middle.z + c.z - position.z);
    if (distance(corner) < distance(corners[nearest])) {
      nearest = i;
    }
  });
  const { dq, dr, orientation } = TRIANGLE_AT_CORNER[nearest];
  return { center: { q: tile.q + dq, r: tile.r + dr }, orientation };
}

// the triangle around corner i of a tile (corners at 60 i + 30 degrees): the
// offset of its westernmost tile from the tile and its orientation
const TRIANGLE_AT_CORNER: readonly {
  dq: number;
  dr: number;
  orientation: Orientation;
}[] = [
  { dq: 0, dr: 0, orientation: "down" },
  { dq: -1, dr: 1, orientation: "up" },
  { dq: -1, dr: 0, orientation: "down" },
  { dq: -1, dr: 0, orientation: "up" },
  { dq: 0, dr: -1, orientation: "down" },
  { dq: 0, dr: 0, orientation: "up" },
];

export function hexDistance(a: HexCoordinates, b: HexCoordinates): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

export function hexToPixel(q: number, r: number): PlanePoint {
  const x = HEX_SIZE * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r);
  const z = HEX_SIZE * (1.5 * r);
  return { x, z };
}
