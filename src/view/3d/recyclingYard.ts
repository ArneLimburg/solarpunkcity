import { part, type FarmPart } from "./farms";

const BELT_TILT = 0.2;

// an open timber hall under a green roof with two solar panels, the electric
// crusher in it and a short conveyor belt leading out of it
function hall(): FarmPart[] {
  const post = (x: number, z: number) =>
    part("box", "wood", [x, 0.14, z], [0.04, 0.28, 0.04]);
  return [
    post(0.02, 0.15),
    post(0.43, 0.15),
    post(0.02, 0.46),
    post(0.43, 0.46),
    part("box", "moss", [0.225, 0.3, 0.305], [0.5, 0.04, 0.4]),
    part("box", "solar", [0.12, 0.34, 0.305], [0.18, 0.01, 0.28], 0, 0.2),
    part("box", "solar", [0.33, 0.34, 0.305], [0.18, 0.01, 0.28], 0, 0.2),
    part("box", "concrete", [0.225, 0.1, 0.3], [0.2, 0.2, 0.18]),
    part("prism", "stone", [0.225, 0.24, 0.3], [0.16, 0.08, 0.14]),
    part(
      "box",
      "darkWood",
      [0.225, 0.14, 0.04],
      [0.06, 0.03, 0.34],
      0,
      BELT_TILT,
    ),
  ];
}

// low timber walls that separate the bays
function walls(): FarmPart[] {
  const wall = (x: number) =>
    part("box", "wood", [x, 0.07, -0.3], [0.04, 0.14, 0.35]);
  return [wall(0.08), wall(0.36)];
}

// a heap of grey rubble, a heap of crushed stone below the belt and a bay with
// rusty steel scrap
function heaps(): FarmPart[] {
  const heap = (
    color: "concrete" | "stone",
    x: number,
    y: number,
    z: number,
    size: number,
  ) => part("sphere", color, [x, y, z], [size, size * 0.8, size]);
  return [
    heap("concrete", -0.38, 0.07, -0.3, 0.22),
    heap("concrete", -0.2, 0.06, -0.28, 0.16),
    heap("concrete", -0.3, 0.15, -0.3, 0.12),
    heap("stone", 0.225, 0.05, -0.2, 0.16),
    heap("stone", 0.2, 0.1, -0.2, 0.1),
    part("box", "rust", [0.43, 0.04, -0.34], [0.1, 0.08, 0.14]),
    part("box", "rust", [0.43, 0.1, -0.3], [0.08, 0.04, 0.1], 0.5),
    part("box", "rust", [0.44, 0.04, -0.2], [0.06, 0.06, 0.06], 0.3),
  ];
}

// Parts of the recycling yard relative to its tile: a gravel yard with an open
// timber hall under a green roof with solar panels, an electric crusher with a
// short conveyor belt, a heap of grey rubble, a heap of crushed stone and a bay
// with rusty steel scrap, separated by low timber walls. Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getRecyclingYardLayout(hexSize: number): FarmPart[] {
  return [
    part("box", "gravel", [0, 0.005, 0], [1, 0.01, 0.8]),
    ...hall(),
    ...walls(),
    ...heaps(),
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
