import { part, type FarmPart, type PaletteColor } from "./farms";

const HOUSE_X = -0.1; // center of the house, the glass door faces +Z
const HOUSE_Z = -0.2;
const HOUSE_WIDTH = 0.4;
const HOUSE_DEPTH = 0.3;
const WALL_HEIGHT = 0.2;
const FRONT_Z = HOUSE_Z + HOUSE_DEPTH / 2; // z of the front wall
const FLOOR = 0.03; // the floor is level with the top of the ramp
const RAMP_LENGTH = 0.3;
const RAMP_WIDTH = 0.14;
const RACK_X = 0.42;
const RACK_Z = -0.2;
const RACK_BIKE_Z = [-0.28, -0.12];
const WHEEL_DIAMETER = 0.09;
const WHEEL_BASE = 0.17;

// A cargo bike with its wheelbase along X, standing at (x, z): two six-sided
// wheels, a frame bar, a saddle, a handlebar and a timber cargo box over the
// front wheel.
function cargoBike(x: number, z: number, color: PaletteColor): FarmPart[] {
  const radius = WHEEL_DIAMETER / 2;
  const wheel = (dx: number) =>
    part(
      "log",
      "bark",
      [x + dx, radius, z],
      [WHEEL_DIAMETER, 0.015, WHEEL_DIAMETER],
      0,
      Math.PI / 2,
    );
  return [
    wheel(-WHEEL_BASE / 2),
    wheel(WHEEL_BASE / 2),
    part("box", color, [x, 0.07, z], [WHEEL_BASE, 0.012, 0.012]),
    part("box", color, [x - 0.05, 0.085, z], [0.012, 0.05, 0.012]),
    part("box", "darkWood", [x - 0.05, 0.115, z], [0.04, 0.01, 0.02]),
    part("box", color, [x - 0.01, 0.09, z], [0.012, 0.06, 0.012]),
    part("box", "darkWood", [x - 0.01, 0.12, z], [0.012, 0.012, 0.05]),
    part("box", "wood", [x + 0.055, 0.1, z], [0.07, 0.04, 0.06]),
  ];
}

// the timber house: solid walls, a green roof with two solar panels and a
// glass door with a window on each side
function house(): FarmPart[] {
  const panel = (dx: number) =>
    part(
      "box",
      "solar",
      [HOUSE_X + dx, WALL_HEIGHT + 0.06, HOUSE_Z - 0.03],
      [0.17, 0.01, 0.12],
      0,
      -0.3,
    );
  const window = (dx: number) =>
    part(
      "box",
      "glass",
      [HOUSE_X + dx, 0.12, FRONT_Z + 0.002],
      [0.08, 0.07, 0.01],
    );
  return [
    part(
      "box",
      "wood",
      [HOUSE_X, WALL_HEIGHT / 2, HOUSE_Z],
      [HOUSE_WIDTH, WALL_HEIGHT, HOUSE_DEPTH],
    ),
    part(
      "box",
      "plant",
      [HOUSE_X, WALL_HEIGHT + 0.015, HOUSE_Z],
      [HOUSE_WIDTH + 0.06, 0.03, HOUSE_DEPTH + 0.06],
    ),
    panel(-0.1),
    panel(0.1),
    // door frame and the glass door itself
    part(
      "box",
      "darkWood",
      [HOUSE_X, 0.09, FRONT_Z + 0.001],
      [0.12, 0.16, 0.01],
    ),
    part("box", "glass", [HOUSE_X, 0.09, FRONT_Z + 0.004], [0.1, 0.14, 0.01]),
    window(-0.14),
    window(0.14),
  ];
}

// a landing in front of the door and the wide ramp down to the ground,
// with a handrail on each side
function ramp(): FarmPart[] {
  const rampZ = FRONT_Z + RAMP_LENGTH / 2;
  const rail = (dx: number) =>
    part(
      "box",
      "darkWood",
      [HOUSE_X + dx, 0.05, rampZ],
      [0.01, 0.01, RAMP_LENGTH],
      0,
      Math.atan(FLOOR / RAMP_LENGTH),
    );
  return [
    part(
      "box",
      "plank",
      [HOUSE_X, FLOOR / 2, FRONT_Z + 0.02],
      [RAMP_WIDTH + 0.04, FLOOR, 0.04],
    ),
    part(
      "box",
      "plank",
      [HOUSE_X, FLOOR / 2, rampZ],
      [RAMP_WIDTH, 0.012, RAMP_LENGTH],
      0,
      Math.atan(FLOOR / RAMP_LENGTH),
    ),
    rail(-RAMP_WIDTH / 2),
    rail(RAMP_WIDTH / 2),
  ];
}

// a sign on a post with a red heart in pixel steps, no cross
function sign(): FarmPart[] {
  const x = 0.1;
  const z = 0.25;
  const cell = 0.02;
  const y = (row: number) => 0.2 - row * cell;
  const row = (r: number, from: number, to: number) =>
    part(
      "box",
      "poppy",
      [x + ((from + to) / 2 - 2) * cell, y(r), z + 0.012],
      [(to - from + 1) * cell, cell, 0.008],
    );
  return [
    part("box", "darkWood", [x, 0.07, z], [0.02, 0.14, 0.02]),
    part("box", "white", [x, 0.185, z], [0.14, 0.12, 0.015]),
    row(0, 0, 1),
    row(0, 3, 4),
    row(1, 0, 4),
    row(2, 1, 3),
    row(3, 2, 2),
  ];
}

// a tree with a bench beside its trunk
function bench(): FarmPart[] {
  const x = -0.5;
  const z = 0.2;
  return [
    part("box", "bark", [x, 0.09, z], [0.04, 0.18, 0.04]),
    part("sphere", "plant", [x, 0.27, z], [0.3, 0.22, 0.3]),
    part("box", "plank", [x + 0.09, 0.05, z], [0.05, 0.015, 0.2]),
    part("box", "plank", [x + 0.115, 0.08, z], [0.012, 0.05, 0.2]),
    part("box", "darkWood", [x + 0.09, 0.025, z - 0.08], [0.03, 0.05, 0.015]),
    part("box", "darkWood", [x + 0.09, 0.025, z + 0.08], [0.03, 0.05, 0.015]),
  ];
}

// a roofed rack with two cargo bikes
function rack(): FarmPart[] {
  const posts = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      part(
        "box",
        "darkWood",
        [RACK_X + sx * 0.12, 0.09, RACK_Z + sz * 0.17],
        [0.025, 0.18, 0.025],
      ),
    ),
  );
  return [
    ...posts,
    part("box", "plant", [RACK_X, 0.195, RACK_Z], [0.3, 0.03, 0.4]),
    ...cargoBike(RACK_X, RACK_BIKE_Z[0], "sunflower"),
    ...cargoBike(RACK_X, RACK_BIKE_Z[1], "moss"),
  ];
}

// the gravel yard below everything
function yard(): FarmPart[] {
  return [part("box", "gravel", [0, 0.005, 0], [1, 0.01, 0.7])];
}

// Parts of the care center relative to its tile: a small single-storey timber
// house with a green roof and two solar panels, a wide barrier-free ramp to a
// glass door, a sign with a heart, a bench under a tree and a roofed rack with
// two cargo bikes. Pure and deterministic. hexSize is the side length of a
// hex; the parts are designed for 1.
export function getCareCenterLayout(hexSize: number): FarmPart[] {
  return [
    ...yard(),
    ...house(),
    ...ramp(),
    ...sign(),
    ...bench(),
    ...rack(),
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
