import { part, type FarmPart } from "./farms";

// The geothermal power plant stands on seven tiles (center and ring). Distances
// are in units of the hex side length; the tile centers of the ring are at
// sqrt(3) from the center (east, west) and at (+-sqrt(3) / 2, +-1.5) (diagonals).
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: 0, z: 0 },
  { x: Math.sqrt(3), z: 0 },
  { x: -Math.sqrt(3), z: 0 },
  { x: Math.sqrt(3) / 2, z: 1.5 },
  { x: -Math.sqrt(3) / 2, z: 1.5 },
  { x: Math.sqrt(3) / 2, z: -1.5 },
  { x: -Math.sqrt(3) / 2, z: -1.5 },
];

const HALL = { z: 0, width: 1, height: 0.3, depth: 0.6 };
const ROOF_HEIGHT = 0.05;
const WELL_Z = -0.2;
const COOLER_Z = -1.5;

// timber turbine hall with a green roof, two solar panels, a door and a window
function hall(): FarmPart[] {
  const roofY = HALL.height + ROOF_HEIGHT / 2;
  const front = HALL.z + HALL.depth / 2 + 0.005;
  return [
    part(
      "box",
      "wood",
      [0, HALL.height / 2, HALL.z],
      [HALL.width, HALL.height, HALL.depth],
    ),
    part("box", "moss", [0, roofY, HALL.z], [1.1, ROOF_HEIGHT, 0.7]),
    part(
      "box",
      "solar",
      [-0.25, roofY + 0.06, HALL.z],
      [0.4, 0.02, 0.45],
      0,
      -0.2,
    ),
    part(
      "box",
      "solar",
      [0.25, roofY + 0.06, HALL.z],
      [0.4, 0.02, 0.45],
      0,
      -0.2,
    ),
    part("box", "darkWood", [-0.25, 0.08, front], [0.16, 0.16, 0.01]),
    part("box", "darkGlass", [0.2, 0.15, front], [0.3, 0.12, 0.01]),
  ];
}

// two well heads on the side tiles with insulated pipes leading to the hall
function wells(): FarmPart[] {
  return [-1, 1].flatMap((side) => [
    part("box", "stone", [side * 1.6, 0.125, WELL_Z], [0.2, 0.25, 0.2]),
    part("cylinder", "white", [side * 1.6, 0.3, WELL_Z], [0.1, 0.1, 0.1]),
    part("box", "white", [side * 1, 0.1, WELL_Z], [1, 0.07, 0.07]),
  ]);
}

// low row of dry coolers with a fan each, fed by a pipe from the hall
function coolers(): FarmPart[] {
  return [
    ...[-1.05, -0.35, 0.35, 1.05].flatMap((x) => [
      part("box", "concrete", [x, 0.06, COOLER_Z], [0.6, 0.12, 0.4]),
      part("cylinder", "darkGlass", [x, 0.125, COOLER_Z], [0.3, 0.02, 0.3]),
    ]),
    part("box", "white", [0, 0.08, -0.8], [0.06, 0.06, 1]),
  ];
}

function transformer(): FarmPart[] {
  return [
    part("box", "stone", [0.9, 0.1, 1.1], [0.25, 0.2, 0.2]),
    part("box", "darkWood", [0.9, 0.22, 1.1], [0.1, 0.04, 0.1]),
  ];
}

function tree(x: number, z: number): FarmPart[] {
  return [
    part("cylinder", "bark", [x, 0.06, z], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [x, 0.2, z], [0.22, 0.2, 0.22]),
  ];
}

// trees and shrubs at the edge of the site
function greenery(): FarmPart[] {
  const trees = [
    [-2, 0.5],
    [2, 0.5],
    [-1.3, 1.9],
    [1.3, 1.9],
  ].flatMap(([x, z]) => tree(x, z));
  const shrubs = [
    [-2.2, -0.4],
    [2.2, -0.4],
    [-0.4, 2],
    [0.5, 2.1],
  ].map(([x, z]) => part("sphere", "moss", [x, 0.06, z], [0.18, 0.12, 0.18]));
  return [...trees, ...shrubs];
}

// Parts of the geothermal power plant relative to its center tile: a timber
// turbine hall with a green roof and solar panels on the center tile, two well
// heads on the side tiles with insulated pipes to the hall, a row of dry
// coolers on the back tiles, a transformer and a gravel yard with trees and
// shrubs. No drilling rig, no smoke or steam: the water runs in a closed loop.
// Static, pure and deterministic. hexSize is the side length of a hex; the
// parts are designed for 1.
export function getGeothermalPowerPlantLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    part("box", "gravel", [0, 0.01, 0.7], [1.8, 0.02, 0.8]),
    ...hall(),
    ...wells(),
    ...coolers(),
    ...transformer(),
    ...greenery(),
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
