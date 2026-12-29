import { describe, expect, test } from "vitest";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import {
  HEX_SIZE,
  TILE_TOP,
  WATER_DEPTH,
  hexToPixel,
} from "../../../src/engine/hexGeometry";
import {
  FLAT_DEPTH,
  FOOTHILL_DEPTH,
  INNER_HEIGHT,
  GREY_DEPTH,
  MEADOW_COLOR,
  MEADOW_HEIGHT,
  NOISE_START_DEPTH,
  RIVER_WATER_HEIGHT,
  SNOW_COLOR,
  SNOW_HEIGHT,
  VALLEY_END_HEIGHT,
  VALLEY_LENGTH,
  createMountainData,
  getMountainHeight,
  getRiverColor,
} from "../../../src/view/3d/mountains";

const R = GRID_RADIUS;
const course = getRiverCourse(R);
const valleyX = hexToPixel(course[0].q, course[0].r).x;
const edgeZ = -1.5 * R;
const height = (x: number, z: number) => getMountainHeight(x, z, R, course);
// z of a depth behind the tile corners
const zAt = (depth: number) => -(1.5 * R + HEX_SIZE + depth);
const data = createMountainData(R, course);
const vertices = Array.from({ length: data.positions.length / 3 }, (_, i) => {
  const x = data.positions[3 * i];
  const y = data.positions[3 * i + 1];
  const z = data.positions[3 * i + 2];
  return {
    x,
    y,
    z,
    depth: -z - (1.5 * R + HEX_SIZE),
    color: data.colors.slice(4 * i, 4 * i + 3),
  };
});
// the flat facets: three vertices, one colour
const facets = Array.from({ length: data.indices.length / 3 }, (_, i) => {
  const [a, b, c] = data.indices
    .slice(3 * i, 3 * i + 3)
    .map((n) => vertices[n]);
  const depth = (a.depth + b.depth + c.depth) / 3;
  return {
    x: (a.x + b.x + c.x) / 3,
    depth,
    height: (a.y + b.y + c.y) / 3,
    color: a.color,
  };
});
const isGrey = (color: number[]) =>
  Math.max(...color) - Math.min(...color) <= 0.1;
const isMeadow = (color: number[]) => color[1] > color[0] + 0.05;
const isSnow = (color: number[]) => color[2] >= color[0] && color[0] > 0.6;
// a sample of the sector in steps of 0.5
const samples: { x: number; z: number }[] = [];
for (let z = edgeZ; z > -100; z -= 0.5) {
  for (let x = -50; x <= 50; x += 0.5) {
    if (Math.hypot(x, z) <= 100) {
      samples.push({ x, z });
    }
  }
}
const inSector = (x: number, z: number) => Math.abs(x) <= -z / Math.sqrt(3);

describe("border of the range", () => {
  test("is irregular at both ends, without a regular staircase", () => {
    // distance of a facet center to the sector boundary, positive inside
    const inside = (facet: { x: number; depth: number }) =>
      0.5 * (facet.depth + 1.5 * R + HEX_SIZE) -
      (Math.sqrt(3) / 2) * Math.abs(facet.x);
    for (const side of [-1, 1]) {
      const offsets: number[] = [];
      for (let row = 0; row < 10; row++) {
        const from = row * 1.5;
        const rock = facets.filter(
          (f) =>
            Math.sign(f.x) === side && f.depth >= from && f.depth < from + 1.5,
        );
        expect(rock.length).toBeGreaterThan(0);
        const outermost = Math.min(...rock.map(inside));
        offsets.push(Math.round(outermost));
        for (const f of rock) {
          expect(f.x * f.x + (f.depth + 1.5 * R + HEX_SIZE) ** 2).toBeLessThan(
            100 ** 2,
          );
        }
      }
      expect(new Set(offsets).size).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("height", () => {
  test("is deterministic", () => {
    expect(height(3, zAt(40))).toBe(height(3, zAt(40)));
    expect(createMountainData(R, course)).toEqual(data);
  });

  test("is flat just below the tiles in the inner part", () => {
    expect(INNER_HEIGHT).toBeCloseTo(TILE_TOP - 0.01);
    for (const x of [-20, -5, 0, 14, 20]) {
      for (const depth of [-1, 0, 1, FLAT_DEPTH - 0.01]) {
        expect(height(x, zAt(depth))).toBeCloseTo(INNER_HEIGHT);
      }
    }
  });

  test("the relief up to a depth of 8 is the same as before the ridges", () => {
    // away from the sector boundaries
    for (const x of [-10, -5, 5, 10].filter(
      (x) => Math.abs(x - valleyX) > 14,
    )) {
      for (let depth = FLAT_DEPTH; depth <= NOISE_START_DEPTH; depth += 0.5) {
        const t = (depth - FLAT_DEPTH) / (FOOTHILL_DEPTH - FLAT_DEPTH);
        expect(height(x, zAt(depth))).toBeCloseTo(
          INNER_HEIGHT + (10 - INNER_HEIGHT) * t ** 1.3,
          6,
        );
      }
    }
  });

  test("the ridges rise behind a depth of 8 and the highest peak is 35 to 45 high", () => {
    expect(height(14, zAt(15))).toBeGreaterThan(height(14, zAt(5)));
    const heights = samples.map(({ x, z }) => height(x, z));
    expect(Math.max(...heights)).toBeLessThanOrEqual(45);
    expect(Math.max(...heights)).toBeGreaterThanOrEqual(35);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(0);
  });

  test("has several distinct peaks", () => {
    const peaks = samples.filter(({ x, z }) => height(x, z) > 30);
    const xs = new Set(peaks.map(({ x }) => Math.round(x / 10)));
    expect(xs.size).toBeGreaterThanOrEqual(3);
  });

  test("falls to 0 at the sector boundaries", () => {
    for (const depth of [8, 20, 40, 50]) {
      const z = zAt(depth);
      const edge = -z / Math.sqrt(3);
      expect(height(edge, z)).toBeCloseTo(0);
      expect(height(-edge, z)).toBeCloseTo(0);
      expect(height(edge + 5, z)).toBe(0);
      expect(height(edge - 4, z)).toBeGreaterThan(0);
    }
    expect(height(0, zAt(48))).toBeGreaterThan(35);
  });

  test("the three mountain rows are flat at tile height, also beside the valley", () => {
    for (const r of [-31, -32, -33]) {
      for (let q = -10; q <= 40; q++) {
        const { x, z } = hexToPixel(q, r);
        if (!inSector(x, z) || Math.abs(x - valleyX) < 2) continue;
        expect(height(x, z)).toBeCloseTo(INNER_HEIGHT, 6);
      }
    }
  });

  test("flat ground up to the boundary in the inner part", () => {
    const z = zAt(1);
    expect(inSector(25, z)).toBe(true);
    expect(height(25, z)).toBeCloseTo(INNER_HEIGHT);
  });
});

describe("valley", () => {
  test("the valley floor is lower than the relief on both sides", () => {
    // behind the flat mountain rows
    for (let along = 8; along <= VALLEY_LENGTH - 1; along += 1) {
      const z = edgeZ - along;
      const floor = height(valleyX, z);
      expect(floor).toBeLessThan(height(valleyX - 10, z));
      expect(floor).toBeLessThan(height(valleyX + 10, z));
    }
  });

  test("the valley floor rises from the water height to about 8", () => {
    expect(RIVER_WATER_HEIGHT).toBeCloseTo(TILE_TOP - WATER_DEPTH);
    // at the board edge (the outer tile corners) the floor is just below the water surface
    expect(height(valleyX, zAt(0))).toBeCloseTo(RIVER_WATER_HEIGHT - 0.01);
    expect(height(valleyX, edgeZ - VALLEY_LENGTH)).toBeCloseTo(
      VALLEY_END_HEIGHT,
    );
    let previous = 0;
    for (let along = 5; along <= VALLEY_LENGTH; along += 5) {
      const floor = height(valleyX, edgeZ - along);
      expect(floor).toBeGreaterThan(previous);
      previous = floor;
    }
  });

  test("the valley floor is as wide as a tile at the edge and narrows", () => {
    const wide = Math.sqrt(3) * HEX_SIZE;
    const at = (along: number, dx: number) =>
      height(valleyX + dx, edgeZ - along);
    // flat floor within the tile width, rising slopes beside it
    expect(at(10, 0)).toBeLessThan(at(10, wide));
    expect(at(25, 0)).toBeLessThan(at(25, 3));
    expect(at(0, wide)).toBeLessThanOrEqual(at(0, 0) + 0.05);
  });

  test("the floor and the mesh stay below the water surface of the first river tile", () => {
    const halfTile = (Math.sqrt(3) / 2) * HEX_SIZE;
    for (let z = edgeZ; z >= edgeZ - HEX_SIZE; z -= 0.1) {
      for (let dx = -halfTile; dx <= halfTile; dx += 0.1) {
        expect(height(valleyX + dx, z)).toBeLessThan(RIVER_WATER_HEIGHT);
      }
    }
    // the grid vertices around the tile, so the interpolated triangles stay below as well
    const around = vertices.filter(
      (v) => Math.abs(v.x - valleyX) < 1.6 && v.z > edgeZ - 1.6,
    );
    expect(around.length).toBeGreaterThanOrEqual(6);
    for (const v of around) expect(v.y).toBeLessThan(RIVER_WATER_HEIGHT);
  });

  test("the valley ends behind its end", () => {
    const end = height(valleyX, edgeZ - VALLEY_LENGTH - 6);
    expect(end).toBeGreaterThan(VALLEY_END_HEIGHT + 1);
  });
});

describe("mesh data", () => {
  test("is a closed set of triangles below the budget", () => {
    expect(data.indices.length % 3).toBe(0);
    expect(data.indices.length / 3).toBeLessThan(4000);
    expect(data.positions.length).toBe(data.normals.length);
    expect(data.colors.length / 4).toBe(data.positions.length / 3);
    expect(Math.max(...data.indices)).toBe(vertices.length - 1);
    for (const v of vertices) expect(Math.hypot(v.x, v.z)).toBeLessThan(100.01);
  });

  test("no triangle lies flat at height 0 (it would fight with the ground)", () => {
    for (let i = 0; i < data.indices.length; i += 3) {
      const heights = data.indices.slice(i, i + 3).map((n) => vertices[n].y);
      expect(Math.max(...heights)).toBeGreaterThan(0);
    }
  });

  test("triangles face up", () => {
    // in a left-handed system the standard cross product of a front face points down
    for (let i = 0; i < data.indices.length; i += 3) {
      const [a, b, c] = data.indices.slice(i, i + 3).map((n) => vertices[n]);
      const normalY = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      expect(normalY).toBeLessThan(0);
    }
  });

  test("normals have unit length and point up", () => {
    for (let i = 0; i < vertices.length; i++) {
      const [x, y, z] = data.normals.slice(3 * i, 3 * i + 3);
      expect(Math.hypot(x, y, z)).toBeCloseTo(1);
      expect(y).toBeGreaterThan(0);
    }
  });

  test("the three vertices of every triangle have the same color and normal", () => {
    expect(data.indices.length).toBeGreaterThan(0);
    for (let i = 0; i < data.indices.length; i += 3) {
      const [a, b, c] = data.indices.slice(i, i + 3);
      for (const n of [b, c]) {
        expect(data.colors.slice(4 * n, 4 * n + 4)).toEqual(
          data.colors.slice(4 * a, 4 * a + 4),
        );
        expect(data.normals.slice(3 * n, 3 * n + 3)).toEqual(
          data.normals.slice(3 * a, 3 * a + 3),
        );
      }
    }
    // no vertex is shared between triangles
    expect(new Set(data.indices).size).toBe(data.indices.length);
  });

  test("the grid spacing is about 1.5 and starts at the edge row", () => {
    const rows = [...new Set(vertices.map((v) => v.z))].sort((a, b) => b - a);
    expect(rows[0]).toBeCloseTo(edgeZ);
    expect(rows[0] - rows[1]).toBeCloseTo(1.5);
  });

  test("the facets on the three mountain rows are grey rock", () => {
    const inner = facets.filter(
      (f) => f.depth < FLAT_DEPTH && Math.abs(f.x - valleyX) > 3,
    );
    expect(inner.length).toBeGreaterThan(10);
    for (const f of inner) {
      expect(isGrey(f.color)).toBe(true);
    }
    // up to GREY_DEPTH there is no green
    for (const f of facets.filter(
      (f) => f.depth < GREY_DEPTH && Math.abs(f.x - valleyX) > 3,
    )) {
      expect(isGrey(f.color)).toBe(true);
    }
  });

  test("meadow and rock patches share the slopes up to a height of 15", () => {
    const low = facets.filter(
      (f) =>
        f.depth > NOISE_START_DEPTH &&
        f.height < MEADOW_HEIGHT &&
        Math.abs(f.x - valleyX) > 3,
    );
    expect(low.length).toBeGreaterThan(100);
    const meadow = low.filter((f) => isMeadow(f.color));
    const rock = low.filter((f) => !isMeadow(f.color));
    expect(meadow.length).toBeGreaterThanOrEqual(0.2 * low.length);
    expect(rock.length).toBeGreaterThanOrEqual(0.2 * low.length);
    // meadow shades are the meadow color times a baked light
    for (const f of meadow) {
      expect(f.color[1] / f.color[0]).toBeCloseTo(
        MEADOW_COLOR[1] / MEADOW_COLOR[0],
        5,
      );
    }
    // above the meadow there is only rock
    for (const f of facets.filter((f) => f.height > MEADOW_HEIGHT)) {
      expect(isMeadow(f.color)).toBe(false);
    }
  });

  test("there is snow above a height of 25 and none below", () => {
    const away = facets.filter((f) => Math.abs(f.x - valleyX) > 3);
    const snow = away.filter((f) => isSnow(f.color));
    expect(snow.length).toBeGreaterThan(5);
    for (const f of snow) expect(f.height).toBeGreaterThan(SNOW_HEIGHT);
    // steep facets stay rock
    expect(
      away.filter((f) => f.height > SNOW_HEIGHT && !isSnow(f.color)).length,
    ).toBeGreaterThan(0);
    expect(SNOW_COLOR[2]).toBeGreaterThan(SNOW_COLOR[0]);
  });

  test("the facets differ in brightness by their light", () => {
    const rock = facets.filter((f) => f.height > 16 && f.height < SNOW_HEIGHT);
    const reds = rock.map((f) => f.color[0]);
    expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(0.15);
  });

  test("the mountain stream is a narrow band that narrows uphill and ends", () => {
    const water = getRiverColor();
    const isWater = (color: number[]) =>
      color.every((value, i) => Math.abs(value - water[i]) < 1e-6);
    const river = facets.filter((f) => isWater(f.color));
    const along = (f: { depth: number }) => f.depth + HEX_SIZE;
    expect(river.length).toBeGreaterThan(10);
    for (const f of river) {
      expect(Math.abs(f.x - valleyX)).toBeLessThan(1.1);
      expect(along(f)).toBeLessThan(VALLEY_LENGTH);
      expect(along(f)).toBeGreaterThanOrEqual(0);
    }
    const widest = (from: number, to: number) =>
      Math.max(
        ...river
          .filter((f) => along(f) >= from && along(f) < to)
          .map((f) => Math.abs(f.x - valleyX)),
      );
    expect(widest(0, 5)).toBeGreaterThan(widest(18, 25));
    // the facets beside the stream are not water
    const beside = facets.filter(
      (f) =>
        Math.abs(f.x - valleyX) > 2 &&
        Math.abs(f.x - valleyX) < 4 &&
        f.depth < 20,
    );
    expect(beside.length).toBeGreaterThan(10);
    for (const f of beside) expect(isWater(f.color)).toBe(false);
  });
});
