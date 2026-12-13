import { part, type FarmPart } from "./farms";

const BELT_TILT = 0.25;

// four boxes around a rectangle: a rim of one pit terrace (hw, hd: half size)
function frame(
  [cx, cz]: [number, number],
  [hw, hd]: [number, number],
  thickness: number,
  height: number,
): FarmPart[] {
  const rim = (x: number, z: number, w: number, d: number) =>
    part("box", "rust", [x, height / 2, z], [w, height, d]);
  return [
    rim(cx, cz - hd + thickness / 2, 2 * hw, thickness),
    rim(cx, cz + hd - thickness / 2, 2 * hw, thickness),
    rim(cx - hw + thickness / 2, cz, thickness, 2 * hd - 2 * thickness),
    rim(cx + hw - thickness / 2, cz, thickness, 2 * hd - 2 * thickness),
  ];
}

// a stepped open pit: a high outer terrace, a lower inner one and the floor
function pit(): FarmPart[] {
  return [
    ...frame([-0.15, 0.1], [0.32, 0.22], 0.07, 0.08),
    ...frame([-0.15, 0.1], [0.25, 0.15], 0.07, 0.04),
    part("box", "clay", [-0.15, 0.005, 0.1], [0.36, 0.01, 0.16]),
  ];
}

// a sloped conveyor belt from the pit to the head frame on two posts (the belt
// runs along X)
function conveyor(): FarmPart[] {
  return [
    part(
      "box",
      "darkWood",
      [0.3, 0.15, 0.1],
      [0.06, 0.03, 0.4],
      Math.PI / 2,
      BELT_TILT,
    ),
    part("box", "wood", [0.28, 0.06, 0.1], [0.03, 0.12, 0.05]),
    part("box", "wood", [0.38, 0.09, 0.1], [0.03, 0.18, 0.05]),
  ];
}

// a small head frame of timber with a green roof and a solar panel
function headFrame(): FarmPart[] {
  const post = (x: number, z: number) =>
    part("box", "wood", [x, 0.14, z], [0.04, 0.28, 0.04]);
  return [
    post(0.4, 0.04),
    post(0.5, 0.04),
    post(0.4, 0.16),
    post(0.5, 0.16),
    part("prism", "moss", [0.45, 0.35, 0.1], [0.2, 0.14, 0.2]),
    part("box", "solar", [0.45, 0.45, 0.1], [0.14, 0.01, 0.1], 0, 0.3),
  ];
}

// the heap of ore pellets below the end of the belt
function oreHeap(): FarmPart[] {
  const pellets = (x: number, y: number, z: number, size: number) =>
    part("sphere", "ore", [x, y, z], [size, size, size]);
  return [
    pellets(0.4, 0.05, -0.15, 0.1),
    pellets(0.5, 0.05, -0.12, 0.1),
    pellets(0.45, 0.05, -0.23, 0.1),
    pellets(0.45, 0.11, -0.16, 0.09),
  ];
}

// an electric dump truck (green body, white cab, ore load, four wheels)
function dumpTruck(): FarmPart[] {
  const wheel = (x: number, z: number) =>
    part("cylinder", "bark", [x, 0.035, z], [0.07, 0.03, 0.07], 0, Math.PI / 2);
  return [
    wheel(-0.2, -0.3),
    wheel(-0.2, -0.4),
    wheel(0, -0.3),
    wheel(0, -0.4),
    part("box", "moss", [-0.1, 0.1, -0.35], [0.34, 0.07, 0.14]),
    part("box", "white", [0.07, 0.14, -0.35], [0.1, 0.09, 0.14]),
    part("sphere", "ore", [-0.15, 0.16, -0.35], [0.2, 0.08, 0.12]),
  ];
}

// Parts of the mine relative to its tile: a stepped reddish-brown open pit, a
// conveyor belt with a small head frame, a heap of ore pellets and an electric
// dump truck. Pure and deterministic. hexSize is the side length of a hex; the
// parts are designed for 1.
export function getMineLayout(hexSize: number): FarmPart[] {
  return [
    ...pit(),
    ...conveyor(),
    ...headFrame(),
    ...oreHeap(),
    ...dumpTruck(),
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
