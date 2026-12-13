import { part, type FarmPart, type PaletteColor } from "./farms";

const WALL_HEIGHT = 0.22;
const WORKSHOP_X = -0.12; // center of the workshop, the open front faces +Z
const WORKSHOP_Z = -0.15;
const WORKSHOP_WIDTH = 0.4;
const WORKSHOP_DEPTH = 0.3;
const WHEEL_DIAMETER = 0.1;
const WHEEL_BASE = 0.14;
const RACK_X = 0.4;
const RACK_Z = 0.05;
const RACK_BIKE_Z = [-0.1, 0, 0.1, 0.2];
const RACK_COLORS: PaletteColor[] = ["poppy", "sunflower", "lavender", "moss"];

// A bike with its wheelbase along X, standing at (x, z); `lift` raises it
// (repair stand). Two six-sided wheels, a frame bar, seat post with saddle and
// a stem with handlebar.
function bike(x: number, z: number, color: PaletteColor, lift = 0): FarmPart[] {
  const radius = WHEEL_DIAMETER / 2;
  const wheel = (dx: number) =>
    part(
      "log",
      "bark",
      [x + dx, lift + radius, z],
      [WHEEL_DIAMETER, 0.015, WHEEL_DIAMETER],
      0,
      Math.PI / 2,
    );
  return [
    wheel(-WHEEL_BASE / 2),
    wheel(WHEEL_BASE / 2),
    part("box", color, [x, lift + 0.075, z], [WHEEL_BASE, 0.012, 0.012]),
    part("box", color, [x - 0.04, lift + 0.09, z], [0.012, 0.05, 0.012]),
    part("box", "darkWood", [x - 0.04, lift + 0.12, z], [0.04, 0.01, 0.02]),
    part("box", color, [x + 0.06, lift + 0.09, z], [0.012, 0.06, 0.012]),
    part("box", "darkWood", [x + 0.06, lift + 0.12, z], [0.012, 0.012, 0.05]),
  ];
}

// timber walls open to the front, a green roof with two solar panels
function workshop(): FarmPart[] {
  const sideX = WORKSHOP_WIDTH / 2;
  const wall = (dx: number) =>
    part(
      "box",
      "wood",
      [WORKSHOP_X + dx, WALL_HEIGHT / 2, WORKSHOP_Z],
      [0.02, WALL_HEIGHT, WORKSHOP_DEPTH],
    );
  const post = (dx: number) =>
    part(
      "box",
      "darkWood",
      [
        WORKSHOP_X + dx,
        WALL_HEIGHT / 2,
        WORKSHOP_Z + WORKSHOP_DEPTH / 2 + 0.01,
      ],
      [0.025, WALL_HEIGHT, 0.025],
    );
  const panel = (dx: number) =>
    part(
      "box",
      "solar",
      [WORKSHOP_X + dx, WALL_HEIGHT + 0.06, WORKSHOP_Z - 0.03],
      [0.17, 0.01, 0.12],
      0,
      -0.3,
    );
  return [
    part(
      "box",
      "plank",
      [WORKSHOP_X, 0.015, WORKSHOP_Z],
      [WORKSHOP_WIDTH, 0.01, WORKSHOP_DEPTH],
    ),
    part(
      "box",
      "wood",
      [WORKSHOP_X, WALL_HEIGHT / 2, WORKSHOP_Z - WORKSHOP_DEPTH / 2 + 0.01],
      [WORKSHOP_WIDTH, WALL_HEIGHT, 0.02],
    ),
    wall(-sideX),
    wall(sideX),
    post(-sideX),
    post(sideX),
    part(
      "box",
      "plant",
      [WORKSHOP_X, WALL_HEIGHT + 0.015, WORKSHOP_Z],
      [WORKSHOP_WIDTH + 0.06, 0.03, WORKSHOP_DEPTH + 0.06],
    ),
    panel(-0.11),
    panel(0.1),
  ];
}

// a workbench along the left wall and a repair stand holding one bike
function inside(): FarmPart[] {
  const z = WORKSHOP_Z - 0.03;
  return [
    part("box", "wood", [-0.23, 0.04, z], [0.15, 0.06, 0.06]),
    part("box", "plank", [-0.23, 0.0775, z], [0.17, 0.015, 0.08]),
    part("box", "darkWood", [-0.04, 0.03, z], [0.12, 0.02, 0.04]),
    part("box", "darkWood", [-0.04, 0.05, z], [0.015, 0.04, 0.015]),
    ...bike(-0.04, z, "white", 0.05),
  ];
}

// a roofed rack with four bikes in different colors
function rack(): FarmPart[] {
  const posts = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      part(
        "box",
        "darkWood",
        [RACK_X + sx * 0.13, 0.09, RACK_Z + sz * 0.2],
        [0.025, 0.18, 0.025],
      ),
    ),
  );
  return [
    ...posts,
    part("box", "plant", [RACK_X, 0.195, RACK_Z], [0.3, 0.03, 0.46]),
    ...RACK_BIKE_Z.flatMap((z, i) => bike(RACK_X, z, RACK_COLORS[i])),
  ];
}

// an air pump post in front of the workshop
function pump(): FarmPart[] {
  return [
    part("box", "stone", [0.14, 0.07, 0.24], [0.03, 0.14, 0.03]),
    part("box", "awning", [0.14, 0.15, 0.24], [0.05, 0.03, 0.05]),
  ];
}

// the gravel yard below everything
function yard(): FarmPart[] {
  return [part("box", "gravel", [0.12, 0.005, 0], [1, 0.01, 0.7])];
}

// Parts of the bike workshop relative to its tile: a small timber workshop
// with a green roof and two solar panels, an open front with a workbench and a
// repair stand holding a bike, beside it a roofed rack with four bikes and an
// air pump post. Pure and deterministic. hexSize is the side length of a hex;
// the parts are designed for 1.
export function getBikeWorkshopLayout(hexSize: number): FarmPart[] {
  return [...yard(), ...workshop(), ...inside(), ...rack(), ...pump()].map(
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
