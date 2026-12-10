import { part, type FarmPart } from "./farms";

const BELT_TILT = 0.25;
const ARM_TILT = 0.5;

// a stepped grey rock face: three terraces, each narrower and higher
function rockFace(): FarmPart[] {
  return [
    part("box", "stone", [-0.15, 0.04, 0.25], [0.6, 0.08, 0.24]),
    part("box", "stone", [-0.15, 0.12, 0.29], [0.5, 0.08, 0.16]),
    part("box", "stone", [-0.15, 0.2, 0.33], [0.4, 0.08, 0.08]),
    part("box", "earth", [-0.15, 0.005, 0.1], [0.5, 0.01, 0.1]),
  ];
}

// a sloped conveyor belt on two posts (the belt runs along X) below a small
// timber shelter with a green roof and a solar panel
function conveyor(): FarmPart[] {
  const post = (x: number, z: number) =>
    part("box", "wood", [x, 0.14, z], [0.04, 0.28, 0.04]);
  return [
    part(
      "box",
      "darkWood",
      [0.3, 0.15, 0],
      [0.06, 0.03, 0.4],
      Math.PI / 2,
      BELT_TILT,
    ),
    part("box", "wood", [0.28, 0.06, 0], [0.03, 0.12, 0.05]),
    part("box", "wood", [0.38, 0.09, 0], [0.03, 0.18, 0.05]),
    post(0.4, -0.06),
    post(0.5, -0.06),
    post(0.4, 0.06),
    post(0.5, 0.06),
    part("prism", "moss", [0.45, 0.35, 0], [0.2, 0.14, 0.2]),
    part("box", "solar", [0.45, 0.45, 0], [0.14, 0.01, 0.1], 0, 0.3),
  ];
}

// heaps of gravel and crushed stone: below the end of the belt and at the rock
function heaps(): FarmPart[] {
  const heap = (
    color: "gravel" | "stone",
    x: number,
    y: number,
    z: number,
    size: number,
  ) => part("sphere", color, [x, y, z], [size, size * 0.8, size]);
  return [
    heap("gravel", 0.4, 0.05, -0.25, 0.12),
    heap("gravel", 0.5, 0.05, -0.22, 0.12),
    heap("gravel", 0.45, 0.05, -0.33, 0.12),
    heap("gravel", 0.45, 0.12, -0.26, 0.1),
    heap("stone", -0.48, 0.05, 0.02, 0.1),
    heap("stone", -0.4, 0.05, -0.05, 0.1),
    heap("stone", -0.45, 0.1, 0, 0.08),
  ];
}

// a small electric excavator (tracks, green body, white cab, arm, bucket)
function excavator(): FarmPart[] {
  return [
    part("box", "bark", [-0.1, 0.03, -0.4], [0.3, 0.06, 0.07]),
    part("box", "bark", [-0.1, 0.03, -0.22], [0.3, 0.06, 0.07]),
    part("box", "moss", [-0.1, 0.1, -0.31], [0.24, 0.08, 0.2]),
    part("box", "white", [-0.02, 0.18, -0.31], [0.1, 0.1, 0.12]),
    part("box", "solar", [-0.14, 0.15, -0.31], [0.08, 0.01, 0.1]),
    part(
      "box",
      "darkWood",
      [-0.3, 0.17, -0.31],
      [0.04, 0.03, 0.22],
      Math.PI / 2,
      ARM_TILT,
    ),
    part("box", "stone", [-0.42, 0.1, -0.31], [0.06, 0.06, 0.08]),
  ];
}

// Parts of the quarry relative to its tile: a stepped grey rock face, heaps of
// gravel and crushed stone, a conveyor belt with a small shelter and an
// electric excavator. Pure and deterministic. hexSize is the side length of a
// hex; the parts are designed for 1.
export function getQuarryLayout(hexSize: number): FarmPart[] {
  return [...rockFace(), ...conveyor(), ...heaps(), ...excavator()].map(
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
