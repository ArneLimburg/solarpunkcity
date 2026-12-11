import { part, type FarmPart } from "./farms";

const HALL_Y = 0.02;
const WALL_HEIGHT = 0.3;
const HALL_WIDTH = 0.9;
const HALL_DEPTH = 0.6;
const HALL_Z = 0.05;
const ROOF_Y = HALL_Y + WALL_HEIGHT + 0.025;
const CABINET_X = [-0.3, -0.1, 0.1, 0.3];
const CABINET_Z = [HALL_Z - 0.1, HALL_Z + 0.1];
const CABINET_HEIGHT = 0.2;
const FRONT_Z = HALL_Z + HALL_DEPTH / 2;

// gravel yard the whole plant stands on
function yard(): FarmPart[] {
  return [part("box", "gravel", [0, 0.01, 0], [1.1, 0.02, 1.0])];
}

// timber hall with a green roof and solar panels; the front stays open for
// the glass
function hall(): FarmPart[] {
  return [
    part(
      "box",
      "wood",
      [0, HALL_Y + WALL_HEIGHT / 2, HALL_Z - HALL_DEPTH / 2],
      [HALL_WIDTH, WALL_HEIGHT, 0.03],
    ),
    part(
      "box",
      "wood",
      [-HALL_WIDTH / 2, HALL_Y + WALL_HEIGHT / 2, HALL_Z],
      [0.03, WALL_HEIGHT, HALL_DEPTH],
    ),
    part(
      "box",
      "wood",
      [HALL_WIDTH / 2, HALL_Y + WALL_HEIGHT / 2, HALL_Z],
      [0.03, WALL_HEIGHT, HALL_DEPTH],
    ),
    part("box", "moss", [0, ROOF_Y, HALL_Z], [HALL_WIDTH + 0.08, 0.05, 0.68]),
    part(
      "box",
      "solar",
      [-0.22, ROOF_Y + 0.045, HALL_Z],
      [0.38, 0.02, 0.4],
      0,
      -0.2,
    ),
    part(
      "box",
      "solar",
      [0.22, ROOF_Y + 0.045, HALL_Z],
      [0.38, 0.02, 0.4],
      0,
      -0.2,
    ),
  ];
}

// glass front of the hall with a timber sill
function front(): FarmPart[] {
  return [
    part(
      "box",
      "glass",
      [0, HALL_Y + WALL_HEIGHT / 2, FRONT_Z],
      [HALL_WIDTH, WALL_HEIGHT, 0.01],
    ),
    part(
      "box",
      "wood",
      [0, HALL_Y + 0.02, FRONT_Z + 0.01],
      [HALL_WIDTH, 0.04, 0.02],
    ),
  ];
}

// two rows of four fuel cell cabinets with a dark display strip
function cabinets(): FarmPart[] {
  return CABINET_Z.flatMap((z) =>
    CABINET_X.flatMap((x) => [
      part(
        "box",
        "white",
        [x, HALL_Y + CABINET_HEIGHT / 2, z],
        [0.15, CABINET_HEIGHT, 0.14],
      ),
      part(
        "box",
        "darkGlass",
        [x, HALL_Y + CABINET_HEIGHT * 0.6, z + 0.072],
        [0.1, 0.08, 0.005],
      ),
    ]),
  );
}

// slim stack for the water vapor next to the hall
function stack(): FarmPart[] {
  return [
    part("cylinder", "stone", [0.52, 0.2, -0.3], [0.08, 0.36, 0.08]),
    part("cylinder", "foam", [0.52, 0.4, -0.3], [0.1, 0.04, 0.1]),
  ];
}

// Parts of the hydrogen power plant relative to its tile: a small timber
// hall with a green roof and solar panels, rows of fuel cell cabinets behind
// a glass front and a slim stack for the water vapor. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getHydrogenPowerPlantLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...hall(), ...front(), ...cabinets(), ...stack()].map(
    (p) => ({
      ...p,
      x: p.x * hexSize,
      y: p.y * hexSize,
      z: p.z * hexSize,
      width: p.width * hexSize,
      height: p.height * hexSize,
      depth: p.depth * hexSize,
    }),
  );
}
