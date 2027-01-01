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

// the three penstocks of the extended plant: gentler, so that they reach the
// dam at the height of its intake
export const EXTENDED_PENSTOCKS = {
  xs: [-0.6, 0, 0.6],
  endZ: -3.7,
  tilt: -1.46,
};

// the upper basin of the extended plant behind the dam on the slope: the walls
// reach down to `bottom` below the ground and up to `topY`, the water to `waterY`
// (relative to the tile top), so the ground at every place on the mountain rows
// lies between the two
export const UPPER_BASIN = {
  halfWidth: 1.4,
  frontZ: EXTENDED_PENSTOCKS.endZ,
  backZ: -4.9,
  bottom: -0.3,
  waterY: 0.7,
  topY: 0.76,
};

// height of the axis of a penstock with the given tilt at the given z
function penstockY(z: number, tilt = PENSTOCK.tilt): number {
  return (
    PENSTOCK.startY + (PENSTOCK.startZ - z) * (Math.cos(tilt) / -Math.sin(tilt))
  );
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
function penstock(
  x = PENSTOCK.x,
  endZ = PENSTOCK.endZ,
  tilt = PENSTOCK.tilt,
): FarmPart[] {
  const run = PENSTOCK.startZ - endZ;
  const length = run / -Math.sin(tilt);
  const midZ = (PENSTOCK.startZ + endZ) / 2;
  const supports = [-0.7, -1.3, -1.9, -2.5, -3.1].map((z) => {
    const height = penstockY(z, tilt) - PENSTOCK.radius;
    return part("box", "darkWood", [x, height / 2, z], [0.08, height, 0.08]);
  });
  return [
    part(
      "log",
      "concrete",
      [x, penstockY(midZ, tilt), midZ],
      [PENSTOCK.radius * 2, length, PENSTOCK.radius * 2],
      0,
      tilt,
    ),
    part("box", "stone", [x, 0.07, PENSTOCK.startZ], [0.2, 0.14, 0.12]),
    ...supports,
    part("box", "stone", [x, penstockY(endZ, tilt), endZ], [0.2, 0.2, 0.1]),
  ];
}

// the lower basin of the extended plant: wider rim and water on the front tiles
function largeBasin(): FarmPart[] {
  return [
    part("box", "stone", [0, 0.025, BASIN.z], [3, 0.05, 1.1]),
    part("box", "glass", [0, 0.05, BASIN.z], [2.8, 0.02, 0.9]),
  ];
}

// the longer powerhouse: four solar panels, a door and two windows
function longPowerhouse(): FarmPart[] {
  const roofY = HOUSE.height + ROOF_HEIGHT / 2;
  const front = HOUSE.z + HOUSE.depth / 2 + 0.005;
  const panels = [-0.9, -0.3, 0.3, 0.9].map((x) =>
    part("box", "solar", [x, roofY + 0.06, HOUSE.z], [0.5, 0.02, 0.4], 0, -0.2),
  );
  return [
    part(
      "box",
      "wood",
      [0, HOUSE.height / 2, HOUSE.z],
      [2.4, HOUSE.height, HOUSE.depth],
    ),
    part("box", "moss", [0, roofY, HOUSE.z], [2.5, ROOF_HEIGHT, 0.6]),
    ...panels,
    part("box", "darkWood", [-0.8, 0.08, front], [0.15, 0.16, 0.01]),
    part("box", "darkGlass", [0, 0.15, front], [0.2, 0.12, 0.01]),
    part("box", "darkGlass", [0.8, 0.15, front], [0.2, 0.12, 0.01]),
    part("box", "concrete", [0, 0.03, 0.68], [0.3, 0.06, 0.45]),
  ];
}

// the dam on the slope with the upper basin behind it: concrete walls, water
function upperBasin(): FarmPart[] {
  const { halfWidth, frontZ, backZ, bottom, waterY, topY } = UPPER_BASIN;
  const height = topY - bottom;
  const wallY = (topY + bottom) / 2;
  const dam = 0.3;
  const wall = 0.1;
  const inner = (halfWidth - wall) * 2;
  const length = frontZ - backZ;
  const midZ = (frontZ + backZ) / 2;
  return [
    part(
      "box",
      "concrete",
      [0, wallY, frontZ - dam / 2],
      [halfWidth * 2, height, dam],
    ),
    part(
      "box",
      "concrete",
      [0, wallY, backZ + wall / 2],
      [halfWidth * 2, height, wall],
    ),
    part(
      "box",
      "concrete",
      [-halfWidth + wall / 2, wallY, midZ],
      [wall, height, length],
    ),
    part(
      "box",
      "concrete",
      [halfWidth - wall / 2, wallY, midZ],
      [wall, height, length],
    ),
    part(
      "box",
      "glass",
      [0, (waterY + bottom) / 2, midZ - dam / 2 + wall / 2],
      [inner, waterY - bottom, length - dam - wall],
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
function trees(extended = false): FarmPart[] {
  return [
    [-1.5, -0.3],
    [-1.5, 0.3],
    [1.6, -0.3],
    [1.6, 0.3],
    // the second penstock would stand next to this one
    ...(extended ? [] : [[-0.9, -1.2]]),
    [-1.3, -1.6],
  ].flatMap(([x, z]) => tree(x, z));
}

// Parts of the pumped storage plant relative to its center tile: a lower basin
// with water on the front tiles, a timber powerhouse with a green roof and
// solar panels on the center tile, and a penstock that climbs over the back
// tiles towards the mountains, plus a few trees. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getPumpedStorageLayout(hexSize: number): FarmPart[] {
  return scale(
    [...basin(), ...powerhouse(), ...penstock(), ...trees()],
    hexSize,
  );
}

// the parts of the extended plant in groups: everything on the ground of the
// seven tiles, the three penstocks and the dam with the upper basin; the
// penstocks and the upper basin lie on the slope behind the tiles
export function getExtendedPumpedStorageGroups(hexSize: number) {
  return {
    ground: scale(
      [...largeBasin(), ...longPowerhouse(), ...trees(true)],
      hexSize,
    ),
    penstocks: scale(
      EXTENDED_PENSTOCKS.xs.flatMap((x) =>
        penstock(x, EXTENDED_PENSTOCKS.endZ, EXTENDED_PENSTOCKS.tilt),
      ),
      hexSize,
    ),
    upperBasin: scale(upperBasin(), hexSize),
  };
}

// Parts of the extended plant ("large basin"): a larger lower basin, a longer
// powerhouse, three penstocks and a dam with an upper basin up the slope.
export function getExtendedPumpedStorageLayout(hexSize: number): FarmPart[] {
  const { ground, penstocks, upperBasin } =
    getExtendedPumpedStorageGroups(hexSize);
  return [...ground, ...penstocks, ...upperBasin];
}

// The parts that the large basin adds to the present plant or enlarges: the
// parts of the extended layout that the present layout does not contain. What
// stays as it is belongs to the present model and is not drawn twice; the
// blueprint of the extension under construction shows these parts only.
export function getAddedPumpedStorageParts(hexSize: number): FarmPart[] {
  const present = new Set(
    getPumpedStorageLayout(hexSize).map((p) => JSON.stringify(p)),
  );
  return getExtendedPumpedStorageLayout(hexSize).filter(
    (p) => !present.has(JSON.stringify(p)),
  );
}

function scale(parts: FarmPart[], hexSize: number): FarmPart[] {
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
