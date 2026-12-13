import { expect, test } from "vitest";
import { HEX_SIZE, hexToPixel } from "../../../src/engine/hexGeometry";
import {
  DISC_SEGMENTS,
  TRAIL_LENGTH,
  TRAIL_WIDTH,
  getTrailEnds,
  getTrailMesh,
  getTrailPiece,
} from "../../../src/view/3d/trailGeometry";

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

test("the piece lies in the middle of the edge between two tiles", () => {
  const piece = getTrailPiece("0,0|1,0");
  expect(piece.x).toBeCloseTo(Math.sqrt(3) / 2);
  expect(piece.z).toBeCloseTo(0);
});

test("the piece runs perpendicular to the line between the tile centers", () => {
  for (const edge of ["0,0|1,0", "0,0|0,1", "0,0|-1,1", "2,-1|2,0"]) {
    const [a, b] = edge.split("|").map((tile) => {
      const [q, r] = tile.split(",").map(Number);
      return hexToPixel(q, r);
    });
    const [start, end] = getTrailEnds(getTrailPiece(edge));
    const along = { x: end.x - start.x, z: end.z - start.z };
    const between = { x: b.x - a.x, z: b.z - a.z };
    expect(along.x * between.x + along.z * between.z).toBeCloseTo(0);
  }
});

test("the length of the piece is the edge length", () => {
  const [start, end] = getTrailEnds(getTrailPiece("0,0|0,1"));
  expect(distance(start, end)).toBeCloseTo(HEX_SIZE);
  expect(TRAIL_LENGTH).toBe(HEX_SIZE);
});

test("the ends are the corners shared with the neighbors of the edge", () => {
  // corner between the tiles (0,0), (1,0) and (0,1): their centroid
  const tiles = [hexToPixel(0, 0), hexToPixel(1, 0), hexToPixel(0, 1)];
  const corner = {
    x: (tiles[0].x + tiles[1].x + tiles[2].x) / 3,
    z: (tiles[0].z + tiles[1].z + tiles[2].z) / 3,
  };
  const ends = getTrailEnds(getTrailPiece("0,0|1,0"));
  expect(Math.min(...ends.map((end) => distance(end, corner)))).toBeCloseTo(0);
});

test("pieces that meet have a disc at the same corner", () => {
  // the edges (0,0)|(1,0) and (0,0)|(0,1) both end at the corner of the three tiles
  const a = getTrailEnds(getTrailPiece("0,0|1,0"));
  const b = getTrailEnds(getTrailPiece("0,0|0,1"));
  const shared = a.filter((end) =>
    b.some((other) => distance(end, other) < 1e-9),
  );
  expect(shared).toHaveLength(1);
});

test("the mesh has a strip and a disc at each end", () => {
  const { positions, indices, normals } = getTrailMesh(TRAIL_WIDTH.narrow);
  const vertices = positions.length / 3;
  expect(vertices).toBe(4 + 2 * (DISC_SEGMENTS + 1));
  expect(indices.length / 3).toBe(2 + 2 * DISC_SEGMENTS);
  expect(Math.max(...indices)).toBe(vertices - 1);
  expect(normals).toHaveLength(positions.length);
  // flat: every point at height 0, every normal pointing up
  expect(positions.filter((_, i) => i % 3 === 1).every((y) => y === 0)).toBe(
    true,
  );
  expect(normals.filter((_, i) => i % 3 === 1).every((y) => y === 1)).toBe(
    true,
  );
});

test("the strip is as wide as the level and as long as the edge", () => {
  for (const level of ["narrow", "wide", "bikePath"] as const) {
    const { positions } = getTrailMesh(TRAIL_WIDTH[level]);
    const xs = positions.filter((_, i) => i % 3 === 0);
    const zs = positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(TRAIL_WIDTH[level]);
    // the discs reach half a width beyond the ends of the strip
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(
      TRAIL_LENGTH + TRAIL_WIDTH[level],
    );
  }
  expect(TRAIL_WIDTH.narrow).toBeCloseTo(0.08);
  expect(TRAIL_WIDTH.wide).toBeCloseTo(0.18);
});

test("a piece stays below 50 triangles", () => {
  expect(getTrailMesh(TRAIL_WIDTH.wide).indices.length / 3).toBeLessThan(50);
  expect(
    getTrailMesh(TRAIL_WIDTH.bikePath, true).indices.length / 3,
  ).toBeLessThan(50);
});

test("a bike path is 0.25 wide and has a center line above the strip", () => {
  expect(TRAIL_WIDTH.bikePath).toBeCloseTo(0.25);
  const plain = getTrailMesh(TRAIL_WIDTH.bikePath);
  expect(plain.lineVertices).toBe(0);
  const { positions, indices, lineVertices } = getTrailMesh(
    TRAIL_WIDTH.bikePath,
    true,
  );
  expect(lineVertices).toBe(4);
  expect(positions.length).toBe(plain.positions.length + 12);
  expect(indices.length).toBe(plain.indices.length + 6);
  const line = positions.slice(-12);
  expect(line.filter((_, i) => i % 3 === 1).every((y) => y > 0)).toBe(true);
  const zs = line.filter((_, i) => i % 3 === 2);
  expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(TRAIL_WIDTH.narrow);
});
