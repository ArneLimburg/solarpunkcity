import { part, type FarmPart } from "./farms";

// The open-air stage stands on seven tiles (center and ring). Distances are in
// units of the hex side length; the tile centers of the ring are at sqrt(3)
// from the center (east, west) and at (+-sqrt(3) / 2, +-1.5) (diagonals).
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: 0, z: 0 },
  { x: Math.sqrt(3), z: 0 },
  { x: -Math.sqrt(3), z: 0 },
  { x: Math.sqrt(3) / 2, z: 1.5 },
  { x: -Math.sqrt(3) / 2, z: 1.5 },
  { x: Math.sqrt(3) / 2, z: -1.5 },
  { x: -Math.sqrt(3) / 2, z: -1.5 },
];

// where a visitor stands on the meadow (tile-relative, hexSize 1; scaled like
// the parts), for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.3, z: 0.3 },
  { x: 0, z: 0.3 },
  { x: 0.3, z: 0.3 },
  { x: -0.15, z: 0.55 },
  { x: 0.15, z: 0.55 },
  { x: -1, z: 1.4 },
  { x: 1, z: 1.4 },
  { x: -1.6, z: 0.2 },
  { x: 1.6, z: 0.2 },
  { x: 0.7, z: 1.4 },
];

const STAGE_Z = -0.3; // the stage stands at the back of the center tile
const KIOSK_X = Math.sqrt(3) / 2; // kiosk on the back right tile
const KIOSK = { z: -1.3, width: 0.5, height: 0.18, depth: 0.3 };
const KIOSK_ROOF_HEIGHT = 0.1;

// the visitor spots of a tile with the given hex size, relative to the tile
export function getVisitorSpots(hexSize: number): VisitorSpot[] {
  return VISITOR_SPOTS.map(({ x, z }) => ({ x: x * hexSize, z: z * hexSize }));
}

// grass for the audience in front of the stage and on the ring tiles
function meadow(): FarmPart[] {
  const s = Math.sqrt(3);
  return [
    part("box", "plant", [0, 0.01, 0.4], [0.8, 0.02, 0.6]),
    ...[
      [s, 0],
      [-s, 0],
      [s / 2, 1.5],
      [-s / 2, 1.5],
      [s / 2, -1.5],
      [-s / 2, -1.5],
    ].map(([x, z]) => part("box", "plant", [x, 0.01, z], [1.2, 0.02, 1])),
  ];
}

// timber stage with a roof on four posts, two speaker towers and two light
// masts with lamps
function stage(): FarmPart[] {
  const posts = [-0.5, 0.5].flatMap((x) =>
    [STAGE_Z - 0.2, STAGE_Z + 0.2].map((z) =>
      part("box", "darkWood", [x, 0.2, z], [0.03, 0.32, 0.03]),
    ),
  );
  const speakers = [-0.62, 0.62].flatMap((x) => [
    part("box", "darkGlass", [x, 0.15, STAGE_Z], [0.1, 0.3, 0.1]),
    part(
      "cylinder",
      "stone",
      [x, 0.2, STAGE_Z + 0.055],
      [0.05, 0.01, 0.05],
      0,
      0,
    ),
  ]);
  const masts = [-0.78, 0.78].flatMap((x) => [
    part("cylinder", "darkWood", [x, 0.25, STAGE_Z], [0.03, 0.5, 0.03]),
    part("box", "sunflower", [x, 0.52, STAGE_Z], [0.1, 0.05, 0.06]),
  ]);
  return [
    part("box", "wood", [0, 0.04, STAGE_Z], [1, 0.08, 0.4]),
    ...posts,
    part("prism", "roof", [0, 0.42, STAGE_Z], [1.1, 0.12, 0.5]),
    ...speakers,
    ...masts,
  ];
}

// small timber kiosk with a door, a window and two solar panels on the +Z
// slope
function kiosk(): FarmPart[] {
  const roofDepth = KIOSK.depth + 0.1;
  const slopeAngle = Math.atan2(KIOSK_ROOF_HEIGHT, roofDepth / 2);
  const slopeY = KIOSK.height + KIOSK_ROOF_HEIGHT / 2;
  const slopeZ = KIOSK.z + roofDepth / 4;
  const front = KIOSK.z + KIOSK.depth / 2 + 0.005;
  const panels = [-0.12, 0.12].map((dx) =>
    part(
      "box",
      "solar",
      [
        KIOSK_X + dx,
        slopeY + 0.01 * Math.cos(slopeAngle),
        slopeZ + 0.01 * Math.sin(slopeAngle),
      ],
      [0.15, 0.02, 0.12],
      0,
      slopeAngle,
    ),
  );
  return [
    part(
      "box",
      "wood",
      [KIOSK_X, KIOSK.height / 2, KIOSK.z],
      [KIOSK.width, KIOSK.height, KIOSK.depth],
    ),
    part(
      "prism",
      "roof",
      [KIOSK_X, slopeY, KIOSK.z],
      [KIOSK.width + 0.1, KIOSK_ROOF_HEIGHT, roofDepth],
    ),
    part("box", "darkWood", [KIOSK_X - 0.12, 0.07, front], [0.1, 0.14, 0.01]),
    part("box", "glass", [KIOSK_X + 0.1, 0.1, front], [0.1, 0.08, 0.01]),
    ...panels,
  ];
}

function tree(x: number, z: number): FarmPart[] {
  return [
    part("cylinder", "bark", [x, 0.06, z], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [x, 0.2, z], [0.22, 0.2, 0.22]),
  ];
}

// a few trees at the edge of the meadow
function trees(): FarmPart[] {
  return [
    [-1.9, -0.2],
    [1.9, -0.2],
    [-1.3, 1.3],
    [1.3, 1.3],
  ].flatMap(([x, z]) => tree(x, z));
}

// Parts of the open-air stage relative to its center tile: a timber stage with
// a roof, two speaker towers and two light masts on the center tile, a meadow
// for the audience with trees on the ring and a timber kiosk with solar
// panels. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getOpenAirStageLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [...meadow(), ...stage(), ...kiosk(), ...trees()];
  return parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
