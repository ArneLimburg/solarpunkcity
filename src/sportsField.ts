import { part, type FarmPart } from "./farms";

// The sports field stands on seven tiles (center and ring). Distances are in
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

// where a visitor stands on the pitch (tile-relative, hexSize 1; scaled like
// the parts), for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.4, z: -0.2 },
  { x: -0.4, z: 0.2 },
  { x: -0.15, z: -0.25 },
  { x: -0.15, z: 0.25 },
  { x: 0.15, z: -0.25 },
  { x: 0.15, z: 0.25 },
  { x: 0.4, z: -0.2 },
  { x: 0.4, z: 0.2 },
];

// the pitch on the center tile
export const PITCH = { width: 1.2, depth: 0.9 };

const TRACK_WIDTH = 0.14;
const STAND_X = Math.sqrt(3) / 2; // grandstand on the back right tile
const HUT_X = -Math.sqrt(3) / 2; // changing hut on the back left tile
const HUT = { z: -1.2, width: 0.5, height: 0.18, depth: 0.3 };
const HUT_ROOF_HEIGHT = 0.1;

// the visitor spots of a tile with the given hex size, relative to the tile
export function getVisitorSpots(hexSize: number): VisitorSpot[] {
  return VISITOR_SPOTS.map(({ x, z }) => ({ x: x * hexSize, z: z * hexSize }));
}

// the points a player moves between on the pitch, relative to the center tile
// (scaled like the spots): the spot, a point towards the middle across the
// pitch and one towards the middle along it. Both lie between the spot and the
// middle of the pitch, so inside the center tile; consecutive points differ.
export function getMovementPoints(
  spot: number,
  hexSize: number,
): VisitorSpot[] {
  const { x, z } = VISITOR_SPOTS[spot];
  const towards = (value: number) =>
    value > 0 ? Math.max(0, value - 0.12) : Math.min(0, value + 0.12);
  return [
    { x, z },
    { x: towards(x), z },
    { x: towards(x), z: towards(z) },
  ].map((point) => ({ x: point.x * hexSize, z: point.z * hexSize }));
}

// grass pitch with white lines and a goal (two posts and a crossbar) at each
// short end
function pitch(): FarmPart[] {
  const halfW = PITCH.width / 2;
  const halfD = PITCH.depth / 2;
  const goal = (x: number): FarmPart[] => [
    part("box", "white", [x, 0.07, -0.12], [0.02, 0.14, 0.02]),
    part("box", "white", [x, 0.07, 0.12], [0.02, 0.14, 0.02]),
    part("box", "white", [x, 0.14, 0], [0.02, 0.02, 0.26]),
  ];
  return [
    part("box", "plant", [0, 0.01, 0], [PITCH.width, 0.02, PITCH.depth]),
    part("box", "white", [0, 0.022, 0], [0.02, 0.004, PITCH.depth - 0.04]),
    ...[-1, 1].flatMap((s) => [
      part(
        "box",
        "white",
        [0, 0.022, s * (halfD - 0.02)],
        [PITCH.width - 0.04, 0.004, 0.02],
      ),
      part(
        "box",
        "white",
        [s * (halfW - 0.02), 0.022, 0],
        [0.02, 0.004, PITCH.depth - 0.04],
      ),
      ...goal(s * (halfW - 0.07)),
    ]),
  ];
}

// running track as a rectangular ring around the pitch
function track(): FarmPart[] {
  const halfW = PITCH.width / 2;
  const halfD = PITCH.depth / 2;
  const outerW = PITCH.width + 2 * TRACK_WIDTH;
  return [-1, 1].flatMap((s) => [
    part(
      "box",
      "awning",
      [0, 0.006, s * (halfD + TRACK_WIDTH / 2)],
      [outerW, 0.012, TRACK_WIDTH],
    ),
    part(
      "box",
      "awning",
      [s * (halfW + TRACK_WIDTH / 2), 0.006, 0],
      [TRACK_WIDTH, 0.012, PITCH.depth],
    ),
  ]);
}

// timber grandstand with three rising rows, a green roof and four posts; it
// faces the pitch (+Z)
function grandstand(): FarmPart[] {
  const rows = [0, 1, 2].map((i) =>
    part(
      "box",
      "wood",
      [STAND_X, (0.06 * (i + 1)) / 2, -1 - 0.1 * i],
      [1, 0.06 * (i + 1), 0.1],
    ),
  );
  const posts = [-0.45, 0.45].flatMap((dx) =>
    [-0.95, -1.25].map((z) =>
      part("box", "darkWood", [STAND_X + dx, 0.14, z], [0.02, 0.28, 0.02]),
    ),
  );
  return [
    ...rows,
    ...posts,
    part("prism", "moss", [STAND_X, 0.33, -1.1], [1.1, 0.1, 0.4]),
  ];
}

// changing hut with a roof, a door, a window and two solar panels on the
// +Z slope
function hut(): FarmPart[] {
  const roofDepth = HUT.depth + 0.1;
  const slopeAngle = Math.atan2(HUT_ROOF_HEIGHT, roofDepth / 2);
  const slopeY = HUT.height + HUT_ROOF_HEIGHT / 2;
  const slopeZ = HUT.z + roofDepth / 4;
  const front = HUT.z + HUT.depth / 2 + 0.005;
  const panels = [-0.12, 0.12].map((dx) =>
    part(
      "box",
      "solar",
      [
        HUT_X + dx,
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
      [HUT_X, HUT.height / 2, HUT.z],
      [HUT.width, HUT.height, HUT.depth],
    ),
    part(
      "prism",
      "roof",
      [HUT_X, slopeY, HUT.z],
      [HUT.width + 0.1, HUT_ROOF_HEIGHT, roofDepth],
    ),
    part("box", "darkWood", [HUT_X - 0.12, 0.07, front], [0.1, 0.14, 0.01]),
    part("box", "glass", [HUT_X + 0.1, 0.1, front], [0.1, 0.08, 0.01]),
    ...panels,
  ];
}

function tree(x: number, z: number): FarmPart[] {
  return [
    part("cylinder", "bark", [x, 0.06, z], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [x, 0.2, z], [0.22, 0.2, 0.22]),
  ];
}

// trees along the edge, on the side tiles and in front of the pitch
function trees(): FarmPart[] {
  return [
    [-1.5, -0.3],
    [-1.5, 0.3],
    [1.5, -0.3],
    [1.5, 0.3],
    [-1.3, 1.3],
    [-0.5, 1.3],
    [0.5, 1.3],
    [1.3, 1.3],
  ].flatMap(([x, z]) => tree(x, z));
}

// Parts of the sports field relative to its center tile: a grass pitch with
// white lines and two goals on the center tile, a running track around it, a
// timber grandstand with a green roof and a changing hut with solar panels on
// the back tiles and trees along the edge. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getSportsFieldLayout(hexSize: number): FarmPart[] {
  const parts: FarmPart[] = [
    ...pitch(),
    ...track(),
    ...grandstand(),
    ...hut(),
    ...trees(),
  ];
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
