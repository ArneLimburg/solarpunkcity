import type { Orientation } from "../../engine/board";
import { deciduousTree, part, rotateY, type FarmPart } from "./farms";
import {
  getFacilityFrontParts,
  getFrontAngle,
  type HighRiseFacility,
} from "./highRise";

// The residential tower stands on three tiles that share one hex corner; the
// origin of the model is that corner. Distances are in units of the hex side
// length. The layout is for the "down" triangle (two tiles in the north, the
// third one south of them); the "up" triangle is the same model turned by half
// a circle.
const SQRT3 = Math.sqrt(3);
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: -SQRT3 / 2, z: -0.5 },
  { x: SQRT3 / 2, z: -0.5 },
  { x: 0, z: 1 },
];

export const FLOORS = 9;
// same floor height as the apartment building
export const FLOOR_HEIGHT = 0.3;
export const TOWER_WIDTH = 1.1;
export const TOWER_HEIGHT = FLOORS * FLOOR_HEIGHT;
export const WING_HEIGHT = 0.3;
const FACE = TOWER_WIDTH / 2; // the facade
const ROOF_Y = TOWER_HEIGHT + 0.03;

// the model turns half a circle on a triangle pointing up
export function getResidentialTowerRotation(orientation?: Orientation): number {
  return orientation === "up" ? Math.PI : 0;
}

// A wing is an axis-aligned box reaching from below the tower into one tile.
// `front` is the face with the window front (axis and sign).
type Wing = {
  x: number;
  z: number;
  width: number;
  depth: number;
  front: { axis: "x" | "z"; sign: 1 | -1 };
};

const WINGS: readonly Wing[] = [
  { x: -0.85, z: -0.5, width: 1.1, depth: 0.7, front: { axis: "x", sign: -1 } },
  { x: 0.85, z: -0.5, width: 1.1, depth: 0.7, front: { axis: "x", sign: 1 } },
  { x: 0, z: 0.75, width: 1, depth: 0.9, front: { axis: "z", sign: 1 } },
];

// The fronts of the ground-floor facilities are the fronts of the high-rise,
// scaled down to the lower wings. A front is built once per facility type
// relative to the outer face of a wall (+Z outwards, hexSize 1); each instance
// is moved to the wing of the facility (`getTowerFrontPlacement`).
const FRONT_SCALE = 0.75;

export function getTowerFrontLayout(
  hexSize: number,
  facility: HighRiseFacility,
): FarmPart[] {
  // wall-colored backing that hides the plain window of the wing
  const backing = part("box", "plank", [0, 0.22, 0.016], [0.7, 0.28, 0.012]);
  const scale = FRONT_SCALE * hexSize;
  return [backing, ...getFacilityFrontParts(facility)].map((p) => ({
    ...p,
    x: p.x * scale,
    y: p.y * scale,
    z: p.z * scale,
    width: p.width * scale,
    height: p.height * scale,
    depth: p.depth * scale,
  }));
}

// the point on the outer face of the wing of a tile index (relative to the
// model origin, "down" triangle, hexSize 1): the front sits over the window
function getFacePoint({ x, z, width, depth, front }: Wing) {
  return front.axis === "x"
    ? { x: x + front.sign * (width / 2), z }
    : { x: x - 0.2, z: z + front.sign * (depth / 2) };
}

// where the front of the facility on a tile index (0 to 2) stands: the point on
// the wall and the turn that puts "outwards" on the outer face; the tower
// rotation of its orientation is added by the caller
export function getTowerFrontPlacement(tile: number) {
  const wing = WINGS[tile];
  const { axis, sign } = wing.front;
  return {
    ...getFacePoint(wing),
    angle: getFrontAngle({ axis, sign }),
  };
}

// the point of a model-space offset in the world, relative to the corner of
// the tower
export function getTowerPoint(
  offset: { x: number; z: number },
  orientation?: Orientation,
) {
  return rotateY(offset, getResidentialTowerRotation(orientation));
}

// where the visitors of the facility on a tile index stand (relative to the
// corner shared by the tiles, hexSize 1): in front of its wing, facing it
export function getTowerVisitorSpots(tile: number, orientation?: Orientation) {
  const { x, z, angle } = getTowerFrontPlacement(tile);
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
      return getTowerPoint({ x: x + moved.x, z: z + moved.z }, orientation);
    }),
    heading: getResidentialTowerRotation(orientation) + angle + Math.PI,
  };
}

// the center of the tile of a tile index relative to the corner (hexSize 1)
export function getTowerTileOffset(tile: number, orientation?: Orientation) {
  return getTowerPoint(TILE_CENTERS[tile], orientation);
}

// one wing of the ground floor: a window front on the outer face and a green
// roof with plants
function wing({ x, z, width, depth, front }: Wing): FarmPart[] {
  const roofY = WING_HEIGHT + 0.02;
  const window =
    front.axis === "x"
      ? part(
          "box",
          "darkGlass",
          [x + front.sign * (width / 2 + 0.005), 0.15, z],
          [0.01, 0.16, 0.45],
        )
      : part(
          "box",
          "darkGlass",
          [x - 0.2, 0.15, z + front.sign * (depth / 2 + 0.005)],
          [0.45, 0.16, 0.01],
        );
  const door =
    front.axis === "z"
      ? [
          part(
            "box",
            "darkWood",
            [x + 0.25, 0.12, z + front.sign * (depth / 2 + 0.005)],
            [0.16, 0.24, 0.01],
          ),
        ]
      : [];
  return [
    part("box", "plank", [x, WING_HEIGHT / 2, z], [width, WING_HEIGHT, depth]),
    part("box", "moss", [x, roofY, z], [width, 0.04, depth]),
    window,
    ...door,
    part(
      "sphere",
      "plant",
      [x - front.sign * (front.axis === "x" ? 0.25 : 0), roofY + 0.06, z],
      [0.22, 0.14, 0.22],
    ),
  ];
}

// light concrete tower with a window strip in a timber frame per floor on each
// side (the ground floor is the wing level), planted balconies and climbing
// plants
function tower(): FarmPart[] {
  const parts: FarmPart[] = [
    part(
      "box",
      "concrete",
      [0, TOWER_HEIGHT / 2, 0],
      [TOWER_WIDTH, TOWER_HEIGHT, TOWER_WIDTH],
    ),
  ];
  for (let floor = 1; floor < FLOORS; floor++) {
    const y = floor * FLOOR_HEIGHT + 0.15;
    for (const sign of [-1, 1]) {
      parts.push(
        part("box", "wood", [0, y, sign * (FACE + 0.006)], [0.74, 0.17, 0.012]),
        part(
          "box",
          "darkGlass",
          [0, y, sign * (FACE + 0.015)],
          [0.66, 0.1, 0.02],
        ),
        part("box", "wood", [sign * (FACE + 0.006), y, 0], [0.012, 0.17, 0.74]),
        part(
          "box",
          "darkGlass",
          [sign * (FACE + 0.015), y, 0],
          [0.02, 0.1, 0.66],
        ),
      );
    }
  }
  // planted balconies on every third floor
  for (const floor of [2, 5, 8]) {
    const base = floor * FLOOR_HEIGHT;
    parts.push(
      part("box", "wood", [0, base + 0.02, 0], [1.3, 0.04, 1.3]),
      part("box", "plant", [0, base + 0.08, 0.63], [1.3, 0.08, 0.04]),
      part("box", "plant", [0, base + 0.08, -0.63], [1.3, 0.08, 0.04]),
      part("box", "plant", [0.63, base + 0.08, 0], [0.04, 0.08, 1.22]),
      part("box", "plant", [-0.63, base + 0.08, 0], [0.04, 0.08, 1.22]),
    );
  }
  // climbing plants up the facade
  parts.push(
    part("box", "plant", [-0.35, 1.5, FACE + 0.025], [0.07, 2.4, 0.02]),
    part("box", "plant", [0.3, 1.1, FACE + 0.025], [0.07, 1.6, 0.02]),
    part("box", "plant", [FACE + 0.025, 1.6, -0.3], [0.02, 2.6, 0.07]),
    part("box", "plant", [-FACE - 0.025, 1.2, 0.3], [0.02, 1.8, 0.07]),
    part("box", "plant", [0.3, 1.3, -FACE - 0.025], [0.07, 2.0, 0.02]),
  );
  return parts;
}

// the green roof of the tower with solar panels and plants
function roof(): FarmPart[] {
  return [
    part("box", "moss", [0, TOWER_HEIGHT + 0.015, 0], [1.14, 0.03, 1.14]),
    part(
      "box",
      "solar",
      [-0.25, ROOF_Y + 0.07, 0.15],
      [0.4, 0.03, 0.4],
      0,
      -0.3,
    ),
    part(
      "box",
      "solar",
      [0.25, ROOF_Y + 0.07, 0.15],
      [0.4, 0.03, 0.4],
      0,
      -0.3,
    ),
    ...[
      [-0.3, -0.35],
      [0.05, -0.38],
      [0.35, -0.3],
    ].map(([x, z]) =>
      part("sphere", "plant", [x, ROOF_Y + 0.07, z], [0.22, 0.16, 0.22]),
    ),
  ];
}

// paths, trees and bike racks around the wings
function grounds(): FarmPart[] {
  const rack = (x: number): FarmPart[] => [
    part("box", "concrete", [x, 0.015, 0], [0.5, 0.03, 0.2]),
    ...[-0.18, -0.06, 0.06, 0.18].map((dx) =>
      part("box", "stone", [x + dx, 0.1, 0], [0.03, 0.14, 0.16]),
    ),
    part("box", "wood", [x, 0.2, 0], [0.52, 0.03, 0.22]),
  ];
  return [
    // the path to the entrance in front and one in front of each side wing
    part("box", "gravel", [0, 0.02, 1.55], [0.24, 0.02, 0.6]),
    part("box", "gravel", [-1.55, 0.02, -0.5], [0.3, 0.02, 0.5]),
    part("box", "gravel", [1.55, 0.02, -0.5], [0.3, 0.02, 0.5]),
    ...deciduousTree(-0.9, 0, -1.2),
    ...deciduousTree(0.9, 0, -1.2),
    ...deciduousTree(-0.4, 0, 1.4),
    ...rack(-1.2),
    ...rack(1.2),
  ];
}

// Parts of the residential tower relative to the corner shared by its three
// tiles ("down" triangle; turn by getResidentialTowerRotation): a slim tower of
// 9 floors with a light concrete facade, timber window frames, planted
// balconies, climbing plants and a green roof with solar panels, rising from a
// ground floor with one low wing and green roof per tile, with paths, trees and
// bike racks around it. Static, pure and deterministic. hexSize is the side
// length of a hex; the parts are designed for 1.
export function getResidentialTowerLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    ...tower(),
    ...roof(),
    ...WINGS.flatMap(wing),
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
