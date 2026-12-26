import { expect, test } from "vitest";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import { hexToPixel } from "../../../src/engine/hexGeometry";
import {
  DECK_HALF_LENGTH,
  DECK_TOP,
  getBridgeLayout,
  getBridgeRotation,
} from "../../../src/view/3d/bridge";

const course = getRiverCourse(GRID_RADIUS);

test("the layout is deterministic and uses palette colors", () => {
  const layout = getBridgeLayout(1);
  expect(getBridgeLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
  expect(layout.some((p) => p.color === "plank")).toBe(true);
  expect(layout.some((p) => p.color === "stone")).toBe(true);
});

test("every part stays inside the tile footprint", () => {
  for (const part of getBridgeLayout(1)) {
    for (const [sx, sz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const corner = rotateY(
        { x: (sx * part.width) / 2, z: (sz * part.depth) / 2 },
        part.rotation,
      );
      expect(Math.hypot(part.x + corner.x, part.z + corner.z)).toBeLessThan(
        0.87,
      );
    }
  }
});

test("the deck spans from bank to bank along X", () => {
  const planks = getBridgeLayout(1).filter((p) => p.color === "plank");
  const ends = planks.map((p) => p.x);
  expect(Math.min(...ends) - p0Length(planks) / 2).toBeCloseTo(
    -DECK_HALF_LENGTH,
    1,
  );
  expect(Math.max(...ends) + p0Length(planks) / 2).toBeCloseTo(
    DECK_HALF_LENGTH,
    1,
  );
  // across the river the deck is a single narrow strip
  expect(planks.every((p) => p.z === 0)).toBe(true);
  // stone abutments on both banks
  const stones = getBridgeLayout(1).filter((p) => p.color === "stone");
  expect(stones.some((p) => p.x < 0)).toBe(true);
  expect(stones.some((p) => p.x > 0)).toBe(true);
});

function p0Length(planks: { depth: number }[]): number {
  return planks[0].depth;
}

test("the deck is slightly arched and its center is at walker height", () => {
  const planks = getBridgeLayout(1).filter((p) => p.color === "plank");
  const tops = planks.map((p) => p.y + p.height / 2);
  const highest = Math.max(...tops);
  expect(highest).toBeCloseTo(DECK_TOP, 1);
  expect(Math.min(...tops)).toBeLessThan(highest);
  // rising to the center, falling after it
  const left = planks.filter((p) => p.x < 0);
  const right = planks.filter((p) => p.x > 0);
  expect(left.every((p) => p.tilt < 0)).toBe(true);
  expect(right.every((p) => p.tilt > 0)).toBe(true);
});

test("there are railings on both sides", () => {
  const rails = getBridgeLayout(1).filter((p) => p.color === "wood");
  expect(rails.some((p) => p.z > 0)).toBe(true);
  expect(rails.some((p) => p.z < 0)).toBe(true);
});

test("the deck lies across the river on every river tile", () => {
  course.forEach((tile, i) => {
    const previous = hexToPixel(
      course[Math.max(i - 1, 0)].q,
      course[Math.max(i - 1, 0)].r,
    );
    const next = hexToPixel(
      course[Math.min(i + 1, course.length - 1)].q,
      course[Math.min(i + 1, course.length - 1)].r,
    );
    const flow = { x: next.x - previous.x, z: next.z - previous.z };
    const deck = rotateY({ x: 1, z: 0 }, getBridgeRotation(tile));
    expect(deck.x * flow.x + deck.z * flow.z).toBeCloseTo(0);
  });
  // the orientation differs between a straight and a bent tile
  expect(
    new Set(course.map((tile) => getBridgeRotation(tile).toFixed(3))).size,
  ).toBeGreaterThan(1);
});

test("the model stays within the budget", () => {
  const layout = getBridgeLayout(1);
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
  // one opaque mesh: no glass, no glow
  expect(layout.some((p) => p.color === "glass")).toBe(false);
});

test("the layout scales with the hex size", () => {
  const small = getBridgeLayout(1);
  getBridgeLayout(2).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});
