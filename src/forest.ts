import type { HexCoordinates } from "./board";

export const TREES_PER_TILE = 5;
export const TREE_RADIUS_FACTOR = 0.7; // share of the hex radius that trees may use
export const MIN_TREE_DISTANCE_FACTOR = 0.3; // share of the hex radius between tree centers
const MAX_ATTEMPTS = 30; // per tree

export type TreeKind = "conifer" | "deciduous";

// tree dimensions in scene units, before the per-tree scale
export const TRUNK_HEIGHT = 0.3;
export const CONIFER_HEIGHT = 0.5;
export const DECIDUOUS_RADIUS = 0.22;
// share of its radius the deciduous IcoSphere (subdivisions: 1) reaches downwards,
// measured from the Babylon mesh (lowest vertex at ≈ -0.187 for radius 0.22)
export const DECIDUOUS_DOWN_SHARE = 0.85;

// the deciduous crown sinks into the trunk by this share of its radius
const DECIDUOUS_SINK_FACTOR = 1 / 3;

// height of the crown mesh center above the tile top, before scaling
export function getCrownCenterHeight(kind: TreeKind): number {
  if (kind === "conifer") {
    return TRUNK_HEIGHT + CONIFER_HEIGHT / 2;
  }
  return (
    TRUNK_HEIGHT +
    DECIDUOUS_RADIUS * (DECIDUOUS_DOWN_SHARE - DECIDUOUS_SINK_FACTOR)
  );
}

export type TreePlacement = {
  // offset from the tile center in scene units
  x: number;
  z: number;
  rotation: number; // around the Y axis, in radians
  scale: number; // uniform, 0.8 .. 1.2
  kind: TreeKind;
};

// scale of the sapling that grows on a free placement
export const SAPLING_SCALE = 0.4;

// number of mature trees shown for 0..3 mature stands (of the placements of the tile)
const TREES_BY_MATURE_STANDS = [0, 2, 3, 5];

export type TreeState = "tree" | "sapling" | "none";

// what each placement of a tile shows (in the order of getTreePlacements): the first
// placements hold the mature trees, each stand in its sapling phase puts one sapling
// on a free placement after them
export function getTreeStates(mature: number, saplings: number): TreeState[] {
  const trees = TREES_BY_MATURE_STANDS[mature];
  const grown = Math.min(saplings, TREES_PER_TILE - trees);
  return Array.from({ length: TREES_PER_TILE }, (_, i) =>
    i < trees ? "tree" : i < trees + grown ? "sapling" : "none",
  );
}

// small seeded PRNG (mulberry32)
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tileSeed({ q, r }: HexCoordinates): number {
  return (Math.imul(q, 73856093) ^ Math.imul(r, 19349663)) >>> 0;
}

// rotation of a hex tile around the Y axis: a multiple of 60 degrees, so the tile looks the same
export function getTileRotation(coords: HexCoordinates): number {
  return (tileSeed(coords) % 6) * (Math.PI / 3);
}

// random position within the tree area; rejection sampling keeps the distance to the others,
// the last candidate is used if no attempt satisfies it
export function pickTreePosition(
  random: () => number,
  hexRadius: number,
  others: { x: number; z: number }[],
): { x: number; z: number } {
  const minDistance = MIN_TREE_DISTANCE_FACTOR * hexRadius;
  let x = 0;
  let z = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // sqrt for a uniform distribution over the disc
    const distance = Math.sqrt(random()) * TREE_RADIUS_FACTOR * hexRadius;
    const angle = random() * 2 * Math.PI;
    x = Math.cos(angle) * distance;
    z = Math.sin(angle) * distance;
    if (others.every((o) => Math.hypot(o.x - x, o.z - z) >= minDistance)) {
      break;
    }
  }
  return { x, z };
}

// deterministic tree placements of a tile, hexRadius is the hex side length
export function getTreePlacements(
  coords: HexCoordinates,
  hexRadius: number,
): TreePlacement[] {
  const random = createRandom(tileSeed(coords));
  const trees: TreePlacement[] = [];
  for (let i = 0; i < TREES_PER_TILE; i++) {
    const { x, z } = pickTreePosition(random, hexRadius, trees);
    trees.push({
      x,
      z,
      rotation: random() * 2 * Math.PI,
      scale: 0.8 + random() * 0.4,
      kind: random() < 0.5 ? "conifer" : "deciduous",
    });
  }
  return trees;
}
