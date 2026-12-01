import { part, type FarmPart } from "./farms";

// where a visitor stands (tile-relative, hexSize 1; scaled like the parts), on
// the forecourt in front of the entrance, for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.25, z: 0.36 },
  { x: 0, z: 0.36 },
  { x: 0.25, z: 0.36 },
  { x: -0.2, z: 0.5 },
  { x: 0, z: 0.5 },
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

// the forecourt and the hall behind the tall front
function hall(): FarmPart[] {
  return [
    part("box", "gravel", [0, 0.01, 0.1], [0.9, 0.02, 0.9]),
    part("box", "wood", [0, 0.2, -0.43], [0.7, 0.4, 0.04]),
    part("box", "wood", [-0.33, 0.2, -0.2], [0.04, 0.4, 0.5]),
    part("box", "wood", [0.33, 0.2, -0.2], [0.04, 0.4, 0.5]),
  ];
}

// the tall timber front with its gable
function front(): FarmPart[] {
  return [
    part("box", "wood", [0, 0.3, 0.1], [0.66, 0.6, 0.1]),
    part("prism", "roof", [0, 0.7, 0.1], [0.14, 0.2, 0.72], Math.PI / 2),
    part("box", "darkGlass", [0, 0.12, 0.155], [0.16, 0.24, 0.02]),
  ];
}

// the red curtain motif above the entrance: a valance and two drapes
function curtain(): FarmPart[] {
  return [
    part("box", "awning", [0, 0.54, 0.16], [0.4, 0.08, 0.03]),
    part("box", "awning", [-0.1, 0.4, 0.16], [0.16, 0.2, 0.02]),
    part("box", "awning", [0.1, 0.4, 0.16], [0.16, 0.2, 0.02]),
  ];
}

function lanterns(): FarmPart[] {
  return [-0.38, 0.38].flatMap((x) => [
    part("box", "darkWood", [x, 0.1, 0.25], [0.03, 0.2, 0.03]),
    part("box", "sunflower", [x, 0.23, 0.25], [0.07, 0.08, 0.07]),
  ]);
}

// the flat green roof of the hall with two solar panels
function roof(): FarmPart[] {
  const parts = [part("box", "moss", [0, 0.43, -0.2], [0.76, 0.06, 0.56])];
  for (const x of [-0.18, 0.18]) {
    parts.push(
      part("box", "solar", [x, 0.49, -0.25], [0.3, 0.02, 0.3], 0, -0.3),
    );
  }
  return parts;
}

// Parts of the theater relative to its tile: a timber building with a tall
// front and gable, a red curtain motif above the entrance, two lanterns, a
// green roof with solar panels and a small forecourt. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getTheaterLayout(hexSize: number): FarmPart[] {
  return [...hall(), ...front(), ...curtain(), ...lanterns(), ...roof()].map(
    scale(hexSize),
  );
}
