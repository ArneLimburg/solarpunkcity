import { part, type FarmPart } from "./farms";

// The pumped storage plant stands on seven tiles (center and ring) in the three
// mountain rows behind the mountain edge (-Z); the ground there is flat and the
// penstock leaves the back tiles and climbs up the slope. Distances are in units of the hex side length; the tile
// centers of the ring are at sqrt(3) from the center (east, west) and at
// (+-sqrt(3) / 2, +-1.5) (diagonals).
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: 0, z: 0 },
  { x: Math.sqrt(3), z: 0 },
  { x: -Math.sqrt(3), z: 0 },
  { x: Math.sqrt(3) / 2, z: 1.5 },
  { x: -Math.sqrt(3) / 2, z: 1.5 },
  { x: Math.sqrt(3) / 2, z: -1.5 },
  { x: -Math.sqrt(3) / 2, z: -1.5 },
];

const HOUSE = { z: 0.1, width: 0.9, height: 0.3, depth: 0.5 };
const ROOF_HEIGHT = 0.05;
const BASIN = { z: 1.4, width: 1.7, depth: 0.8 };

// the penstock climbs from the powerhouse towards the mountains (-Z)
export const PENSTOCK = {
  x: 0.5,
  startZ: -0.15,
  endZ: -3.4,
  startY: 0.12,
  // tilt around X of the cylinder: nearly lying, rising towards -Z
  tilt: -1.3,
  radius: 0.05,
};
const PENSTOCK_SLOPE = Math.cos(PENSTOCK.tilt) / -Math.sin(PENSTOCK.tilt);

// height of the penstock axis at the given z
function penstockY(z: number): number {
  return PENSTOCK.startY + (PENSTOCK.startZ - z) * PENSTOCK_SLOPE;
}

// lower basin on the two front tiles: stone rim and water
function basin(): FarmPart[] {
  return [
    part("box", "stone", [0, 0.025, BASIN.z], [1.9, 0.05, 1]),
    part("box", "glass", [0, 0.05, BASIN.z], [BASIN.width, 0.02, BASIN.depth]),
  ];
}

// timber powerhouse with a green roof, two solar panels, a door and a window,
// and a tailrace channel down to the basin
function powerhouse(): FarmPart[] {
  const roofY = HOUSE.height + ROOF_HEIGHT / 2;
  const front = HOUSE.z + HOUSE.depth / 2 + 0.005;
  return [
    part(
      "box",
      "wood",
      [0, HOUSE.height / 2, HOUSE.z],
      [HOUSE.width, HOUSE.height, HOUSE.depth],
    ),
    part("box", "moss", [0, roofY, HOUSE.z], [1, ROOF_HEIGHT, 0.6]),
    part(
      "box",
      "solar",
      [-0.22, roofY + 0.06, HOUSE.z],
      [0.38, 0.02, 0.4],
      0,
      -0.2,
    ),
    part(
      "box",
      "solar",
      [0.22, roofY + 0.06, HOUSE.z],
      [0.38, 0.02, 0.4],
      0,
      -0.2,
    ),
    part("box", "darkWood", [-0.2, 0.08, front], [0.15, 0.16, 0.01]),
    part("box", "darkGlass", [0.2, 0.15, front], [0.2, 0.12, 0.01]),
    part("box", "concrete", [0, 0.03, 0.68], [0.3, 0.06, 0.45]),
  ];
}

// penstock on timber supports, with a concrete anchor at the powerhouse and an
// intake portal at the upper end
function penstock(): FarmPart[] {
  const run = PENSTOCK.startZ - PENSTOCK.endZ;
  const length = run / -Math.sin(PENSTOCK.tilt);
  const midZ = (PENSTOCK.startZ + PENSTOCK.endZ) / 2;
  const supports = [-0.7, -1.3, -1.9, -2.5, -3.1].map((z) => {
    const height = penstockY(z) - PENSTOCK.radius;
    return part(
      "box",
      "darkWood",
      [PENSTOCK.x, height / 2, z],
      [0.08, height, 0.08],
    );
  });
  return [
    part(
      "log",
      "concrete",
      [PENSTOCK.x, penstockY(midZ), midZ],
      [PENSTOCK.radius * 2, length, PENSTOCK.radius * 2],
      0,
      PENSTOCK.tilt,
    ),
    part(
      "box",
      "stone",
      [PENSTOCK.x, 0.07, PENSTOCK.startZ],
      [0.2, 0.14, 0.12],
    ),
    ...supports,
    part(
      "box",
      "stone",
      [PENSTOCK.x, penstockY(PENSTOCK.endZ), PENSTOCK.endZ],
      [0.2, 0.2, 0.1],
    ),
  ];
}

function tree(x: number, z: number): FarmPart[] {
  return [
    part("cylinder", "bark", [x, 0.06, z], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [x, 0.2, z], [0.22, 0.2, 0.22]),
  ];
}

// trees on the side tiles and on the back left tile
function trees(): FarmPart[] {
  return [
    [-1.5, -0.3],
    [-1.5, 0.3],
    [1.6, -0.3],
    [1.6, 0.3],
    [-0.9, -1.2],
    [-1.3, -1.6],
  ].flatMap(([x, z]) => tree(x, z));
}

// Parts of the pumped storage plant relative to its center tile: a lower basin
// with water on the front tiles, a timber powerhouse with a green roof and
// solar panels on the center tile, and a penstock that climbs over the back
// tiles towards the mountains, plus a few trees. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getPumpedStorageLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    ...basin(),
    ...powerhouse(),
    ...penstock(),
    ...trees(),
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
