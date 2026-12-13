import { part, type FarmPart } from "./farms";

const HOUSE_Z = -0.4; // the schoolhouse stands at the back, the entrance faces +Z
const HOUSE_SIZE = [1, 0.22, 0.4] as const; // about 60 % of the tile width (1.73)
const FRONT_Z = HOUSE_Z + HOUSE_SIZE[2] / 2;
const ROOF_SIZE = [1.1, 0.18, 0.5] as const;
const RIDGE_Y = HOUSE_SIZE[1] + ROOF_SIZE[1];
// the +Z roof slope: it falls by the roof height over half the roof depth
const SLOPE_ANGLE = Math.atan2(ROOF_SIZE[1], ROOF_SIZE[2] / 2);
const WINDOW_X = [-0.38, -0.22, 0.22, 0.38];
const SANDBOX = { x: 0.05, z: 0.43, size: 0.22 };

function roof(): FarmPart[] {
  const parts = [
    part(
      "prism",
      "moss",
      [0, HOUSE_SIZE[1] + ROOF_SIZE[1] / 2, HOUSE_Z],
      [...ROOF_SIZE],
    ),
  ];
  // two solar panels lying on the +Z roof slope, lifted by half their thickness
  const slopeZ = HOUSE_Z + ROOF_SIZE[2] / 4;
  const slopeY = HOUSE_SIZE[1] + ROOF_SIZE[1] / 2;
  for (const x of [-0.2, 0.2]) {
    parts.push(
      part(
        "box",
        "solar",
        [
          x,
          slopeY + 0.01 * Math.cos(SLOPE_ANGLE),
          slopeZ + 0.01 * Math.sin(SLOPE_ANGLE),
        ],
        [0.3, 0.02, 0.25],
        0,
        SLOPE_ANGLE,
      ),
    );
  }
  return parts;
}

// open bell turret on the ridge above the entrance: four posts, a small roof
// and the bell
function bellTurret(): FarmPart[] {
  const post = (x: number, z: number) =>
    part(
      "box",
      "darkWood",
      [x, RIDGE_Y + 0.06, HOUSE_Z + z],
      [0.015, 0.12, 0.015],
    );
  return [
    post(-0.04, -0.04),
    post(0.04, -0.04),
    post(-0.04, 0.04),
    post(0.04, 0.04),
    part("cone", "moss", [0, RIDGE_Y + 0.16, HOUSE_Z], [0.14, 0.08, 0.14]),
    part("cylinder", "ochre", [0, RIDGE_Y + 0.07, HOUSE_Z], [0.05, 0.06, 0.05]),
  ];
}

function schoolhouse(): FarmPart[] {
  const [width, height, depth] = HOUSE_SIZE;
  return [
    part("box", "wood", [0, height / 2, HOUSE_Z], [width, height, depth]),
    ...roof(),
    ...bellTurret(),
    part("box", "darkWood", [0, 0.08, FRONT_Z + 0.005], [0.14, 0.16, 0.01]),
    ...WINDOW_X.map((x) =>
      part("box", "glass", [x, 0.13, FRONT_Z + 0.005], [0.1, 0.09, 0.01]),
    ),
  ];
}

function tree(): FarmPart[] {
  return [
    part("cylinder", "bark", [-0.5, 0.06, 0.2], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [-0.5, 0.2, 0.2], [0.22, 0.2, 0.22]),
  ];
}

function bench(): FarmPart[] {
  return [
    part("box", "plank", [-0.2, 0.06, 0.45], [0.2, 0.02, 0.07]),
    part("box", "plank", [-0.2, 0.1, 0.485], [0.2, 0.06, 0.015]),
    part("box", "darkWood", [-0.28, 0.025, 0.45], [0.02, 0.05, 0.06]),
    part("box", "darkWood", [-0.12, 0.025, 0.45], [0.02, 0.05, 0.06]),
  ];
}

// frame (two posts and a beam), two ropes and the seat; it does not move
function swing(): FarmPart[] {
  return [
    part("box", "darkWood", [0.2, 0.1, 0.3], [0.02, 0.2, 0.02]),
    part("box", "darkWood", [0.5, 0.1, 0.3], [0.02, 0.2, 0.02]),
    part("box", "darkWood", [0.35, 0.2, 0.3], [0.32, 0.02, 0.02]),
    part("box", "canvas", [0.29, 0.14, 0.3], [0.005, 0.12, 0.005]),
    part("box", "canvas", [0.41, 0.14, 0.3], [0.005, 0.12, 0.005]),
    part("box", "plank", [0.35, 0.08, 0.3], [0.14, 0.015, 0.05]),
  ];
}

// four edge beams around the sand
function sandbox(): FarmPart[] {
  const { x, z, size } = SANDBOX;
  const edge = 0.02;
  return [
    part("box", "sawdust", [x, 0.025, z], [size - edge, 0.03, size - edge]),
    ...[-1, 1].flatMap((s) => [
      part(
        "box",
        "wood",
        [x, 0.02, z + (s * (size - edge)) / 2],
        [size, 0.04, edge],
      ),
      part(
        "box",
        "wood",
        [x + (s * (size - edge)) / 2, 0.02, z],
        [edge, 0.04, size - edge * 2],
      ),
    ]),
  ];
}

// Parts of the school relative to its tile: a timber schoolhouse with a pitched
// green roof, two solar panels, a bell turret, windows and a door at the back,
// and a gravel schoolyard in front of the entrance with a tree, a bench, a
// swing and a sandbox. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getSchoolLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    part("box", "gravel", [0, 0.005, 0.2], [1.3, 0.01, 0.7]),
    ...schoolhouse(),
    ...tree(),
    ...bench(),
    ...swing(),
    ...sandbox(),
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
