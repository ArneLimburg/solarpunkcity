import { part, type FarmPart } from "./farms";

// The vertical farm stands on seven tiles (center and ring). Distances are in
// units of the hex side length; the tile centers of the ring are at sqrt(3)
// from the center (east, west) and at (+-sqrt(3) / 2, +-1.5) (diagonals).
const SQRT3 = Math.sqrt(3);
export const TILE_CENTERS: readonly { x: number; z: number }[] = [
  { x: 0, z: 0 },
  { x: SQRT3, z: 0 },
  { x: -SQRT3, z: 0 },
  { x: SQRT3 / 2, z: 1.5 },
  { x: -SQRT3 / 2, z: 1.5 },
  { x: SQRT3 / 2, z: -1.5 },
  { x: -SQRT3 / 2, z: -1.5 },
];

export const FLOORS = 10;
// the floors after the extension ExtraFloors
export const EXTENDED_FLOORS = 20;
// same floor height as the high-rise
export const FLOOR_HEIGHT = 0.3;
export const BLOCK_HEIGHT = FLOORS * FLOOR_HEIGHT;
// circumradius of the glass prism on a tile, of the timber frame around it and
// of the green strip on the ground (the strip stays inside the tile)
const GLASS_RADIUS = 0.86;
const FRAME_RADIUS = 0.88;
const STRIP_RADIUS = 0.99;
const SLAB = 0.03;
// distance of a tile edge from the tile center, per circumradius
const APOTHEM = SQRT3 / 2;
// pointy-top hexagons: corners at 30 degrees + k * 60 degrees
const HEX_TURN = Math.PI / 6;

type Point = { x: number; z: number };

const isTile = (p: Point) =>
  TILE_CENTERS.some(
    (c) => Math.abs(c.x - p.x) < 1e-6 && Math.abs(c.z - p.z) < 1e-6,
  );

// an edge of a tile: its midpoint direction, the neighbor behind it and the
// direction along it
type Edge = {
  tile: Point;
  // unit vector from the tile center through the middle of the edge
  normal: Point;
  // angle of the edge direction; a box turned by its negative lies along it
  along: number;
  // the edge corner on the counterclockwise side
  corner: number;
  outer: boolean;
};

function edges(): Edge[] {
  return TILE_CENTERS.flatMap((tile) =>
    [0, 1, 2, 3, 4, 5].map((k): Edge => {
      const angle = ((k + 1) * Math.PI) / 3;
      const normal = { x: Math.cos(angle), z: Math.sin(angle) };
      const neighbor = {
        x: tile.x + SQRT3 * normal.x,
        z: tile.z + SQRT3 * normal.z,
      };
      return {
        tile,
        normal,
        along: angle + Math.PI / 2,
        corner: HEX_TURN + (k * Math.PI) / 3,
        outer: !isTile(neighbor),
      };
    }),
  );
}

// a flat hexagonal slab or prism on a tile, corners on the tile corners
const hexagon = (
  color: Parameters<typeof part>[1],
  tile: Point,
  radius: number,
  y: number,
  height: number,
) =>
  part(
    "log",
    color,
    [tile.x, y, tile.z],
    [2 * radius, height, 2 * radius],
    HEX_TURN,
  );

// a part standing on an edge of a tile, `offset` from the tile center along
// the normal of the edge and `shift` along the edge
function onEdge(
  edge: Edge,
  shape: Parameters<typeof part>[0],
  color: Parameters<typeof part>[1],
  [offset, y, shift]: [number, number, number],
  [length, height, thickness]: [number, number, number],
) {
  const tangent = { x: -edge.normal.z, z: edge.normal.x };
  return part(
    shape,
    color,
    [
      edge.tile.x + edge.normal.x * offset + tangent.x * shift,
      y,
      edge.tile.z + edge.normal.z * offset + tangent.z * shift,
    ],
    [length, height, thickness],
    -edge.along,
  );
}

// glass prisms on the seven tiles with timber partitions in the gaps between
// them and a timber post at the start corner of every outer edge
function walls(all: Edge[], height: number): FarmPart[] {
  const apothem = GLASS_RADIUS * APOTHEM;
  const parts = TILE_CENTERS.map((tile) =>
    hexagon("glass", tile, GLASS_RADIUS, height / 2, height),
  );
  for (const edge of all) {
    if (edge.outer) {
      const radius = FRAME_RADIUS;
      parts.push(
        part(
          "box",
          "darkWood",
          [
            edge.tile.x + Math.cos(edge.corner) * radius,
            height / 2,
            edge.tile.z + Math.sin(edge.corner) * radius,
          ],
          [0.05, height, 0.05],
        ),
      );
    } else if (
      edge.normal.z > 1e-9 ||
      (Math.abs(edge.normal.z) < 1e-9 && edge.normal.x > 0)
    ) {
      // one partition per pair of neighbors: the edge seen from the first,
      // on the border of the two tiles, reaching 0.03 into both prisms
      parts.push(
        onEdge(
          edge,
          "box",
          "wood",
          [SQRT3 / 2, height / 2, 0],
          [GLASS_RADIUS, height, SQRT3 - 2 * apothem + 0.06],
        ),
      );
    }
  }
  return parts;
}

// the timber floors: one slab per floor and tile (every second floor in the
// extended model, which has to stay below the triangle budget)
function floors(count: number): FarmPart[] {
  const step = count > FLOORS ? 2 : 1;
  return TILE_CENTERS.flatMap((tile) =>
    Array.from({ length: Math.ceil(count / step) }, (_, index) =>
      hexagon(
        "wood",
        tile,
        FRAME_RADIUS,
        index * step * FLOOR_HEIGHT + SLAB / 2,
        SLAB,
      ),
    ),
  );
}

// racks just behind the glass of every outer edge on every floor: a row of
// green plants under a pink-white LED strip (slim tetrahedra in the extended
// model, which has to stay below the triangle budget)
function racks(all: Edge[], count: number): FarmPart[] {
  const apothem = GLASS_RADIUS * APOTHEM;
  const lean = count > FLOORS;
  return all
    .filter((edge) => edge.outer)
    .flatMap((edge) =>
      Array.from({ length: count }, (_, floor) => {
        const base = floor * FLOOR_HEIGHT + SLAB;
        return [
          onEdge(
            edge,
            lean ? "tetra" : "prism",
            "plant",
            [apothem - 0.08, base + 0.06, 0],
            [GLASS_RADIUS * 0.8, 0.12, 0.1],
          ),
          onEdge(
            edge,
            lean ? "tetra" : "box",
            "glowPink",
            [apothem - 0.08, base + FLOOR_HEIGHT - SLAB - 0.04, 0],
            [GLASS_RADIUS * 0.8, 0.02, 0.1],
          ),
        ];
      }).flat(),
    );
}

// green roof with two rows of solar panels per tile and some planting
function roof(height: number): FarmPart[] {
  return TILE_CENTERS.flatMap((tile, index) => {
    const deck = height + SLAB;
    const at = (x: number, y: number, z: number): [number, number, number] => [
      tile.x + x,
      y,
      tile.z + z,
    ];
    return [
      hexagon("moss", tile, FRAME_RADIUS, deck + 0.02, 0.04),
      part("box", "solar", at(0, deck + 0.1, -0.3), [0.8, 0.02, 0.28], 0, -0.3),
      part("box", "solar", at(0, deck + 0.1, 0.05), [0.8, 0.02, 0.28], 0, -0.3),
      part("box", "plant", at(0, deck + 0.07, 0.4), [0.5, 0.06, 0.1]),
      ...(index === 0
        ? [part("sphere", "plant", at(0.3, deck + 0.14, 0.45), [0.2, 0.2, 0.2])]
        : []),
    ];
  });
}

// the green strip on the ground around the block
function strip(): FarmPart[] {
  return TILE_CENTERS.map((tile) =>
    hexagon("moss", tile, STRIP_RADIUS, 0.01, 0.02),
  );
}

// entrance, loading gate with crates and a small round water tank, small
// parts on the outer edges of the ground floor inside the green strip
function groundLevel(all: Edge[]): FarmPart[] {
  const outer = all.filter((edge) => edge.outer);
  const entrance = outer[0];
  const gate = outer[1];
  const tank = outer[2];
  const outside = GLASS_RADIUS * APOTHEM + 0.05;
  return [
    onEdge(entrance, "box", "darkWood", [outside, 0.11, 0], [0.3, 0.22, 0.1]),
    onEdge(
      entrance,
      "box",
      "darkGlass",
      [outside + 0.03, 0.1, 0],
      [0.2, 0.18, 0.05],
    ),
    onEdge(gate, "box", "stone", [outside, 0.1, 0], [0.4, 0.2, 0.1]),
    onEdge(
      gate,
      "box",
      "plank",
      [outside + 0.02, 0.04, -0.28],
      [0.08, 0.08, 0.08],
    ),
    onEdge(
      gate,
      "box",
      "plank",
      [outside + 0.02, 0.04, -0.18],
      [0.08, 0.08, 0.08],
    ),
    onEdge(
      gate,
      "box",
      "plank",
      [outside + 0.02, 0.12, -0.23],
      [0.08, 0.08, 0.08],
    ),
    onEdge(tank, "cylinder", "white", [outside, 0.07, 0.2], [0.1, 0.14, 0.1]),
  ];
}

// the scaffold of the extension on the roof: a timber post at the start corner
// of every outer edge with two rails along the edge and a plank deck on top
function scaffold(all: Edge[], height: number): FarmPart[] {
  const deck = height + SLAB;
  const top = 0.5;
  return all
    .filter((edge) => edge.outer)
    .flatMap((edge) => [
      part(
        "box",
        "wood",
        [
          edge.tile.x + Math.cos(edge.corner) * FRAME_RADIUS * 0.95,
          deck + top / 2,
          edge.tile.z + Math.sin(edge.corner) * FRAME_RADIUS * 0.95,
        ],
        [0.04, top, 0.04],
      ),
      ...[0.2, 0.45].map((rail) =>
        onEdge(
          edge,
          "box",
          "plank",
          [GLASS_RADIUS * APOTHEM, deck + rail, 0],
          [GLASS_RADIUS * 0.8, 0.03, 0.03],
        ),
      ),
    ]);
}

// Parts of the vertical farm relative to its center tile: ten floors of glass
// walls in a timber frame over the seven tiles, plant racks under pink-white
// LED strips behind the glass, a flat roof with solar panels and planting, a
// green strip, an entrance, a loading gate with crates and a water tank.
// `floorCount` is 20 for the extended farm (same outline, twice as high, the
// roof on top); `withScaffold` puts the scaffold of the extension on the roof.
// Static, the light is always on, pure and deterministic. hexSize is the side
// length of a hex; the parts are designed for 1.
export function getVerticalFarmLayout(
  hexSize: number,
  floorCount = FLOORS,
  withScaffold = false,
): FarmPart[] {
  const all = edges();
  const height = floorCount * FLOOR_HEIGHT;
  const parts: FarmPart[] = [
    ...strip(),
    ...walls(all, height),
    ...floors(floorCount),
    ...racks(all, floorCount),
    ...roof(height),
    ...(withScaffold ? scaffold(all, height) : []),
    ...groundLevel(all),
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
