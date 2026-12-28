import { deciduousTree, part, type FarmPart } from "./farms";
import {
  FLOOR_HEIGHT,
  TILE_CENTERS,
  TOWER_WIDTH,
  getGroundFloorParts,
} from "./highRise";

// The skyscraper stands on seven tiles like the high-rise (same tile centers,
// same ground floor with one wing per outer tile) and rises 50 floors of the
// high-rise floor height to 15 units. The tower narrows in two steps, each
// with a planted terrace.
export { TILE_CENTERS };
export const SKYSCRAPER_FLOORS = 50;
export const SKYSCRAPER_HEIGHT = SKYSCRAPER_FLOORS * FLOOR_HEIGHT;

// the sections of the tower from the bottom: first floor (inclusive), last
// floor (exclusive) and width
export const SKYSCRAPER_SECTIONS = [
  { from: 0, to: 25, width: TOWER_WIDTH },
  { from: 25, to: 40, width: 1.2 },
  { from: 40, to: SKYSCRAPER_FLOORS, width: 0.9 },
] as const;

type Section = (typeof SKYSCRAPER_SECTIONS)[number];

const ROOF_Y = SKYSCRAPER_HEIGHT + 0.03;

// one section: a light body with four timber posts, a window strip per floor
// on the front and back, vertical window bands on the sides (solar panels on
// the sides of the upper sections) and planted balconies every five floors
function section({ from, to, width }: Section, index: number): FarmPart[] {
  const bottom = from * FLOOR_HEIGHT;
  const height = (to - from) * FLOOR_HEIGHT;
  const mid = bottom + height / 2;
  const face = width / 2 + 0.01;
  const post = width / 2 - 0.01;
  const parts: FarmPart[] = [
    part("box", "white", [0, mid, 0], [width, height, width]),
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        part("box", "wood", [sx * post, mid, sz * post], [0.08, height, 0.08]),
      ),
    ),
  ];
  for (let floor = Math.max(from, 1); floor < to; floor++) {
    const y = floor * FLOOR_HEIGHT + 0.17;
    for (const sign of [-1, 1]) {
      parts.push(
        part(
          "box",
          "darkGlass",
          [0, y, sign * face],
          [width * 0.66, 0.14, 0.02],
        ),
      );
    }
  }
  for (const sign of [-1, 1]) {
    if (index === 0) {
      for (const z of [-0.4, 0.4]) {
        parts.push(
          part(
            "box",
            "darkGlass",
            [sign * face, mid, z],
            [0.02, height - 0.3, 0.2],
          ),
        );
      }
    } else {
      // solar panels on the upper facade, two per side, one above the other
      for (const k of [1, 2]) {
        parts.push(
          part(
            "box",
            "solar",
            [sign * (width / 2 + 0.02), bottom + (k * height) / 3, 0],
            [0.03, height / 3 - 0.25, width * 0.55],
          ),
        );
      }
    }
  }
  // planted balconies every five floors
  for (let floor = from + 5; floor < to; floor += 5) {
    const base = floor * FLOOR_HEIGHT;
    const slab = width + 0.2;
    const edge = slab / 2 - 0.02;
    parts.push(
      part("box", "wood", [0, base + 0.02, 0], [slab, 0.04, slab]),
      part("box", "plant", [0, base + 0.08, edge], [slab, 0.08, 0.04]),
      part("box", "plant", [0, base + 0.08, -edge], [slab, 0.08, 0.04]),
      part("box", "plant", [edge, base + 0.08, 0], [0.04, 0.08, slab - 0.08]),
      part("box", "plant", [-edge, base + 0.08, 0], [0.04, 0.08, slab - 0.08]),
    );
  }
  return parts;
}

// the planted terrace on top of a section: a slab as wide as the section below
// with a hedge on its outer edge and trees at the corners
function terrace({ to, width }: Section, next: Section): FarmPart[] {
  const y = to * FLOOR_HEIGHT;
  const edge = width / 2 - 0.03;
  const tree = (width + next.width) / 4;
  return [
    part("box", "moss", [0, y + 0.015, 0], [width, 0.03, width]),
    part("box", "plant", [0, y + 0.06, edge], [width, 0.06, 0.05]),
    part("box", "plant", [0, y + 0.06, -edge], [width, 0.06, 0.05]),
    part("box", "plant", [edge, y + 0.06, 0], [0.05, 0.06, width - 0.1]),
    part("box", "plant", [-edge, y + 0.06, 0], [0.05, 0.06, width - 0.1]),
    ...deciduousTree(tree, y + 0.03, tree),
    ...deciduousTree(-tree, y + 0.03, -tree),
  ];
}

// climbing plants up the front and side of the lower section and the entrance
function lowerFacade(): FarmPart[] {
  const face = TOWER_WIDTH / 2 + 0.01;
  return [
    part("box", "plant", [-0.55, 3.0, face + 0.015], [0.08, 5.6, 0.02]),
    part("box", "plant", [0.5, 2.2, face + 0.015], [0.08, 4.0, 0.02]),
    part("box", "plant", [face + 0.015, 3.6, -0.7], [0.02, 6.4, 0.08]),
    part("box", "plant", [-face - 0.015, 2.6, 0.7], [0.02, 4.8, 0.08]),
    part("box", "darkWood", [0, 0.2, face + 0.005], [0.4, 0.4, 0.02]),
    part("box", "wood", [0, 0.48, face + 0.08], [0.6, 0.04, 0.2]),
  ];
}

// the green roof garden on top: lawn, solar panels, shrubs and trees
function roof(): FarmPart[] {
  return [
    part("box", "moss", [0, SKYSCRAPER_HEIGHT + 0.015, 0], [0.96, 0.03, 0.96]),
    part(
      "box",
      "solar",
      [-0.2, ROOF_Y + 0.08, 0.22],
      [0.35, 0.03, 0.3],
      0,
      -0.3,
    ),
    part(
      "box",
      "solar",
      [0.2, ROOF_Y + 0.08, 0.22],
      [0.35, 0.03, 0.3],
      0,
      -0.3,
    ),
    ...[-0.3, 0, 0.3].map((x) =>
      part("sphere", "plant", [x, ROOF_Y + 0.08, -0.32], [0.2, 0.14, 0.2]),
    ),
    ...deciduousTree(0.3, ROOF_Y, -0.05),
    ...deciduousTree(-0.3, ROOF_Y, -0.05),
  ];
}

// Parts of the skyscraper relative to its center tile: a green tower of 50
// floors in three sections (planted balconies, solar panels on the upper
// facade, a planted terrace on each step, a roof garden) on the ground floor of
// the high-rise. Static, pure and deterministic. hexSize is the side length of
// a hex; the parts are designed for 1.
export function getSkyscraperLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    ...SKYSCRAPER_SECTIONS.flatMap(section),
    ...SKYSCRAPER_SECTIONS.slice(0, -1).flatMap((s, i) =>
      terrace(s, SKYSCRAPER_SECTIONS[i + 1]),
    ),
    ...lowerFacade(),
    ...roof(),
    ...getGroundFloorParts(),
  ];
  return parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
