import { part, type FarmPart } from "./farms";

// where a visitor waits (tile-relative, hexSize 1; scaled like the parts), in
// front of the entrance, for the visits of the follow-up
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.5, z: 0.4 },
  { x: -0.3, z: 0.4 },
  { x: -0.1, z: 0.4 },
  { x: 0.1, z: 0.4 },
  { x: 0.3, z: 0.4 },
  { x: 0.5, z: 0.4 },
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

function shell(): FarmPart[] {
  return [
    part("box", "plank", [0, 0.01, -0.16], [0.8, 0.02, 0.52]),
    // back, side and front walls
    part("box", "wood", [0, 0.225, -0.42], [0.8, 0.45, 0.04]),
    part("box", "wood", [-0.38, 0.225, -0.16], [0.04, 0.45, 0.52]),
    part("box", "wood", [0.38, 0.225, -0.16], [0.04, 0.45, 0.52]),
    part("box", "wood", [0, 0.225, 0.08], [0.8, 0.45, 0.04]),
  ];
}

// a tall window with a narrowing top, a stepped arch
function archedWindow(
  x: number,
  z: number,
  facing: "front" | "side",
): FarmPart[] {
  const size = (w: number, h: number): [number, number, number] =>
    facing === "front" ? [w, h, 0.02] : [0.02, h, w];
  return [
    part("box", "glass", [x, 0.2, z], size(0.09, 0.22)),
    part("box", "glass", [x, 0.325, z], size(0.06, 0.03)),
    part("box", "glass", [x, 0.36, z], size(0.03, 0.03)),
  ];
}

function windows(): FarmPart[] {
  return [
    ...[-0.27, 0.27].flatMap((x) => archedWindow(x, 0.1, "front")),
    ...[-0.4, 0.4].flatMap((x) =>
      [-0.3, -0.1].flatMap((z) =>
        archedWindow(x + Math.sign(x) * 0.01, z, "side"),
      ),
    ),
  ];
}

function roof(): FarmPart[] {
  const parts = [part("box", "moss", [0, 0.48, -0.16], [0.9, 0.06, 0.64])];
  for (const x of [-0.2, 0.2]) {
    parts.push(
      part("box", "solar", [x, 0.54, -0.2], [0.32, 0.02, 0.34], 0, -0.3),
    );
  }
  return parts;
}

// the entrance in the middle of the front with a small canopy on two posts
function entrance(): FarmPart[] {
  return [
    part("box", "barn", [0, 0.1, 0.105], [0.14, 0.2, 0.02]),
    part("box", "wood", [-0.12, 0.1, 0.24], [0.03, 0.2, 0.03]),
    part("box", "wood", [0.12, 0.1, 0.24], [0.03, 0.2, 0.03]),
    part("box", "moss", [0, 0.22, 0.17], [0.34, 0.03, 0.2]),
  ];
}

// Parts of the concert hall relative to its tile: a timber hall with tall
// arched windows (glass), a green roof with solar panels and an entrance with
// a small canopy; six visitor spots lie in front of it. Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getConcertHallLayout(hexSize: number): FarmPart[] {
  return [...shell(), ...windows(), ...roof(), ...entrance()].map(
    scale(hexSize),
  );
}
