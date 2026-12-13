import type { HexCoordinates } from "../../engine/board";
import type { Rgb } from "./groundColors";
import { getForestSeasonLook } from "./seasons";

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

// ---- canopy: the far look of a forest tile (one gently domed, slightly irregular hex) ----

export const CANOPY_MAX_TRIANGLES = 16;
const CANOPY_EDGE_HEIGHT = 0.3; // height of the rim above the tile top
const CANOPY_TOP_HEIGHT = 0.8; // height of the dome center, about the tree tops
const CANOPY_RADIUS_FACTOR = 0.95; // share of the hex radius the rim reaches

export type CanopyGeometry = {
  // flat shaded: three own vertices per triangle, positions relative to the tile center
  // with y above the tile top
  positions: number[];
  normals: number[];
  indices: number[];
};

// the canopy of a tile: a dome of six triangles over a slightly irregular hex rim
export function getCanopyGeometry(hexRadius: number): CanopyGeometry {
  const random = createRandom(0xca209);
  const rim = Array.from({ length: 6 }, (_, i) => {
    const angle = ((i + (random() - 0.5) * 0.3) * Math.PI) / 3;
    const radius = hexRadius * CANOPY_RADIUS_FACTOR * (0.85 + random() * 0.15);
    return [
      Math.cos(angle) * radius,
      CANOPY_EDGE_HEIGHT * (0.9 + random() * 0.2),
      Math.sin(angle) * radius,
    ];
  });
  const top = [
    (random() - 0.5) * 0.1 * hexRadius,
    CANOPY_TOP_HEIGHT,
    (random() - 0.5) * 0.1 * hexRadius,
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % 6];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const at = [top[0] - a[0], top[1] - a[1], top[2] - a[2]];
    // the face normal, flipped to point up (the dome only has upward faces)
    const cross = [
      ab[1] * at[2] - ab[2] * at[1],
      ab[2] * at[0] - ab[0] * at[2],
      ab[0] * at[1] - ab[1] * at[0],
    ];
    const scale = Math.sign(cross[1]) / Math.hypot(...cross);
    const normal = cross.map((n) => n * scale);
    for (const point of [a, b, top]) {
      indices.push(positions.length / 3);
      positions.push(...point);
      normals.push(...normal);
    }
  });
  return { positions, normals, indices };
}

// height of the canopy relative to its full height for 0..3 mature stands (0: hidden)
export function getCanopyHeightFactor(mature: number): number {
  return mature / 3;
}

const BARE_RGB: Rgb = [0.4, 0.35, 0.3]; // grey-brown of bare branches
const mix = (a: Rgb, b: Rgb): Rgb => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
  (a[2] + b[2]) / 2,
];

// instance color of the canopy of a tile in a month (0 = January): the season look of its
// crowns; white while the floor shows snow, dark conifer green mixed with bare grey-brown when
// the deciduous trees are bare, mixed green in leaf and the deciduous color in autumn
export function getCanopyColor(month: number): Rgb {
  const look = getForestSeasonLook(month);
  if (look.snow) return look.floor;
  if (look.deciduous === null) return mix(look.conifer, BARE_RGB);
  return month >= 8 ? look.deciduous : mix(look.conifer, look.deciduous);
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
