import { part, type FarmPart } from "./farms";

const BASE_Y = 0.02;
const TANK_Z = [-0.12, 0.14];
const TANK_DIAMETER = 0.22;
const TANK_LENGTH = 0.6;
const SADDLE_X = [-0.2, 0.2];
const SADDLE_HEIGHT = 0.07;

// gravel yard the whole storage stands on
function yard(): FarmPart[] {
  return [part("box", "gravel", [0, 0.01, 0], [1.2, 0.02, 0.95])];
}

// two horizontal white pressure tanks, each on two saddles
function tanks(): FarmPart[] {
  return TANK_Z.flatMap((z) => [
    ...SADDLE_X.map((x) =>
      part(
        "box",
        "stone",
        [x, BASE_Y + SADDLE_HEIGHT / 2, z],
        [0.05, SADDLE_HEIGHT, TANK_DIAMETER * 0.8],
      ),
    ),
    part(
      "log",
      "white",
      [0, BASE_Y + SADDLE_HEIGHT + TANK_DIAMETER / 2, z],
      [TANK_DIAMETER, TANK_LENGTH, TANK_DIAMETER],
      Math.PI / 2,
      Math.PI / 2,
    ),
  ]);
}

// pipe along the tank ends and across to the control hut
function pipes(): FarmPart[] {
  const y = BASE_Y + 0.05;
  return [
    part("box", "stone", [0.38, y, 0.01], [0.03, 0.03, 0.38]),
    part("box", "stone", [0.38, y, -0.12], [0.1, 0.03, 0.03]),
    part("box", "stone", [0.38, y, 0.14], [0.1, 0.03, 0.03]),
    part("box", "stone", [0.45, y, 0.3], [0.03, 0.03, 0.2]),
  ];
}

// small timber control hut with a green roof and a solar panel
function hut(): FarmPart[] {
  const wallHeight = 0.2;
  const roofY = BASE_Y + wallHeight;
  return [
    part(
      "box",
      "wood",
      [-0.3, BASE_Y + wallHeight / 2, 0.36],
      [0.3, wallHeight, 0.24],
    ),
    part("box", "darkGlass", [-0.3, BASE_Y + 0.09, 0.485], [0.12, 0.12, 0.01]),
    part("box", "moss", [-0.3, roofY + 0.02, 0.36], [0.36, 0.04, 0.3]),
    part(
      "box",
      "solar",
      [-0.3, roofY + 0.06, 0.36],
      [0.26, 0.02, 0.2],
      0,
      -0.2,
    ),
  ];
}

// Parts of the hydrogen storage relative to its tile: two horizontal white
// pressure tanks on steel saddles, pipes and a small timber control hut with
// a green roof and a solar panel. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getHydrogenStorageLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...tanks(), ...pipes(), ...hut()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
