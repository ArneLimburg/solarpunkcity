import { part, type FarmPart } from "./farms";
import { getHydroPowerPlantRotation } from "./hydroPowerPlant";

// Half the length of the deck: from bank to bank, inside the inradius (0.87)
// of the hex whichever way the bridge is turned
export const DECK_HALF_LENGTH = 0.72;
// top of the deck at the center, the height the settlers walk at (their
// route height is 0.02 above the tile top)
export const DECK_TOP = 0.02;
// the deck is slightly arched: its ends lie this much lower than the center
const ARCH = 0.04;
const DECK_THICKNESS = 0.04;
const DECK_WIDTH = 0.32;
const SEGMENTS = 6;
const RAIL_Z = 0.15;
const RAIL_HEIGHT = 0.14;
const QUARTER_TURN = Math.PI / 2;

// top of the deck at x (the arch is a parabola)
function deckTop(x: number): number {
  return DECK_TOP - ARCH * (x / DECK_HALF_LENGTH) ** 2;
}

// positive tilt lowers the +x end of a part turned onto the X axis
function deckTilt(x: number): number {
  return Math.atan((2 * ARCH * x) / DECK_HALF_LENGTH ** 2);
}

// the planks: short tilted boxes that follow the arch from bank to bank
function deck(): FarmPart[] {
  const length = (2 * DECK_HALF_LENGTH) / SEGMENTS;
  return Array.from({ length: SEGMENTS }, (_, i) => {
    const x = -DECK_HALF_LENGTH + length * (i + 0.5);
    return part(
      "box",
      "plank",
      [x, deckTop(x) - DECK_THICKNESS / 2, 0],
      [DECK_WIDTH, DECK_THICKNESS, length + 0.02],
      QUARTER_TURN,
      deckTilt(x),
    );
  });
}

// a handrail and posts on both sides of the deck
function railings(): FarmPart[] {
  const length = (2 * DECK_HALF_LENGTH) / SEGMENTS;
  return [-RAIL_Z, RAIL_Z].flatMap((z) => [
    ...Array.from({ length: SEGMENTS }, (_, i) => {
      const x = -DECK_HALF_LENGTH + length * (i + 0.5);
      return part(
        "box",
        "wood",
        [x, deckTop(x) + RAIL_HEIGHT - 0.01, z],
        [0.03, 0.03, length + 0.02],
        QUARTER_TURN,
        deckTilt(x),
      );
    }),
    ...Array.from({ length: SEGMENTS + 1 }, (_, i) => {
      const x = -DECK_HALF_LENGTH + length * i;
      return part(
        "box",
        "darkWood",
        [x, deckTop(x) + RAIL_HEIGHT / 2, z],
        [0.04, RAIL_HEIGHT, 0.04],
      );
    }),
  ]);
}

// stone abutments on both banks that carry the ends of the deck
function abutments(): FarmPart[] {
  return [-1, 1].map((side) =>
    part(
      "box",
      "stone",
      [side * (DECK_HALF_LENGTH + 0.02), -0.03, 0],
      [0.4, 0.12, 0.16],
      QUARTER_TURN,
    ),
  );
}

// Rotation around Y that turns the bridge to the river on the given tile: the
// deck lies across the flow, perpendicular to the line between the upstream
// and the downstream neighbor (0 for tiles off the course)
export const getBridgeRotation = getHydroPowerPlantRotation;

// Parts of the bridge relative to its tile, for a river flowing along +Z and
// a deck along X: a slightly arched timber deck from bank to bank, railings
// on both sides and stone abutments. Pure and deterministic. hexSize is the
// side length of a hex; the parts are designed for 1.
export function getBridgeLayout(hexSize: number): FarmPart[] {
  return [...deck(), ...railings(), ...abutments()].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
