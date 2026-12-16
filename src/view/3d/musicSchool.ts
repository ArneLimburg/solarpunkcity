import { part, type FarmPart } from "./farms";

// where a visitor stands (tile-relative, hexSize 1; scaled like the parts): two
// at the piano and music stands behind the glass front, two on the forecourt
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.2, z: 0.3 },
  { x: 0.2, z: 0.3 },
  { x: -0.2, z: 0.5 },
  { x: 0.2, z: 0.5 },
];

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

// the gravel forecourt, the timber walls and the large glass front
function building(): FarmPart[] {
  return [
    part("box", "gravel", [0, 0.01, 0.1], [0.9, 0.02, 0.9]),
    part("box", "wood", [0, 0.17, -0.4], [0.7, 0.34, 0.04]),
    part("box", "wood", [-0.33, 0.17, -0.15], [0.04, 0.34, 0.54]),
    part("box", "wood", [0.33, 0.17, -0.15], [0.04, 0.34, 0.54]),
    part("box", "glass", [0, 0.19, 0.12], [0.6, 0.3, 0.01]),
    part("box", "wood", [0, 0.02, -0.15], [0.62, 0.02, 0.54]),
  ];
}

// the flat green roof with two solar panels
function roof(): FarmPart[] {
  const parts = [part("box", "moss", [0, 0.37, -0.15], [0.76, 0.06, 0.62])];
  for (const x of [-0.18, 0.18]) {
    parts.push(
      part("box", "solar", [x, 0.43, -0.2], [0.3, 0.02, 0.3], 0, -0.3),
    );
  }
  return parts;
}

// the instruments behind the glass: a grand piano with its stool and two music
// stands
function instruments(): FarmPart[] {
  const parts = [
    part("box", "darkWood", [-0.12, 0.1, -0.15], [0.3, 0.1, 0.22]),
    part("box", "darkWood", [-0.24, 0.04, -0.15], [0.03, 0.08, 0.03]),
    part("box", "darkWood", [0, 0.04, -0.07], [0.03, 0.08, 0.03]),
    part("box", "darkWood", [0, 0.04, -0.23], [0.03, 0.08, 0.03]),
    part("box", "canvas", [-0.12, 0.05, 0.02], [0.14, 0.04, 0.08]),
  ];
  for (const x of [0.15, 0.27]) {
    parts.push(
      part("box", "darkWood", [x, 0.08, 0.0], [0.02, 0.16, 0.02]),
      part("box", "canvas", [x, 0.17, 0.0], [0.1, 0.07, 0.01]),
    );
  }
  return parts;
}

// the sign above the entrance: a music note (head and stem) on a board
function sign(): FarmPart[] {
  return [
    part("box", "wood", [0, 0.31, 0.13], [0.2, 0.08, 0.02]),
    part("box", "darkGlass", [-0.02, 0.3, 0.145], [0.04, 0.03, 0.01]),
    part("box", "darkGlass", [0.0, 0.325, 0.145], [0.01, 0.06, 0.01]),
  ];
}

// the bench on the forecourt
function bench(): FarmPart[] {
  return [
    part("box", "wood", [0.3, 0.07, 0.4], [0.2, 0.03, 0.08]),
    part("box", "darkWood", [0.22, 0.03, 0.4], [0.02, 0.06, 0.06]),
    part("box", "darkWood", [0.38, 0.03, 0.4], [0.02, 0.06, 0.06]),
  ];
}

// Parts of the music school relative to its tile: a small timber building with
// a green roof and solar panels, large windows with a piano and music stands
// behind the glass, a music note sign and a forecourt with a bench. Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getMusicSchoolLayout(hexSize: number): FarmPart[] {
  return [
    ...building(),
    ...roof(),
    ...instruments(),
    ...sign(),
    ...bench(),
  ].map(scale(hexSize));
}
