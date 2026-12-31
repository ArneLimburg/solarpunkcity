import { deciduousTree, part, rotateY, type FarmPart } from "./farms";
import { APARTMENT_FACILITIES, getFacilityFront } from "./apartment";

// The high-rise stands on seven tiles (center and ring). Distances are in units
// of the hex side length; the tile centers of the ring are at sqrt(3) from the
// center (east, west) and at (+-sqrt(3) / 2, +-1.5) (diagonals).
const SQRT3 = Math.sqrt(3);
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: 0, z: 0 },
  { x: SQRT3, z: 0 },
  { x: -SQRT3, z: 0 },
  { x: SQRT3 / 2, z: 1.5 },
  { x: -SQRT3 / 2, z: 1.5 },
  { x: SQRT3 / 2, z: -1.5 },
  { x: -SQRT3 / 2, z: -1.5 },
];

export const FLOORS = 15;
// same floor height as the apartment building
export const FLOOR_HEIGHT = 0.3;
export const TOWER_WIDTH = 1.5;
export const TOWER_HEIGHT = FLOORS * FLOOR_HEIGHT;
export const WING_HEIGHT = 0.4;
const FACE = TOWER_WIDTH / 2 + 0.01; // distance of facade details from the center
const ROOF_Y = TOWER_HEIGHT + 0.03;

// A wing is an axis-aligned box on one outer tile: east and west wings reach
// from the tower to the outer edge of their tile, the diagonal ones from the
// front or back of the tower. `front` is the outer face (axis and sign).
type Wing = {
  x: number;
  z: number;
  width: number;
  depth: number;
  front: { axis: "x" | "z"; sign: 1 | -1 };
  // center of the outer tile the wing stands on, relative to the center
  tile: { x: number; z: number };
};

function wings(): Wing[] {
  const sides = [-1, 1] as const;
  return [
    ...sides.map(
      (sign): Wing => ({
        x: sign * 1.566,
        z: 0,
        width: 1.532,
        depth: 0.8,
        front: { axis: "x", sign },
        tile: { x: sign * SQRT3, z: 0 },
      }),
    ),
    ...sides.flatMap((sx) =>
      sides.map(
        (sz): Wing => ({
          x: (sx * SQRT3) / 2,
          z: sz * 1.25,
          width: 1,
          depth: 1.6,
          front: { axis: "z", sign: sz },
          tile: { x: (sx * SQRT3) / 2, z: sz * 1.5 },
        }),
      ),
    ),
  ];
}

// the six facilities of the ground floor; each stands in the wing of its tile
// index (`PlacedBuilding.tile`, 0 to 5)
export const HIGH_RISE_FACILITIES = [
  ...APARTMENT_FACILITIES,
  "Cinema",
] as const;
export type HighRiseFacility = (typeof HIGH_RISE_FACILITIES)[number];

// the front of a cinema (wall-relative, hexSize 1): window between two film
// posters under a canopy with a glowing sign
function cinemaFront(): FarmPart[] {
  return [
    part("box", "darkWood", [0, 0.12, 0.015], [0.5, 0.22, 0.02]),
    part("box", "glass", [0, 0.12, 0.025], [0.44, 0.17, 0.02]),
    part("box", "plank", [0, 0.275, 0.1], [0.76, 0.03, 0.2]),
    part("box", "glow", [0, 0.34, 0.02], [0.5, 0.06, 0.02]),
    part("box", "poppy", [-0.34, 0.14, 0.015], [0.1, 0.16, 0.02]),
    part("box", "sunflower", [0.34, 0.14, 0.015], [0.1, 0.16, 0.02]),
    part("box", "glowCyan", [-0.34, 0.24, 0.025], [0.06, 0.02, 0.02]),
    part("box", "glowYellow", [0.34, 0.24, 0.025], [0.06, 0.02, 0.02]),
  ];
}

// the wall-relative parts of the front of a facility (hexSize 1), shared with
// the residential tower
export function getFacilityFrontParts(facility: HighRiseFacility): FarmPart[] {
  return facility === "Cinema" ? cinemaFront() : getFacilityFront(facility);
}

// the wing of a tile index (0 to 5, one per outer tile: west, east, then the
// four diagonal ones)
const getWing = (tile: number) => wings()[tile];

// the turn that puts "outwards" (+Z) of a wall-relative part on the outer face
export function getFrontAngle({ axis, sign }: Wing["front"]): number {
  return axis === "z" ? (sign === 1 ? 0 : Math.PI) : (sign * Math.PI) / 2;
}

// the tile of a wing (center relative to the center tile)
export function getHighRiseWingTile(tile: number) {
  return getWing(tile).tile;
}

// the position of the outer face of the wing (center of the wall)
function getFacePoint(wing: Wing) {
  const { axis, sign } = wing.front;
  return axis === "x"
    ? { x: wing.x + sign * (wing.width / 2), z: wing.z }
    : { x: wing.x, z: wing.z + sign * (wing.depth / 2) };
}

// Parts of the front of a facility, built once per facility type relative to
// the outer face of a wall (+Z outwards) and shared by every high-rise and
// every wing; each instance is moved to the wing of the facility's tile
// (`getHighRiseFrontPlacement`). They stay inside the tile of the wing and
// replace the plain window of the wing. Static, pure and deterministic.
export function getHighRiseFrontLayout(
  hexSize: number,
  facility: HighRiseFacility,
): FarmPart[] {
  // wall-colored backing that hides the plain window of the wing
  const backing = part("box", "plank", [0, 0.22, 0.012], [0.82, 0.28, 0.01]);
  return [backing, ...getFacilityFrontParts(facility)].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}

// where the front of the facility on a tile index (0 to 5) stands, relative to
// the high-rise center (hexSize 1): the point on the outer face of its wing
// and the turn that puts "outwards" on it
export function getHighRiseFrontPlacement(tile: number) {
  const wing = getWing(tile);
  return { ...getFacePoint(wing), angle: getFrontAngle(wing.front) };
}

// where the visitors of the facility on a tile index stand (relative to the
// high-rise center, hexSize 1): in front of its wing, inside its tile, facing
// the front
export function getHighRiseVisitorSpots(tile: number) {
  const wing = getWing(tile);
  const angle = getFrontAngle(wing.front);
  const face = getFacePoint(wing);
  const local = [
    { x: -0.3, z: 0.2 },
    { x: 0, z: 0.2 },
    { x: 0.3, z: 0.2 },
    { x: -0.15, z: 0.25 },
    { x: 0.15, z: 0.25 },
  ];
  return {
    spots: local.map((spot) => {
      const moved = rotateY(spot, angle);
      return { x: face.x + moved.x, z: face.z + moved.z };
    }),
    // looking at the front: the direction inwards
    heading: angle + Math.PI,
  };
}

// one wing of the ground floor: a plain common room with a large window front
// on the outer face (a facility replaces it later), a green roof with a tree
// and a bench
function wing({ x, z, width, depth, front }: Wing): FarmPart[] {
  const roofY = WING_HEIGHT + 0.02;
  const window: FarmPart =
    front.axis === "x"
      ? part(
          "box",
          "darkGlass",
          [x + front.sign * (width / 2 + 0.005), 0.22, z],
          [0.01, 0.26, 0.6],
        )
      : part(
          "box",
          "darkGlass",
          [x, 0.22, z + front.sign * (depth / 2 + 0.005)],
          [0.8, 0.26, 0.01],
        );
  const treeAt = front.axis === "x" ? 0.35 : 0.3;
  return [
    part("box", "plank", [x, WING_HEIGHT / 2, z], [width, WING_HEIGHT, depth]),
    part("box", "moss", [x, roofY, z], [width, 0.04, depth]),
    window,
    ...deciduousTree(
      front.axis === "x" ? x - front.sign * treeAt : x,
      roofY + 0.02,
      front.axis === "z" ? z - front.sign * treeAt : z,
    ),
    part(
      "box",
      "darkWood",
      [
        front.axis === "x" ? x + front.sign * 0.2 : x + 0.3,
        roofY + 0.06,
        front.axis === "z" ? z + front.sign * 0.2 : z + 0.25,
      ],
      [0.3, 0.05, 0.08],
    ),
  ];
}

// light tower with four timber posts, a window strip per floor on each side
// (the ground floor is the wing level), planted balconies, climbing plants and
// the entrance
function tower(): FarmPart[] {
  const parts: FarmPart[] = [
    part(
      "box",
      "white",
      [0, TOWER_HEIGHT / 2, 0],
      [TOWER_WIDTH, TOWER_HEIGHT, TOWER_WIDTH],
    ),
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        part(
          "box",
          "wood",
          [sx * 0.74, TOWER_HEIGHT / 2, sz * 0.74],
          [0.08, TOWER_HEIGHT, 0.08],
        ),
      ),
    ),
  ];
  for (let floor = 1; floor < FLOORS; floor++) {
    const y = floor * FLOOR_HEIGHT + 0.17;
    for (const sign of [-1, 1]) {
      parts.push(
        part("box", "darkGlass", [0, y, sign * FACE], [1, 0.14, 0.02]),
        part("box", "darkGlass", [sign * FACE, y, 0], [0.02, 0.14, 1]),
      );
    }
  }
  // planted balconies on every third floor
  for (const floor of [2, 5, 8, 11, 14]) {
    const base = floor * FLOOR_HEIGHT;
    parts.push(
      part("box", "wood", [0, base + 0.02, 0], [1.7, 0.04, 1.7]),
      part("box", "plant", [0, base + 0.08, 0.83], [1.7, 0.08, 0.04]),
      part("box", "plant", [0, base + 0.08, -0.83], [1.7, 0.08, 0.04]),
      part("box", "plant", [0.83, base + 0.08, 0], [0.04, 0.08, 1.62]),
      part("box", "plant", [-0.83, base + 0.08, 0], [0.04, 0.08, 1.62]),
    );
  }
  // climbing plants up the facade
  parts.push(
    part("box", "plant", [-0.55, 2.4, FACE + 0.015], [0.08, 3.8, 0.02]),
    part("box", "plant", [0.5, 1.8, FACE + 0.015], [0.08, 2.6, 0.02]),
    part("box", "plant", [FACE + 0.015, 3.0, -0.4], [0.02, 3.4, 0.08]),
    part("box", "plant", [-FACE - 0.015, 2.0, 0.3], [0.02, 3.0, 0.08]),
  );
  // entrance with a canopy on the front
  parts.push(
    part("box", "darkWood", [0, 0.2, FACE + 0.005], [0.4, 0.4, 0.02]),
    part("box", "wood", [0, 0.48, FACE + 0.08], [0.6, 0.04, 0.2]),
  );
  return parts;
}

// terraces with trees at two heights on the east and west side of the tower
function terraces(): FarmPart[] {
  return [
    { floor: 5, sign: 1 },
    { floor: 10, sign: -1 },
  ].flatMap(({ floor, sign }) => {
    const y = floor * FLOOR_HEIGHT;
    return [
      part("box", "wood", [sign * 1.05, y + 0.02, 0], [0.6, 0.04, 1]),
      part("box", "wood", [sign * 1.05, y / 2, 0.45], [0.05, y, 0.05]),
      ...deciduousTree(sign * 1.05, y + 0.04, -0.2),
      ...deciduousTree(sign * 1.05, y + 0.04, 0.2),
    ];
  });
}

// the green roof of the tower with solar panels and plants
function roof(): FarmPart[] {
  return [
    part("box", "moss", [0, TOWER_HEIGHT + 0.015, 0], [1.6, 0.03, 1.6]),
    part(
      "box",
      "solar",
      [-0.35, ROOF_Y + 0.08, 0.35],
      [0.6, 0.03, 0.5],
      0,
      -0.3,
    ),
    part(
      "box",
      "solar",
      [0.35, ROOF_Y + 0.08, 0.35],
      [0.6, 0.03, 0.5],
      0,
      -0.3,
    ),
    ...[
      [-0.5, -0.4],
      [0, -0.45],
      [0.5, -0.35],
    ].map(([x, z]) =>
      part("sphere", "plant", [x, ROOF_Y + 0.1, z], [0.3, 0.2, 0.3]),
    ),
    ...deciduousTree(0.6, ROOF_Y, -0.1),
  ];
}

// paths to the entrance, lawn, bike racks and a rain garden around the wings
function grounds(): FarmPart[] {
  const rack = (x: number): FarmPart[] => [
    part("box", "concrete", [x, 0.015, 0.6], [0.5, 0.03, 0.2]),
    ...[-0.18, -0.06, 0.06, 0.18].map((dx) =>
      part("box", "stone", [x + dx, 0.1, 0.6], [0.03, 0.14, 0.16]),
    ),
    part("box", "wood", [x, 0.2, 0.6], [0.52, 0.03, 0.22]),
  ];
  return [
    // lawn and the path to the entrance in front
    part("box", "plant", [0, 0.008, 1.3], [0.7, 0.016, 1.2]),
    part("box", "gravel", [0, 0.02, 1.325], [0.24, 0.02, 1.15]),
    // lawn and the rain garden behind
    part("box", "plant", [0, 0.008, -1.3], [0.6, 0.016, 1.1]),
    part("box", "stone", [0, 0.02, -1.5], [0.5, 0.04, 0.4]),
    ...[-0.12, 0, 0.12].map((x) =>
      part("sphere", "lavender", [x, 0.07, -1.5], [0.1, 0.1, 0.1]),
    ),
    ...rack(1.75),
    ...rack(-1.75),
  ];
}

// the ground floor shared with the skyscraper: one wing on each of the six
// outer tiles, with paths, lawn, bike racks and a rain garden (hexSize 1)
export function getGroundFloorParts(): FarmPart[] {
  return [...wings().flatMap(wing), ...grounds()];
}

// Parts of the high-rise relative to its center tile: a green tower of 15
// floors (timber posts and a light facade, planted balconies, climbing plants,
// terraces with trees at two heights, solar panels and plants on the roof)
// rising from a ground floor with one wing on each of the six outer tiles
// (green roofs with trees and benches), with paths, lawn, bike racks and a rain
// garden around it. Static, pure and deterministic. hexSize is the side length
// of a hex; the parts are designed for 1.
export function getHighRiseLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    ...tower(),
    ...terraces(),
    ...roof(),
    ...wings().flatMap(wing),
    ...grounds(),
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
