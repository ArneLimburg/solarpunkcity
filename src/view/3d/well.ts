import { part, type FarmPart } from "./farms";

const CURB_HEIGHT = 0.18;
const POST_HEIGHT = 0.34;

// a round stone curb with a dark water surface, two timber posts and a small
// green roof over it
function wellHouse(): FarmPart[] {
  return [
    part("cylinder", "stone", [0, CURB_HEIGHT / 2, 0], [0.4, CURB_HEIGHT, 0.4]),
    part(
      "cylinder",
      "darkGlass",
      [0, CURB_HEIGHT + 0.005, 0],
      [0.28, 0.01, 0.28],
    ),
    part(
      "box",
      "wood",
      [0, CURB_HEIGHT + POST_HEIGHT / 2, -0.17],
      [0.04, POST_HEIGHT, 0.04],
    ),
    part(
      "box",
      "wood",
      [0, CURB_HEIGHT + POST_HEIGHT / 2, 0.17],
      [0.04, POST_HEIGHT, 0.04],
    ),
    part(
      "prism",
      "moss",
      [0, CURB_HEIGHT + POST_HEIGHT + 0.06, 0],
      [0.3, 0.12, 0.44],
    ),
  ];
}

// a hand pump on a stone base with a small solar panel on a post
function pump(): FarmPart[] {
  return [
    part("box", "stone", [0.38, 0.04, 0.05], [0.12, 0.08, 0.12]),
    part("cylinder", "darkWood", [0.38, 0.2, 0.05], [0.06, 0.24, 0.06]),
    part("box", "darkWood", [0.34, 0.3, 0.05], [0.1, 0.03, 0.03]),
    part("box", "wood", [0.38, 0.15, -0.2], [0.03, 0.3, 0.03]),
    part("box", "solar", [0.38, 0.32, -0.2], [0.22, 0.02, 0.16], 0, -0.5),
  ];
}

// a timber water trough beside the well, filled with water
function trough(): FarmPart[] {
  return [
    part("openBox", "wood", [-0.38, 0.06, 0.05], [0.18, 0.12, 0.42]),
    part("box", "darkGlass", [-0.38, 0.09, 0.05], [0.12, 0.01, 0.36]),
  ];
}

// Parts of the well relative to its tile: a stone curb with a small timber
// and green roof, a pump with a solar panel and a water trough. Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getWellLayout(hexSize: number): FarmPart[] {
  return [...wellHouse(), ...pump(), ...trough()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
