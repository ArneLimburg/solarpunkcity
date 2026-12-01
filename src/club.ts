import { part, type FarmPart } from "./farms";

// where a visitor stands (tile-relative, hexSize 1; scaled like the parts), in
// front of the entrance, for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.3, z: 0.38 },
  { x: -0.18, z: 0.45 },
  { x: -0.06, z: 0.4 },
  { x: 0.06, z: 0.45 },
  { x: 0.18, z: 0.4 },
  { x: 0.3, z: 0.38 },
];

// colored lamps along the facade (non-emissive accents next to the light strips)
const LAMP_XS = [-0.3, -0.15, 0.15, 0.3];
const LAMP_COLORS = ["poppy", "sunflower", "lavender", "plant"] as const;
// the letters of the sign as simple blocks, one per letter of "CLUB"
const LETTER_XS = [-0.12, -0.04, 0.04, 0.12];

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

// dark timber building with a door in the glass front
function shell(): FarmPart[] {
  return [
    part("box", "darkWood", [0, 0.01, -0.15], [0.8, 0.02, 0.6]),
    part("box", "darkWood", [0, 0.2, -0.43], [0.8, 0.4, 0.04]),
    part("box", "darkWood", [-0.38, 0.2, -0.15], [0.04, 0.4, 0.6]),
    part("box", "darkWood", [0.38, 0.2, -0.15], [0.04, 0.4, 0.6]),
    part("box", "darkWood", [-0.25, 0.2, 0.13], [0.26, 0.4, 0.04]),
    part("box", "darkWood", [0.25, 0.2, 0.13], [0.26, 0.4, 0.04]),
    // glass entrance between the timber sides
    part("box", "glass", [0, 0.17, 0.13], [0.24, 0.3, 0.02]),
  ];
}

function roof(): FarmPart[] {
  const parts = [part("box", "moss", [0, 0.43, -0.15], [0.9, 0.06, 0.7])];
  for (const x of [-0.2, 0.2]) {
    parts.push(
      part("box", "solar", [x, 0.49, -0.25], [0.32, 0.02, 0.28], 0, -0.3),
    );
  }
  return parts;
}

// colorful light strips along the facade, with a colored lamp between them
function lights(): FarmPart[] {
  return [
    part("box", "glowCyan", [-0.25, 0.32, 0.16], [0.26, 0.025, 0.02]),
    part("box", "glowYellow", [0.25, 0.32, 0.16], [0.26, 0.025, 0.02]),
    part("box", "glowYellow", [-0.25, 0.08, 0.16], [0.26, 0.025, 0.02]),
    part("box", "glowCyan", [0.25, 0.08, 0.16], [0.26, 0.025, 0.02]),
    ...LAMP_XS.map((x, i) =>
      part("box", LAMP_COLORS[i], [x, 0.2, 0.16], [0.05, 0.05, 0.02]),
    ),
  ];
}

// the sign above the entrance: a glowing box with the letters in front
function sign(): FarmPart[] {
  return [
    part("box", "darkWood", [-0.22, 0.52, 0.0], [0.03, 0.18, 0.03]),
    part("box", "darkWood", [0.22, 0.52, 0.0], [0.03, 0.18, 0.03]),
    part("box", "glow", [0, 0.58, 0.04], [0.5, 0.14, 0.04]),
    ...LETTER_XS.map((x) =>
      part("box", "darkGlass", [x, 0.58, 0.07], [0.06, 0.09, 0.02]),
    ),
  ];
}

// Parts of the club relative to its tile: a dark timber building with a flat
// green roof and solar panels, a glass entrance, colorful light strips along
// the facade and a glowing "CLUB" sign above the entrance. Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getClubLayout(hexSize: number): FarmPart[] {
  return [...shell(), ...roof(), ...lights(), ...sign()].map(scale(hexSize));
}
