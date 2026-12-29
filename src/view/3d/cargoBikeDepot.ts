import { part, type FarmPart, type PaletteColor } from "./farms";

const WALL_HEIGHT = 0.26;
const HALL_X = -0.1; // center of the hall, the open front faces +Z
const HALL_Z = -0.2;
const HALL_WIDTH = 0.6;
const HALL_DEPTH = 0.3;
const RACK_X = 0.4;
const RACK_Z = 0.15;
const RACK_BIKE_X = [0.28, 0.34, 0.4, 0.46];
const RACK_COLORS: PaletteColor[] = ["poppy", "sunflower", "lavender", "moss"];

// A cargo bike with its length along Z, standing at (x, z): two six-sided
// wheels, a long frame, a timber cargo box at the front and a handlebar.
function cargoBike(x: number, z: number, color: PaletteColor): FarmPart[] {
  const wheel = (dz: number) =>
    part(
      "log",
      "bark",
      [x, 0.04, z + dz],
      [0.08, 0.012, 0.08],
      Math.PI / 2,
      Math.PI / 2,
    );
  return [
    wheel(-0.1),
    wheel(0.1),
    part("box", color, [x, 0.07, z], [0.012, 0.012, 0.22]),
    part("box", "plank", [x, 0.095, z + 0.07], [0.04, 0.03, 0.08]),
    part("box", "darkWood", [x, 0.095, z - 0.08], [0.02, 0.01, 0.04]),
    part("box", "darkWood", [x, 0.11, z - 0.11], [0.05, 0.01, 0.01]),
  ];
}

// open timber hall: back and side walls, posts at the front, green roof with
// two solar panels
function hall(): FarmPart[] {
  const sideX = HALL_WIDTH / 2;
  const wall = (dx: number) =>
    part(
      "box",
      "wood",
      [HALL_X + dx, WALL_HEIGHT / 2, HALL_Z],
      [0.02, WALL_HEIGHT, HALL_DEPTH],
    );
  const post = (dx: number) =>
    part(
      "box",
      "darkWood",
      [HALL_X + dx, WALL_HEIGHT / 2, HALL_Z + HALL_DEPTH / 2 + 0.01],
      [0.025, WALL_HEIGHT, 0.025],
    );
  const panel = (dx: number) =>
    part(
      "box",
      "solar",
      [HALL_X + dx, WALL_HEIGHT + 0.06, HALL_Z - 0.03],
      [0.24, 0.01, 0.14],
      0,
      -0.3,
    );
  return [
    part(
      "box",
      "plank",
      [HALL_X, 0.015, HALL_Z],
      [HALL_WIDTH, 0.01, HALL_DEPTH],
    ),
    part(
      "box",
      "wood",
      [HALL_X, WALL_HEIGHT / 2, HALL_Z - HALL_DEPTH / 2 + 0.01],
      [HALL_WIDTH, WALL_HEIGHT, 0.02],
    ),
    wall(-sideX),
    wall(sideX),
    post(-sideX),
    post(sideX),
    post(0),
    part(
      "box",
      "plant",
      [HALL_X, WALL_HEIGHT + 0.015, HALL_Z],
      [HALL_WIDTH + 0.06, 0.03, HALL_DEPTH + 0.06],
    ),
    panel(-0.15),
    panel(0.15),
  ];
}

// a loading ramp in front of the hall with stacks of crates on it and inside
function ramp(): FarmPart[] {
  const crate = (x: number, y: number, z: number) =>
    part("box", "plank", [x, y, z], [0.07, 0.06, 0.07]);
  return [
    part("box", "wood", [-0.1, 0.035, 0.02], [0.5, 0.07, 0.16]),
    part("box", "plank", [-0.1, 0.075, 0.02], [0.5, 0.01, 0.16]),
    part("box", "plank", [-0.1, 0.03, 0.17], [0.5, 0.01, 0.14], 0, 0.45),
    crate(-0.25, 0.11, 0.02),
    crate(-0.25, 0.17, 0.02),
    crate(-0.17, 0.11, 0.02),
    crate(0.02, 0.11, 0.0),
    crate(-0.08, 0.06, -0.2),
    crate(0, 0.06, -0.2),
    crate(0.08, 0.06, -0.2),
    crate(-0.04, 0.12, -0.2),
  ];
}

// a roofed rack with four cargo bikes in different colors
function rack(): FarmPart[] {
  const posts = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      part(
        "box",
        "darkWood",
        [RACK_X + sx * 0.14, 0.09, RACK_Z + sz * 0.17],
        [0.025, 0.18, 0.025],
      ),
    ),
  );
  return [
    ...posts,
    part("box", "plant", [RACK_X, 0.195, RACK_Z], [0.34, 0.03, 0.4]),
    ...RACK_BIKE_X.flatMap((x, i) => cargoBike(x, RACK_Z, RACK_COLORS[i])),
  ];
}

// the gravel yard below everything
function yard(): FarmPart[] {
  return [part("box", "gravel", [0.05, 0.005, 0], [1.1, 0.01, 0.75])];
}

// Parts of the cargo bike depot relative to its tile: a wide open timber hall
// with a green roof and two solar panels, a loading ramp with crates in front
// of it and a roofed rack with four cargo bikes beside it. The model does not
// show how many bikes are away. Pure and deterministic. hexSize is the side
// length of a hex; the parts are designed for 1.
export function getCargoBikeDepotLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...hall(), ...ramp(), ...rack()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
