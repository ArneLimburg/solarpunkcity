import { part, type FarmPart } from "./farms";

// The large wind turbine (about 1 MW): a slim white tower, a round concrete
// foundation, a nacelle and three long blades. It faces the same wind as the
// small turbine (WIND_DIRECTION in windTurbine.ts) and its rotor is turned by
// the same renderer, only slower. Designed for a hex size of 1.

// 18 rotations per minute, in real time
export const LARGE_ROTOR_RPM = 18;

export const LARGE_HUB_HEIGHT = 3.9; // about 70 m
export const LARGE_ROTOR_RADIUS = 1.65; // about 30 m, reaches over the neighbors
// the lowest blade tip stays at least this high above the ground
export const MIN_BLADE_CLEARANCE = 2.2;

const HUB_X = 0.4; // the hub sits in front of the nacelle, facing the wind
const HUB_RADIUS = 0.13;
const BLADE_START = 0.1;
const BLADE_LENGTH = 1.5;
const BLADE_WIDTH = 0.12;
const BLADE_THICKNESS = 0.03;
const FOUNDATION_HEIGHT = 0.1;
const FOUNDATION_DIAMETER = 0.7; // inside the hex (inner radius 0.866)
const NACELLE = { width: 0.75, height: 0.3, depth: 0.28 };
// the tapering tower: diameters of the stacked segments, from bottom to top
const TOWER_DIAMETERS = [0.24, 0.21, 0.18, 0.15, 0.12, 0.1];

const scale = (parts: FarmPart[], hexSize: number): FarmPart[] =>
  parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));

// The hub of the rotor relative to the tile top.
export function getLargeHubPosition(hexSize: number) {
  return { x: HUB_X * hexSize, y: LARGE_HUB_HEIGHT * hexSize, z: 0 };
}

// Static parts relative to the tile: foundation, tower and nacelle. Pure and
// deterministic.
export function getLargeWindTurbineLayout(hexSize: number): FarmPart[] {
  const towerBottom = FOUNDATION_HEIGHT;
  const towerTop = LARGE_HUB_HEIGHT - NACELLE.height / 2;
  const segment = (towerTop - towerBottom) / TOWER_DIAMETERS.length;
  return scale(
    [
      part(
        "cylinder",
        "concrete",
        [0, FOUNDATION_HEIGHT / 2, 0],
        [FOUNDATION_DIAMETER, FOUNDATION_HEIGHT, FOUNDATION_DIAMETER],
      ),
      ...TOWER_DIAMETERS.map((diameter, i) =>
        part(
          "cylinder",
          "white",
          [0, towerBottom + segment * (i + 0.5), 0],
          [diameter, segment, diameter],
        ),
      ),
      part(
        "box",
        "white",
        [HUB_X - NACELLE.width / 2 + 0.1, LARGE_HUB_HEIGHT, 0],
        [NACELLE.width, NACELLE.height, NACELLE.depth],
      ),
    ],
    hexSize,
  );
}

// The rotor at the hub: a hub and three blades in the plane across the wind
// (Y and Z), at angle 0. Pure and deterministic.
export function getLargeWindTurbineRotorLayout(hexSize: number): FarmPart[] {
  const blades = [0, 1, 2].map((i) => {
    const angle = (i * 2 * Math.PI) / 3;
    const middle = BLADE_START + BLADE_LENGTH / 2;
    return part(
      "box",
      "white",
      [
        HUB_X,
        LARGE_HUB_HEIGHT + Math.cos(angle) * middle,
        Math.sin(angle) * middle,
      ],
      [BLADE_THICKNESS, BLADE_LENGTH, BLADE_WIDTH],
      0,
      angle,
    );
  });
  return scale(
    [
      part(
        "sphere",
        "white",
        [HUB_X, LARGE_HUB_HEIGHT, 0],
        [HUB_RADIUS * 2, HUB_RADIUS * 2, HUB_RADIUS * 2],
      ),
      ...blades,
    ],
    hexSize,
  );
}
