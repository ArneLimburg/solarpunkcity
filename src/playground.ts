import { part, type FarmPart } from "./farms";

// where a child plays (tile-relative, hexSize 1; scaled like the parts), for
// the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.35, z: 0.3 }, // at the end of the slide
  { x: 0.3, z: -0.3 }, // below the climbing frame
  { x: 0.3, z: 0.25 }, // at the seesaw
  { x: -0.1, z: 0.1 }, // at the roundabout
];

const SLIDE_X = -0.35;
const SLIDE_Z = -0.25;
const PLATFORM_HEIGHT = 0.2;
const FRAME_X = 0.3;
const FRAME_Z = -0.3;

const scale = (hexSize: number) => (p: FarmPart) => ({
  ...p,
  x: p.x * hexSize,
  y: p.y * hexSize,
  z: p.z * hexSize,
  width: p.width * hexSize,
  height: p.height * hexSize,
  depth: p.depth * hexSize,
});

// the visitor spots of a tile with the given hex size, relative to the tile
export function getVisitorSpots(hexSize: number): VisitorSpot[] {
  return VISITOR_SPOTS.map(({ x, z }) => ({ x: x * hexSize, z: z * hexSize }));
}

function slide(): FarmPart[] {
  const parts: FarmPart[] = [
    part(
      "box",
      "plank",
      [SLIDE_X, PLATFORM_HEIGHT, SLIDE_Z],
      [0.16, 0.02, 0.16],
    ),
  ];
  for (const dx of [-0.07, 0.07]) {
    for (const dz of [-0.07, 0.07]) {
      parts.push(
        part(
          "box",
          "wood",
          [SLIDE_X + dx, PLATFORM_HEIGHT / 2, SLIDE_Z + dz],
          [0.02, PLATFORM_HEIGHT, 0.02],
        ),
      );
    }
  }
  // the ladder on the -X side
  for (const dz of [-0.04, 0.04]) {
    parts.push(
      part(
        "box",
        "wood",
        [SLIDE_X - 0.1, PLATFORM_HEIGHT / 2, SLIDE_Z + dz],
        [0.015, PLATFORM_HEIGHT, 0.015],
      ),
    );
  }
  for (const y of [0.05, 0.1, 0.15]) {
    parts.push(
      part("box", "wood", [SLIDE_X - 0.1, y, SLIDE_Z], [0.015, 0.015, 0.09]),
    );
  }
  // the chute from the platform down to the +Z side
  parts.push(
    part(
      "box",
      "foam",
      [SLIDE_X, PLATFORM_HEIGHT / 2 + 0.01, SLIDE_Z + 0.26],
      [0.1, 0.015, 0.38],
      0,
      0.5,
    ),
  );
  return parts;
}

function climbingFrame(): FarmPart[] {
  const parts: FarmPart[] = [];
  for (const dx of [-0.1, 0.1]) {
    for (const dz of [-0.07, 0.07]) {
      parts.push(
        part(
          "box",
          "darkWood",
          [FRAME_X + dx, 0.11, FRAME_Z + dz],
          [0.02, 0.22, 0.02],
        ),
      );
    }
  }
  // top bars and rungs in between
  for (const dz of [-0.07, 0.07]) {
    parts.push(
      part(
        "box",
        "darkWood",
        [FRAME_X, 0.22, FRAME_Z + dz],
        [0.22, 0.02, 0.02],
      ),
    );
  }
  for (const dx of [-0.05, 0, 0.05]) {
    parts.push(
      part("box", "wood", [FRAME_X + dx, 0.22, FRAME_Z], [0.015, 0.015, 0.14]),
    );
  }
  for (const y of [0.07, 0.14]) {
    parts.push(
      part("box", "wood", [FRAME_X + 0.1, y, FRAME_Z], [0.015, 0.015, 0.14]),
    );
  }
  return parts;
}

function seesaw(): FarmPart[] {
  return [
    part("prism", "stone", [0.3, 0.04, 0.25], [0.06, 0.08, 0.08]),
    // along Z, so that the tilt around X raises one end
    part("box", "poppy", [0.3, 0.09, 0.25], [0.06, 0.02, 0.4], 0, 0.15),
  ];
}

function roundabout(): FarmPart[] {
  return [
    part("cylinder", "sunflower", [-0.1, 0.03, 0.1], [0.3, 0.02, 0.3]),
    part("cylinder", "stone", [-0.1, 0.015, 0.1], [0.04, 0.03, 0.04]),
    part("box", "stone", [-0.1, 0.09, 0.1], [0.12, 0.02, 0.02]),
    part("box", "stone", [-0.1, 0.09, 0.1], [0.02, 0.02, 0.12]),
  ];
}

function bench(): FarmPart[] {
  return [
    part("box", "plank", [0.05, 0.07, 0.48], [0.22, 0.02, 0.07]),
    part("box", "plank", [0.05, 0.12, 0.52], [0.22, 0.05, 0.015]),
    part("box", "darkWood", [-0.04, 0.035, 0.48], [0.02, 0.07, 0.06]),
    part("box", "darkWood", [0.14, 0.035, 0.48], [0.02, 0.07, 0.06]),
  ];
}

function tree(): FarmPart[] {
  return [
    part("cylinder", "bark", [-0.1, 0.12, -0.4], [0.07, 0.24, 0.07]),
    part("sphere", "plant", [-0.1, 0.34, -0.4], [0.3, 0.26, 0.3]),
  ];
}

// Parts of the playground relative to its tile: sand ground, a slide with
// ladder and platform, a climbing frame, a seesaw, a roundabout, a bench and a
// tree. No swing and no sandbox (those belong to the schoolyard). Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getPlaygroundLayout(hexSize: number): FarmPart[] {
  return [
    part("box", "sawdust", [0, 0.005, 0], [1.2, 0.01, 1.1]),
    ...slide(),
    ...climbingFrame(),
    ...seesaw(),
    ...roundabout(),
    ...bench(),
    ...tree(),
  ].map(scale(hexSize));
}
