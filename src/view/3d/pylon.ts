import { part, type FarmPart } from "./farms";

// height of the mast and of the point where the cables hang, above the tile
export const PYLON_HEIGHT = 1.35;
export const PYLON_ARM_Y = 1.27;
// half the length of the cross arm: the cables end at its insulators
export const PYLON_ARM_HALF = 0.2;

const MAST_WIDTH = 0.07;
const MEADOW_FLOWERS: ["poppy" | "sunflower" | "lavender", number, number][] = [
  ["poppy", 0.2, 0.12],
  ["sunflower", -0.18, 0.2],
  ["lavender", 0.05, -0.24],
  ["poppy", -0.26, -0.1],
  ["sunflower", 0.27, -0.15],
  ["lavender", -0.08, 0.3],
];

// a slim timber mast with a cross arm, a brace and three insulators
function mast(): FarmPart[] {
  return [
    part(
      "box",
      "wood",
      [0, PYLON_HEIGHT / 2, 0],
      [MAST_WIDTH, PYLON_HEIGHT, MAST_WIDTH],
    ),
    part(
      "box",
      "darkWood",
      [0, PYLON_ARM_Y - 0.04, 0],
      [PYLON_ARM_HALF * 2, 0.04, 0.05],
    ),
    part(
      "box",
      "darkWood",
      [0.1, PYLON_ARM_Y - 0.14, 0],
      [0.04, 0.2, 0.03],
      0,
      0,
    ),
    part(
      "box",
      "darkWood",
      [-0.1, PYLON_ARM_Y - 0.14, 0],
      [0.04, 0.2, 0.03],
      0,
      0,
    ),
    ...[-PYLON_ARM_HALF, 0, PYLON_ARM_HALF].map((x) =>
      part(
        "cylinder",
        "white",
        [x, PYLON_ARM_Y - 0.005, 0],
        [0.04, 0.06, 0.04],
      ),
    ),
  ];
}

// a small flower meadow at the foot of the mast
function meadow(): FarmPart[] {
  return [
    part("cylinder", "plant", [0, 0.015, 0], [0.7, 0.03, 0.7]),
    ...MEADOW_FLOWERS.map(([color, x, z]) =>
      part("sphere", color, [x, 0.06, z], [0.06, 0.06, 0.06]),
    ),
  ];
}

// Parts of the pylon relative to its tile: a slim timber mast with a cross
// arm and insulators and a small flower meadow at its foot. Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getPylonLayout(hexSize: number): FarmPart[] {
  return [...mast(), ...meadow()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
