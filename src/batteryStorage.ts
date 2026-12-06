import { part, type FarmPart } from "./farms";

const POST_HEIGHT = 0.34;
const POST_X = [-0.55, 0, 0.55];
const POST_Z = [-0.27, 0.27];
const ROOF_Y = POST_HEIGHT + 0.025;
const CONTAINER_X = [-0.36, 0, 0.36];
const CONTAINER_Z = [-0.13, 0.13];
const CONTAINER_HEIGHT = 0.2;
const FENCE_HEIGHT = 0.1;

// concrete slab the whole yard stands on
function slab(): FarmPart[] {
  return [part("box", "concrete", [0, 0.01, 0], [1.2, 0.02, 1.0])];
}

// six timber posts carrying a flat green roof with solar panels on top
function roof(): FarmPart[] {
  return [
    ...POST_X.flatMap((x) =>
      POST_Z.map((z) =>
        part("box", "wood", [x, POST_HEIGHT / 2, z], [0.04, POST_HEIGHT, 0.04]),
      ),
    ),
    part("box", "moss", [0, ROOF_Y, 0], [1.2, 0.05, 0.62]),
    part("box", "solar", [-0.3, ROOF_Y + 0.045, 0], [0.5, 0.02, 0.4], 0, -0.2),
    part("box", "solar", [0.3, ROOF_Y + 0.045, 0], [0.5, 0.02, 0.4], 0, -0.2),
  ];
}

// two rows of three battery containers with a dark door strip on the long side
function containers(): FarmPart[] {
  return CONTAINER_Z.flatMap((z) =>
    CONTAINER_X.flatMap((x) => [
      part(
        "box",
        "white",
        [x, 0.02 + CONTAINER_HEIGHT / 2, z],
        [0.32, CONTAINER_HEIGHT, 0.2],
      ),
      part(
        "box",
        "darkGlass",
        [x, 0.02 + CONTAINER_HEIGHT / 2, z + Math.sign(z) * 0.101],
        [0.24, 0.14, 0.005],
      ),
    ]),
  );
}

// a transformer next to the yard with a small cooling box on top
function transformer(): FarmPart[] {
  return [
    part("box", "stone", [0.68, 0.09, 0], [0.14, 0.16, 0.18]),
    part("box", "darkWood", [0.68, 0.19, 0], [0.1, 0.04, 0.12]),
  ];
}

// timber rails along the front, the back and the left side
function fence(): FarmPart[] {
  const y = 0.02 + FENCE_HEIGHT / 2;
  return [
    part("box", "wood", [0, y, 0.48], [1.1, FENCE_HEIGHT, 0.02]),
    part("box", "wood", [0, y, -0.48], [1.1, FENCE_HEIGHT, 0.02]),
    part("box", "wood", [-0.56, y, 0], [0.02, FENCE_HEIGHT, 0.96]),
  ];
}

// Parts of the battery storage relative to its tile: two rows of battery
// containers under a green roof with solar panels on timber posts, a
// transformer and a fence. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getBatteryStorageLayout(hexSize: number): FarmPart[] {
  return [
    ...slab(),
    ...roof(),
    ...containers(),
    ...transformer(),
    ...fence(),
  ].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
