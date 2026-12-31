import { part, type FarmPart } from "./farms";

// The campus stands on seven tiles (center and ring). Distances are in units
// of the hex side length; the tile centers of the ring are at sqrt(3) from the
// center (east, west) and at (+-sqrt(3) / 2, +-1.5) (diagonals).
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: 0, z: 0 },
  { x: Math.sqrt(3), z: 0 },
  { x: -Math.sqrt(3), z: 0 },
  { x: Math.sqrt(3) / 2, z: 1.5 },
  { x: -Math.sqrt(3) / 2, z: 1.5 },
  { x: Math.sqrt(3) / 2, z: -1.5 },
  { x: -Math.sqrt(3) / 2, z: -1.5 },
];

const BUILDING_Z = -0.15; // main building and wings stand in a row, entrance faces +Z
const MAIN = { x: 0, width: 1.3, height: 0.26, depth: 0.5 };
const WING_X = 1.2;
const WING = { width: 1.1, height: 0.22, depth: 0.45 };
const ROOF_HEIGHT = 0.18;
const FIELD = { x: Math.sqrt(3) / 2, z: 1.5 };
const YARD = { x: -Math.sqrt(3) / 2, z: 1.5 };

type Block = { x: number; width: number; height: number; depth: number };

// timber block with a pitched green roof and two solar panels on the +Z slope
function block({ x, width, height, depth }: Block): FarmPart[] {
  const roofDepth = depth + 0.1;
  const slopeAngle = Math.atan2(ROOF_HEIGHT, roofDepth / 2);
  const slopeY = height + ROOF_HEIGHT / 2;
  const slopeZ = BUILDING_Z + roofDepth / 4;
  const parts = [
    part("box", "wood", [x, height / 2, BUILDING_Z], [width, height, depth]),
    part(
      "prism",
      "moss",
      [x, slopeY, BUILDING_Z],
      [width + 0.1, ROOF_HEIGHT, roofDepth],
    ),
  ];
  for (const dx of [-width * 0.22, width * 0.22]) {
    parts.push(
      part(
        "box",
        "solar",
        [
          x + dx,
          slopeY + 0.01 * Math.cos(slopeAngle),
          slopeZ + 0.01 * Math.sin(slopeAngle),
        ],
        [0.3, 0.02, 0.25],
        0,
        slopeAngle,
      ),
    );
  }
  return parts;
}

// windows in a row on the front side of a block, optionally with a door
function front(block: Block, windowX: number[], door: boolean): FarmPart[] {
  const z = BUILDING_Z + block.depth / 2 + 0.005;
  return [
    ...(door
      ? [part("box", "darkWood", [block.x, 0.08, z], [0.16, 0.16, 0.01])]
      : []),
    ...windowX.map((dx) =>
      part("box", "glass", [block.x + dx, 0.13, z], [0.1, 0.09, 0.01]),
    ),
  ];
}

// open bell turret on the ridge of the main building
function bellTurret(mainHeight: number): FarmPart[] {
  const ridge = mainHeight + ROOF_HEIGHT;
  const post = (dx: number, dz: number) =>
    part(
      "box",
      "darkWood",
      [dx, ridge + 0.06, BUILDING_Z + dz],
      [0.015, 0.12, 0.015],
    );
  return [
    post(-0.04, -0.04),
    post(0.04, -0.04),
    post(-0.04, 0.04),
    post(0.04, 0.04),
    part("cone", "moss", [0, ridge + 0.16, BUILDING_Z], [0.14, 0.08, 0.14]),
    part(
      "cylinder",
      "ochre",
      [0, ridge + 0.07, BUILDING_Z],
      [0.05, 0.06, 0.05],
    ),
  ];
}

// the floors above the ground floor: one more row of windows each
function upperFronts(
  block: Block,
  windowX: number[],
  floorCount: number,
): FarmPart[] {
  const z = BUILDING_Z + block.depth / 2 + 0.005;
  const floorHeight = block.height / floorCount;
  return Array.from({ length: floorCount - 1 }, (_, index) =>
    windowX.map((dx) =>
      part(
        "box",
        "glass",
        [block.x + dx, 0.13 + (index + 1) * floorHeight, z],
        [0.1, 0.09, 0.01],
      ),
    ),
  ).flat();
}

function buildings(floorCount: number): FarmPart[] {
  const tall = (b: Block): Block => ({ ...b, height: b.height * floorCount });
  const main = tall({ ...MAIN });
  const mainX = [-0.4, -0.22, 0.22, 0.4];
  const wingX = [-0.3, 0, 0.3];
  const wings: Block[] = [-WING_X, WING_X].map((x) => tall({ x, ...WING }));
  return [
    ...block(main),
    ...front({ ...main, height: MAIN.height }, mainX, true),
    ...upperFronts(main, mainX, floorCount),
    ...bellTurret(main.height),
    ...wings.flatMap((wing) => [
      ...block(wing),
      ...front({ ...wing, height: WING.height }, wingX, false),
      ...upperFronts(wing, wingX, floorCount),
    ]),
  ];
}

// timber scaffolding in front of a stretch of wall: a post at both ends and
// three rails along it
function scaffoldSpan(
  from: number,
  to: number,
  depth: number,
  height: number,
): FarmPart[] {
  const z = BUILDING_Z + depth / 2 + 0.06;
  return [
    ...[from, to].map((x) =>
      part("box", "wood", [x, height / 2, z], [0.03, height, 0.03]),
    ),
    ...[0.3, 0.6, 0.9].map((share) =>
      part(
        "box",
        "plank",
        [(from + to) / 2, height * share, z],
        [to - from, 0.025, 0.03],
      ),
    ),
  ];
}

// in front of the main building (with a gap for the entrance) and the wings
function scaffold(floorCount: number): FarmPart[] {
  const main = MAIN.height * floorCount;
  const wing = WING.height * floorCount;
  return [
    ...scaffoldSpan(-0.62, -0.15, MAIN.depth, main),
    ...scaffoldSpan(0.15, 0.62, MAIN.depth, main),
    ...[-WING_X, WING_X].flatMap((x) =>
      scaffoldSpan(x - 0.5, x + 0.5, WING.depth, wing),
    ),
  ];
}

// gravel path along the front of the buildings
function path(): FarmPart[] {
  return [part("box", "gravel", [0, 0.005, 0.7], [2.6, 0.01, 0.5])];
}

// green field with a white center line and a goal (two posts and a crossbar)
// at each short end
function sportsField(): FarmPart[] {
  const goal = (x: number): FarmPart[] =>
    [-0.15, 0.15]
      .map((dz) =>
        part("box", "white", [x, 0.08, FIELD.z + dz], [0.02, 0.16, 0.02]),
      )
      .concat(part("box", "white", [x, 0.16, FIELD.z], [0.02, 0.02, 0.32]));
  return [
    part("box", "plant", [FIELD.x, 0.01, FIELD.z], [1.1, 0.02, 0.9]),
    part("box", "white", [FIELD.x, 0.022, FIELD.z], [0.03, 0.004, 0.9]),
    ...goal(FIELD.x - 0.52),
    ...goal(FIELD.x + 0.52),
  ];
}

function tree(x: number, z: number): FarmPart[] {
  return [
    part("cylinder", "bark", [x, 0.06, z], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [x, 0.2, z], [0.22, 0.2, 0.22]),
  ];
}

function bench(x: number, z: number): FarmPart[] {
  return [
    part("box", "plank", [x, 0.06, z], [0.2, 0.02, 0.07]),
    part("box", "plank", [x, 0.1, z + 0.035], [0.2, 0.06, 0.015]),
    part("box", "darkWood", [x - 0.08, 0.025, z], [0.02, 0.05, 0.06]),
    part("box", "darkWood", [x + 0.08, 0.025, z], [0.02, 0.05, 0.06]),
  ];
}

// four edge beams around the sand
function sandbox(x: number, z: number): FarmPart[] {
  const size = 0.24;
  const edge = 0.02;
  return [
    part("box", "sawdust", [x, 0.025, z], [size - edge, 0.03, size - edge]),
    ...[-1, 1].flatMap((s) => [
      part(
        "box",
        "wood",
        [x, 0.02, z + (s * (size - edge)) / 2],
        [size, 0.04, edge],
      ),
      part(
        "box",
        "wood",
        [x + (s * (size - edge)) / 2, 0.02, z],
        [edge, 0.04, size - edge * 2],
      ),
    ]),
  ];
}

// gravel yard with trees, benches and a sandbox, plus trees behind the wings
function schoolyard(): FarmPart[] {
  return [
    part("box", "gravel", [YARD.x, 0.005, YARD.z], [1.1, 0.01, 0.9]),
    ...tree(YARD.x - 0.4, YARD.z - 0.25),
    ...tree(YARD.x - 0.4, YARD.z + 0.3),
    ...bench(YARD.x + 0.25, YARD.z - 0.3),
    ...bench(YARD.x + 0.25, YARD.z + 0.35),
    ...sandbox(YARD.x, YARD.z),
    ...tree(-0.87, -1.5),
    ...tree(0.87, -1.5),
    ...tree(0.3, -1.3),
    ...tree(-0.3, -1.3),
  ];
}

// Parts of the large school relative to its center tile: a timber main
// building on the center tile and a wing on each side, all with green roofs
// and solar panels, a sports field with two goals and a schoolyard with trees,
// benches and a sandbox on the ring tiles. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
// `floorCount` is 3 for the extended campus (same outline, three floors under
// the roofs); `withScaffold` puts the scaffolding of the extension in front.
export const FLOORS = 1;
export const EXTENDED_FLOORS = 3;

export function getLargeSchoolLayout(
  hexSize: number,
  floorCount = FLOORS,
  withScaffold = false,
): FarmPart[] {
  const parts: FarmPart[] = [
    ...path(),
    ...buildings(floorCount),
    ...sportsField(),
    ...schoolyard(),
    ...(withScaffold ? scaffold(EXTENDED_FLOORS) : []),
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
