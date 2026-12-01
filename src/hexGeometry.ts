import type { HexCoordinates } from "./board";

export const HEX_SIZE = 1; // side length of hex (in scene units)

export const TILE_TOP = 0.1; // y of the top surface of a hex tile
export const WATER_DEPTH = 0.05; // how far the water surface lies below the land tiles

export const tileKey = (coords: HexCoordinates) => `${coords.q},${coords.r}`;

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
