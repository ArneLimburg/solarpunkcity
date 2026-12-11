import { part, type FarmPart } from "./farms";

const BASE_Y = 0.02;
const WALL_HEIGHT = 0.22;
const TANK_Z = [0.12, 0.38];
const TANK_DIAMETER = 0.22;
const TANK_LENGTH = 0.56;

// gravel yard the whole plant stands on
function yard(): FarmPart[] {
  return [part("box", "gravel", [0, 0.01, 0], [1.2, 0.02, 0.95])];
}

// flat timber hall with a green roof and two solar panels
function hall(): FarmPart[] {
  const roofY = BASE_Y + WALL_HEIGHT;
  return [
    part(
      "box",
      "wood",
      [0, BASE_Y + WALL_HEIGHT / 2, -0.25],
      [0.8, WALL_HEIGHT, 0.34],
    ),
    part("box", "darkGlass", [0, BASE_Y + 0.09, -0.07], [0.2, 0.13, 0.01]),
    part("box", "moss", [0, roofY + 0.025, -0.25], [0.88, 0.05, 0.42]),
    part(
      "box",
      "solar",
      [-0.2, roofY + 0.07, -0.25],
      [0.34, 0.02, 0.3],
      0,
      -0.2,
    ),
    part(
      "box",
      "solar",
      [0.2, roofY + 0.07, -0.25],
      [0.34, 0.02, 0.3],
      0,
      -0.2,
    ),
  ];
}

// two horizontal white hydrogen tanks on stone cradles
function tanks(): FarmPart[] {
  return TANK_Z.flatMap((z) => [
    part("box", "stone", [0, BASE_Y + 0.03, z], [TANK_LENGTH - 0.1, 0.06, 0.1]),
    part(
      "log",
      "white",
      [0, BASE_Y + 0.06 + TANK_DIAMETER / 2, z],
      [TANK_DIAMETER, TANK_LENGTH, TANK_DIAMETER],
      Math.PI / 2,
      Math.PI / 2,
    ),
  ]);
}

// transformer box with a dark top next to the tanks
function transformer(): FarmPart[] {
  return [
    part("box", "concrete", [0.5, BASE_Y + 0.1, 0.3], [0.2, 0.2, 0.2]),
    part("box", "darkGlass", [0.5, BASE_Y + 0.21, 0.3], [0.14, 0.02, 0.14]),
  ];
}

// Parts of the electrolyzer relative to its tile: a flat timber hall with a
// green roof and solar panels, two horizontal white hydrogen tanks and a
// transformer. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getElectrolyzerLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...hall(), ...tanks(), ...transformer()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
