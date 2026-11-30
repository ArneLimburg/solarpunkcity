import { part, type FarmPart } from "./farms";

// where a visitor waits (tile-relative, hexSize 1; scaled like the parts), under
// the canopy, for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  -0.35, -0.21, -0.07, 0.07, 0.21, 0.35,
].map((x) => ({ x, z: 0.3 }));

const FRONT_Z = 0.1; // front wall of the building
const FACADE_Z = FRONT_Z + 0.004;
const CANOPY_Z = 0.28;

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

function building(): FarmPart[] {
  return [
    part("box", "wood", [0, 0.14, -0.15], [0.9, 0.28, 0.5]),
    part("box", "darkWood", [0, 0.29, -0.15], [0.96, 0.02, 0.56]),
    // solar panels on the roof, tilted to the sun
    ...[-0.3, 0, 0.3].map((x) =>
      part("box", "solar", [x, 0.33, -0.2], [0.26, 0.02, 0.3], 0, -0.3),
    ),
  ];
}

// the large "CINEMA" sign above the entrance, on two posts
function sign(): FarmPart[] {
  return [
    part("box", "neon", [0, 0.42, 0.06], [0.7, 0.14, 0.05]),
    part("box", "darkWood", [-0.3, 0.34, 0.06], [0.03, 0.1, 0.03]),
    part("box", "darkWood", [0.3, 0.34, 0.06], [0.03, 0.1, 0.03]),
  ];
}

// the canopy over the entrance with a row of light bulbs at its front edge
function canopy(): FarmPart[] {
  const parts: FarmPart[] = [
    part("box", "darkWood", [0, 0.24, CANOPY_Z], [0.9, 0.02, 0.34]),
  ];
  for (const x of [-0.4, 0.4]) {
    parts.push(part("box", "wood", [x, 0.12, 0.43], [0.03, 0.24, 0.03]));
  }
  for (const x of [-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36]) {
    parts.push(part("box", "bulb", [x, 0.22, 0.46], [0.04, 0.04, 0.04]));
  }
  return parts;
}

// glass doors and film posters on the front wall
function entrance(): FarmPart[] {
  return [
    ...[-0.1, 0.1].map((x) =>
      part("box", "glass", [x, 0.1, FACADE_Z], [0.16, 0.18, 0.01]),
    ),
    part("box", "poppy", [-0.38, 0.14, FACADE_Z], [0.08, 0.16, 0.01]),
    part("box", "lavender", [-0.26, 0.14, FACADE_Z], [0.08, 0.16, 0.01]),
    part("box", "sunflower", [0.26, 0.14, FACADE_Z], [0.08, 0.16, 0.01]),
    part("box", "plant", [0.38, 0.14, FACADE_Z], [0.08, 0.16, 0.01]),
  ];
}

// Parts of the cinema relative to its tile: a flat timber building with solar
// panels on the roof, a large emissive sign, a canopy with a row of emissive
// light bulbs, glass doors and four film posters. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getCinemaLayout(hexSize: number): FarmPart[] {
  return [
    part("box", "gravel", [0, 0.005, 0], [1.3, 0.01, 1.2]),
    ...building(),
    ...sign(),
    ...canopy(),
    ...entrance(),
  ].map(scale(hexSize));
}
