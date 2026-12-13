import { expect, test } from "vitest";
import { GRID_RADIUS, isOnBoard } from "../../../src/engine/board";
import {
  CANOPY_MAX_TRIANGLES,
  CONIFER_HEIGHT,
  getCanopyColor,
  getCanopyGeometry,
  getCanopyHeightFactor,
  DECIDUOUS_DOWN_SHARE,
  DECIDUOUS_RADIUS,
  MIN_TREE_DISTANCE_FACTOR,
  TREES_PER_TILE,
  TREE_RADIUS_FACTOR,
  TRUNK_HEIGHT,
  getCrownCenterHeight,
  getTileRotation,
  getTreePlacements,
  getTreeStates,
  pickTreePosition,
} from "../../../src/view/3d/forest";

const HEX = 1;

test("mature stands decide the mature trees, saplings take free placements", () => {
  expect(getTreeStates(3, 0)).toEqual(["tree", "tree", "tree", "tree", "tree"]);
  expect(getTreeStates(2, 1)).toEqual([
    "tree",
    "tree",
    "tree",
    "sapling",
    "none",
  ]);
  expect(getTreeStates(1, 2)).toEqual([
    "tree",
    "tree",
    "sapling",
    "sapling",
    "none",
  ]);
  expect(getTreeStates(0, 3)).toEqual([
    "sapling",
    "sapling",
    "sapling",
    "none",
    "none",
  ]);
  expect(getTreeStates(0, 0)).toEqual(Array(5).fill("none"));
});

function boardTiles() {
  const tiles = [];
  for (let q = -GRID_RADIUS; q <= GRID_RADIUS; q++) {
    for (let r = -GRID_RADIUS; r <= GRID_RADIUS; r++) {
      if (isOnBoard({ q, r })) {
        tiles.push({ q, r });
      }
    }
  }
  return tiles;
}

function minPairDistance(tile: { q: number; r: number }) {
  const trees = getTreePlacements(tile, HEX);
  let min = Infinity;
  for (let i = 0; i < trees.length; i++) {
    for (let j = i + 1; j < trees.length; j++) {
      min = Math.min(
        min,
        Math.hypot(trees[i].x - trees[j].x, trees[i].z - trees[j].z),
      );
    }
  }
  return min;
}

test("trees keep their distance on almost every tile", () => {
  const tiles = boardTiles();
  const tooClose = tiles.filter(
    (tile) => minPairDistance(tile) < MIN_TREE_DISTANCE_FACTOR * HEX,
  );
  // only tiles that needed the fallback may be too close
  expect(tooClose.length).toBeLessThanOrEqual(tiles.length * 0.02);
});

test("the last candidate is used when the distance cannot be kept", () => {
  const random = () => 0.5; // always the same candidate
  const first = pickTreePosition(random, HEX, []);
  const second = pickTreePosition(random, HEX, [first]);
  expect(second).toEqual(first);
});

test("a candidate with enough distance is used right away", () => {
  // the first candidate is at distance 0.7 and angle 180 degrees
  const values = [1, 0.5, 0.9, 0.9];
  const random = () => values.shift() ?? 0.5;
  const position = pickTreePosition(random, HEX, [{ x: 0.5, z: 0 }]);
  expect(position.x).toBeCloseTo(-0.7);
  expect(values).toHaveLength(2); // no second attempt
});

test("the tile rotation is a multiple of 60 degrees", () => {
  const values = new Set<number>();
  for (const tile of boardTiles()) {
    const rotation = getTileRotation(tile);
    expect(rotation).toBeGreaterThanOrEqual(0);
    expect(rotation).toBeLessThan(2 * Math.PI);
    const steps = rotation / (Math.PI / 3);
    expect(steps).toBeCloseTo(Math.round(steps));
    expect(getTileRotation(tile)).toBe(rotation);
    values.add(rotation);
  }
  expect(values.size).toBeGreaterThanOrEqual(4);
});

test("every tile gets 5 trees within 70 % of the hex radius", () => {
  for (const tile of boardTiles()) {
    const trees = getTreePlacements(tile, HEX);
    expect(trees).toHaveLength(TREES_PER_TILE);
    for (const tree of trees) {
      expect(Math.hypot(tree.x, tree.z)).toBeLessThanOrEqual(
        TREE_RADIUS_FACTOR * HEX + 1e-9,
      );
      expect(tree.scale).toBeGreaterThanOrEqual(0.8);
      expect(tree.scale).toBeLessThanOrEqual(1.2);
      expect(tree.rotation).toBeGreaterThanOrEqual(0);
      expect(tree.rotation).toBeLessThan(2 * Math.PI);
    }
  }
});

test("the same tile always gets the same trees", () => {
  expect(getTreePlacements({ q: 3, r: -2 }, HEX)).toEqual(
    getTreePlacements({ q: 3, r: -2 }, HEX),
  );
  expect(getTreePlacements({ q: 3, r: -2 }, HEX)).not.toEqual(
    getTreePlacements({ q: -2, r: 3 }, HEX),
  );
});

test("both tree kinds occur roughly equally across the board", () => {
  const kinds = boardTiles().flatMap((tile) =>
    getTreePlacements(tile, HEX).map((tree) => tree.kind),
  );
  const conifers = kinds.filter((kind) => kind === "conifer").length;
  expect(conifers).toBeGreaterThan(kinds.length * 0.4);
  expect(conifers).toBeLessThan(kinds.length * 0.6);
});

test("the placements scale with the hex radius", () => {
  const small = getTreePlacements({ q: 1, r: 1 }, 1);
  const large = getTreePlacements({ q: 1, r: 1 }, 2);
  expect(large[0].x).toBeCloseTo(small[0].x * 2);
});

test("the deciduous crown reaches at least a third of its radius into the trunk", () => {
  const lowest =
    getCrownCenterHeight("deciduous") - DECIDUOUS_DOWN_SHARE * DECIDUOUS_RADIUS;
  expect(lowest).toBeLessThanOrEqual(
    TRUNK_HEIGHT - DECIDUOUS_RADIUS / 3 + 1e-9,
  );
});

test("the canopy is a dome of at most 16 triangles with upward normals", () => {
  const { positions, normals, indices } = getCanopyGeometry(1);
  expect(indices.length / 3).toBeLessThanOrEqual(CANOPY_MAX_TRIANGLES);
  expect(indices.length / 3).toBe(6);
  expect(positions).toHaveLength(normals.length);
  expect(Math.max(...indices)).toBe(positions.length / 3 - 1);
  for (let i = 0; i < normals.length; i += 3) {
    expect(Math.hypot(normals[i], normals[i + 1], normals[i + 2])).toBeCloseTo(
      1,
    );
    expect(normals[i + 1]).toBeGreaterThan(0);
  }
  // irregular, within the hex, above the tile top
  const radii = positions.filter((_, i) => i % 3 === 0).map(Math.abs);
  expect(Math.max(...radii)).toBeLessThanOrEqual(1);
  expect(positions.filter((_, i) => i % 3 === 1).every((y) => y > 0)).toBe(
    true,
  );
  expect(new Set(positions.filter((_, i) => i % 9 === 1)).size).toBeGreaterThan(
    1,
  );
  expect(getCanopyGeometry(1)).toEqual(getCanopyGeometry(1));
});

test("the canopy height follows the mature stands", () => {
  expect([0, 1, 2, 3].map(getCanopyHeightFactor)).toEqual([0, 1 / 3, 2 / 3, 1]);
});

test("the canopy color follows the season look of the month", () => {
  // winter with snow: white
  for (const month of [11, 0, 1]) {
    expect(getCanopyColor(month)).toEqual([1, 1, 1]);
  }
  // March: dark conifer green mixed with bare grey-brown
  expect(getCanopyColor(2)).toEqual([0.25, 0.375, 0.25]);
  // in leaf: mixed green
  for (const month of [3, 4, 5, 6, 7]) {
    const [r, g, b] = getCanopyColor(month);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
  }
  expect(getCanopyColor(5)).toEqual([
    (0.1 + 0.45) / 2,
    (0.4 + 0.75) / 2,
    (0.2 + 0.3) / 2,
  ]);
  // autumn: the colors of the leaves
  expect(getCanopyColor(8)).toEqual([0.7, 0.72, 0.25]);
  expect(getCanopyColor(9)).toEqual([0.85, 0.5, 0.15]);
  expect(getCanopyColor(10)).toEqual([0.55, 0.35, 0.15]);
});

test("the conifer cone base sits on the trunk top", () => {
  const base = getCrownCenterHeight("conifer") - CONIFER_HEIGHT / 2;
  expect(base).toBeCloseTo(TRUNK_HEIGHT);
});
