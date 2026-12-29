import { part, type FarmPart } from "./farms";

// The offshore wind turbine (about 8 MW): a yellow foundation standing in the
// water, a slim white tower, a nacelle and three very long blades. It faces the
// same wind as the other turbines (WIND_DIRECTION in windTurbine.ts) and its
// rotor is turned by the same renderer, only slower. Designed for a hex size
// of 1.

// 8 rotations per minute, in real time
export const OFFSHORE_ROTOR_RPM = 8;

export const OFFSHORE_HUB_HEIGHT = 5;
export const OFFSHORE_ROTOR_RADIUS = 2.8;

const HUB_X = 0.5; // the hub sits in front of the nacelle, facing the wind
const HUB_RADIUS = 0.16;
const BLADE_START = 0.12;
const BLADE_LENGTH = 2.6;
const BLADE_WIDTH = 0.16;
const BLADE_THICKNESS = 0.04;
// the yellow foundation reaches from below the water surface up over the waves
const FOUNDATION_BOTTOM = -0.05;
const FOUNDATION_TOP = 0.4;
const FOUNDATION_DIAMETER = 0.4; // inside the hex (inner radius 0.866)
const NACELLE = { width: 0.9, height: 0.36, depth: 0.32 };
// the tapering tower: diameters of the stacked segments, from bottom to top
const TOWER_DIAMETERS = [0.26, 0.23, 0.2, 0.17, 0.14, 0.12];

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
export function getOffshoreHubPosition(hexSize: number) {
  return { x: HUB_X * hexSize, y: OFFSHORE_HUB_HEIGHT * hexSize, z: 0 };
}

// Static parts relative to the tile: foundation, tower and nacelle. Pure and
// deterministic.
export function getOffshoreWindTurbineLayout(hexSize: number): FarmPart[] {
  const towerTop = OFFSHORE_HUB_HEIGHT - NACELLE.height / 2;
  const segment = (towerTop - FOUNDATION_TOP) / TOWER_DIAMETERS.length;
  return scale(
    [
      part(
        "cylinder",
        "sunflower",
        [0, (FOUNDATION_BOTTOM + FOUNDATION_TOP) / 2, 0],
        [
          FOUNDATION_DIAMETER,
          FOUNDATION_TOP - FOUNDATION_BOTTOM,
          FOUNDATION_DIAMETER,
        ],
      ),
      ...TOWER_DIAMETERS.map((diameter, i) =>
        part(
          "cylinder",
          "white",
          [0, FOUNDATION_TOP + segment * (i + 0.5), 0],
          [diameter, segment, diameter],
        ),
      ),
      part(
        "box",
        "white",
        [HUB_X - NACELLE.width / 2 + 0.15, OFFSHORE_HUB_HEIGHT, 0],
        [NACELLE.width, NACELLE.height, NACELLE.depth],
      ),
    ],
    hexSize,
  );
}

// The rotor at the hub: a hub and three blades in the plane across the wind
// (Y and Z), at angle 0. Pure and deterministic.
export function getOffshoreWindTurbineRotorLayout(hexSize: number): FarmPart[] {
  const blades = [0, 1, 2].map((i) => {
    const angle = (i * 2 * Math.PI) / 3;
    const middle = BLADE_START + BLADE_LENGTH / 2;
    return part(
      "box",
      "white",
      [
        HUB_X,
        OFFSHORE_HUB_HEIGHT + Math.cos(angle) * middle,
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
        [HUB_X, OFFSHORE_HUB_HEIGHT, 0],
        [HUB_RADIUS * 2, HUB_RADIUS * 2, HUB_RADIUS * 2],
      ),
      ...blades,
    ],
    hexSize,
  );
}
