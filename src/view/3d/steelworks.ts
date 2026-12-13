import { part, type FarmPart } from "./farms";

const BASE_Y = 0.02;
const HALL_X = 0.12;
const HALL_Z = 0.08;
const WALL_HEIGHT = 0.3;
const SHAFT_X = -0.4;
const SHAFT_Z = -0.2;
const SHAFT_HEIGHT = 0.9;
const SHAFT_DIAMETER = 0.24;
const ELECTRODE_X = [-0.1, 0.12, 0.34];

// gravel yard the whole plant stands on
function yard(): FarmPart[] {
  return [part("box", "gravel", [0, 0.01, 0], [1.2, 0.02, 0.95])];
}

// tall direct reduction shaft with a stone base, a dark top and a pipe to the hall
function shaft(): FarmPart[] {
  return [
    part(
      "box",
      "stone",
      [SHAFT_X, BASE_Y + 0.05, SHAFT_Z],
      [SHAFT_DIAMETER + 0.1, 0.1, SHAFT_DIAMETER + 0.1],
    ),
    part(
      "cylinder",
      "concrete",
      [SHAFT_X, BASE_Y + 0.1 + SHAFT_HEIGHT / 2, SHAFT_Z],
      [SHAFT_DIAMETER, SHAFT_HEIGHT, SHAFT_DIAMETER],
    ),
    part(
      "cylinder",
      "darkGlass",
      [SHAFT_X, BASE_Y + 0.1 + SHAFT_HEIGHT + 0.03, SHAFT_Z],
      [SHAFT_DIAMETER * 0.7, 0.06, SHAFT_DIAMETER * 0.7],
    ),
    part(
      "box",
      "white",
      [SHAFT_X + 0.17, BASE_Y + 0.2, SHAFT_Z],
      [0.2, 0.05, 0.05],
    ),
  ];
}

// electric arc furnace hall: timber walls, green roof, solar panels, three electrodes
function hall(): FarmPart[] {
  const roofY = BASE_Y + WALL_HEIGHT;
  return [
    part(
      "box",
      "wood",
      [HALL_X, BASE_Y + WALL_HEIGHT / 2, HALL_Z],
      [0.7, WALL_HEIGHT, 0.5],
    ),
    part(
      "box",
      "darkGlass",
      [HALL_X, BASE_Y + 0.1, HALL_Z + 0.26],
      [0.24, 0.16, 0.01],
    ),
    part("box", "moss", [HALL_X, roofY + 0.025, HALL_Z], [0.78, 0.05, 0.58]),
    part(
      "box",
      "solar",
      [HALL_X, roofY + 0.07, HALL_Z - 0.17],
      [0.6, 0.02, 0.2],
      0,
      -0.2,
    ),
    ...ELECTRODE_X.map((x) =>
      part(
        "cylinder",
        "darkWood",
        [x, roofY + 0.05 + 0.17, HALL_Z + 0.1],
        [0.06, 0.34, 0.06],
      ),
    ),
  ];
}

// stack of steel slabs in front of the hall
function slabs(): FarmPart[] {
  return [0, 1, 2, 3].map((i) =>
    part(
      "box",
      "stone",
      [0.2, BASE_Y + 0.03 + i * 0.06, 0.42],
      [0.44, 0.05, 0.2],
    ),
  );
}

// Parts of the steelworks relative to its tile: a tall direct reduction
// shaft, an electric arc furnace hall with a green roof, solar panels and
// three electrodes, and a stack of steel slabs. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getSteelworksLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...shaft(), ...hall(), ...slabs()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
