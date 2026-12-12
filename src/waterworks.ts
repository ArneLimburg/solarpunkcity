import { part, type FarmPart } from "./farms";

const BASE_Y = 0.02;
const WALL_HEIGHT = 0.26;
const BASIN_Z = 0.3;
const BASIN_X = [-0.3, 0.3];
const BASIN_DIAMETER = 0.44;
const PIPE_Y = 0.07;

// gravel yard the whole plant stands on
function yard(): FarmPart[] {
  return [part("box", "gravel", [0, 0.01, 0], [1.2, 0.02, 0.9])];
}

// timber pump house with a flat green roof and two rows of solar panels
function building(): FarmPart[] {
  const roofY = BASE_Y + WALL_HEIGHT;
  return [
    part(
      "box",
      "wood",
      [0, BASE_Y + WALL_HEIGHT / 2, -0.2],
      [0.8, WALL_HEIGHT, 0.34],
    ),
    part("box", "darkGlass", [0, BASE_Y + 0.1, -0.03], [0.2, 0.14, 0.01]),
    part("box", "moss", [0, roofY + 0.025, -0.2], [0.88, 0.05, 0.42]),
    part(
      "box",
      "solar",
      [-0.2, roofY + 0.07, -0.2],
      [0.34, 0.02, 0.3],
      0,
      -0.2,
    ),
    part("box", "solar", [0.2, roofY + 0.07, -0.2], [0.34, 0.02, 0.3], 0, -0.2),
  ];
}

// two round clarifier basins: a stone rim, a water surface and a bridge walkway
function basins(): FarmPart[] {
  return BASIN_X.flatMap((x) => [
    part(
      "cylinder",
      "stone",
      [x, BASE_Y + 0.05, BASIN_Z],
      [BASIN_DIAMETER, 0.1, BASIN_DIAMETER],
    ),
    part(
      "cylinder",
      "foam",
      [x, BASE_Y + 0.105, BASIN_Z],
      [BASIN_DIAMETER - 0.06, 0.02, BASIN_DIAMETER - 0.06],
    ),
    part(
      "box",
      "wood",
      [x, BASE_Y + 0.13, BASIN_Z],
      [BASIN_DIAMETER, 0.02, 0.04],
    ),
  ]);
}

// the intake pipe points to the river on the left (-X) side and ends at the
// building; a short pipe connects the basins
function pipes(): FarmPart[] {
  return [
    part(
      "log",
      "concrete",
      [-0.52, BASE_Y + PIPE_Y, -0.2],
      [0.08, 0.2, 0.08],
      Math.PI / 2,
      Math.PI / 2,
    ),
    part(
      "log",
      "concrete",
      [0, BASE_Y + PIPE_Y, 0.05],
      [0.08, 0.2, 0.08],
      Math.PI / 2,
      Math.PI / 2,
    ),
  ];
}

// Parts of the waterworks relative to its tile: a timber pump house with a
// green roof and solar panels, two round clarifier basins and an intake pipe
// on the left side (the model is not rotated). Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getWaterworksLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...building(), ...basins(), ...pipes()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
