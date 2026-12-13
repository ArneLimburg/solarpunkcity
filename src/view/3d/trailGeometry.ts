import { HEX_SIZE, hexToPixel } from "../../engine/hexGeometry";
import type { TrailLevel } from "../walking/trails";

// Geometry of the wear trails (pure): a trail edge is one piece, a flat strip
// along the edge with a round disc at each end, so that bends and junctions of
// neighboring pieces look closed (the discs of pieces that meet overlap).

// width of the strip per level
export const TRAIL_WIDTH: Record<Exclude<TrailLevel, "none">, number> = {
  narrow: 0.08,
  wide: 0.18,
  bikePath: 0.25,
};
// the center line of a bike path: width and height above the strip
export const CENTER_LINE_WIDTH = 0.02;
export const CENTER_LINE_LIFT = 0.002;
// the strip length is the edge length
export const TRAIL_LENGTH = HEX_SIZE;
// corners of the polygon of a disc
export const DISC_SEGMENTS = 12;

export type TrailPiece = {
  // middle of the edge
  x: number;
  z: number;
  // rotation about the y axis that turns the local x axis onto the edge
  angle: number;
};

// a point on the ground plane
export type GroundPoint = { x: number; z: number };

function parseTile(text: string) {
  const [q, r] = text.split(",").map(Number);
  return hexToPixel(q, r);
}

// position and orientation of the piece of an edge key ("q,r|q,r")
export function getTrailPiece(edge: string): TrailPiece {
  const [a, b] = edge.split("|").map(parseTile);
  // the edge is perpendicular to the line between the two tile centers
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return {
    x: (a.x + b.x) / 2,
    z: (a.z + b.z) / 2,
    angle: Math.atan2(dx, dz),
  };
}

// the two corners of a piece, where its discs lie
export function getTrailEnds(piece: TrailPiece): [GroundPoint, GroundPoint] {
  const half = TRAIL_LENGTH / 2;
  const dx = Math.cos(piece.angle) * half;
  const dz = -Math.sin(piece.angle) * half;
  return [
    { x: piece.x - dx, z: piece.z - dz },
    { x: piece.x + dx, z: piece.z + dz },
  ];
}

// the base mesh of a level (around the origin, along the x axis, at height 0)
// with a center line, a thin strip (the last `lineVertices` vertices) lies just above it
export function getTrailMesh(
  width: number,
  centerLine = false,
): {
  positions: number[];
  indices: number[];
  normals: number[];
  lineVertices: number;
} {
  const half = TRAIL_LENGTH / 2;
  const radius = width / 2;
  const positions = [
    -half,
    0,
    -radius,
    half,
    0,
    -radius,
    half,
    0,
    radius,
    -half,
    0,
    radius,
  ];
  // viewed from above (clockwise in the left-handed scene)
  const indices = [0, 2, 1, 0, 3, 2];
  for (const center of [-half, half]) {
    const first = positions.length / 3;
    positions.push(center, 0, 0);
    for (let i = 0; i < DISC_SEGMENTS; i++) {
      const angle = (2 * Math.PI * i) / DISC_SEGMENTS;
      positions.push(
        center + Math.cos(angle) * radius,
        0,
        Math.sin(angle) * radius,
      );
    }
    for (let i = 0; i < DISC_SEGMENTS; i++) {
      indices.push(first, first + 1 + ((i + 1) % DISC_SEGMENTS), first + 1 + i);
    }
  }
  let lineVertices = 0;
  if (centerLine) {
    const first = positions.length / 3;
    const line = CENTER_LINE_WIDTH / 2;
    const y = CENTER_LINE_LIFT;
    positions.push(
      -half,
      y,
      -line,
      half,
      y,
      -line,
      half,
      y,
      line,
      -half,
      y,
      line,
    );
    indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
    lineVertices = 4;
  }
  const normals = positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  return { positions, indices, normals, lineVertices };
}
