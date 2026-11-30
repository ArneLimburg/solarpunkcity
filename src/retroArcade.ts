import { part, type FarmPart } from "./farms";

// where a visitor plays (tile-relative, hexSize 1; scaled like the parts), in
// front of the glass, for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.25, z: 0.35 },
  { x: 0, z: 0.4 },
  { x: 0.25, z: 0.35 },
  { x: 0.45, z: 0.2 },
];

const CABINET_XS = [-0.27, -0.09, 0.09, 0.27];
// the letters of the sign as simple blocks, one per letter of "ARCADE"
const LETTER_XS = [-0.225, -0.135, -0.045, 0.045, 0.135, 0.225];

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

function shell(): FarmPart[] {
  return [
    part("box", "plank", [0, 0.01, -0.2], [0.8, 0.02, 0.5]),
    part("box", "wood", [0, 0.2, -0.43], [0.8, 0.4, 0.04]),
    part("box", "wood", [-0.38, 0.2, -0.2], [0.04, 0.4, 0.5]),
    part("box", "wood", [0.38, 0.2, -0.2], [0.04, 0.4, 0.5]),
    part("box", "wood", [0, 0.37, 0.04], [0.8, 0.06, 0.04]),
    // glass front
    part("box", "glass", [0, 0.17, 0.04], [0.72, 0.3, 0.02]),
  ];
}

function roof(): FarmPart[] {
  const parts = [part("box", "moss", [0, 0.43, -0.2], [0.9, 0.06, 0.6])];
  for (const x of [-0.2, 0.2]) {
    parts.push(
      part("box", "solar", [x, 0.49, -0.3], [0.32, 0.02, 0.28], 0, -0.3),
    );
  }
  return parts;
}

function cabinets(): FarmPart[] {
  return CABINET_XS.flatMap((x) => [
    part("box", "darkGlass", [x, 0.15, -0.33], [0.14, 0.26, 0.12]),
    part("box", "lavender", [x, 0.2, -0.265], [0.1, 0.08, 0.01]),
    part("box", "poppy", [x, 0.12, -0.265], [0.1, 0.02, 0.01]),
  ]);
}

// the sign above the entrance: a glowing box with the letters in front
function sign(): FarmPart[] {
  return [
    part("box", "wood", [-0.28, 0.52, 0.0], [0.03, 0.18, 0.03]),
    part("box", "wood", [0.28, 0.52, 0.0], [0.03, 0.18, 0.03]),
    part("box", "glow", [0, 0.58, 0.04], [0.6, 0.14, 0.04]),
    ...LETTER_XS.map((x) =>
      part("box", "darkGlass", [x, 0.58, 0.07], [0.06, 0.09, 0.02]),
    ),
  ];
}

// Parts of the retro arcade relative to its tile: a timber building with a flat
// green roof and solar panels, a glass front, four arcade cabinets behind it
// and a glowing "ARCADE" sign above the entrance. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getRetroArcadeLayout(hexSize: number): FarmPart[] {
  return [...shell(), ...roof(), ...cabinets(), ...sign()].map(scale(hexSize));
}
