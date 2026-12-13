import { part, type FarmPart } from "./farms";

const HALL_HEIGHT = 0.26;

// a timber hall with a green roof and two solar panels on the left
function hall(): FarmPart[] {
  return [
    part("box", "wood", [-0.3, HALL_HEIGHT / 2, 0], [0.36, HALL_HEIGHT, 0.8]),
    part("prism", "moss", [-0.3, HALL_HEIGHT + 0.05, 0], [0.4, 0.1, 0.84]),
    part("box", "solar", [-0.3, HALL_HEIGHT + 0.12, -0.2], [0.2, 0.02, 0.28]),
    part("box", "solar", [-0.3, HALL_HEIGHT + 0.12, 0.2], [0.2, 0.02, 0.28]),
    part("box", "darkGlass", [-0.11, 0.1, 0], [0.02, 0.12, 0.3]),
  ];
}

// the long electric rotary kiln, lying slightly slanted on two stone
// supports, with a grey end hood
function kiln(): FarmPart[] {
  return [
    part("box", "stone", [0.05, 0.06, -0.22], [0.14, 0.12, 0.06]),
    part("box", "stone", [0.05, 0.06, 0.22], [0.14, 0.12, 0.06]),
    part("cylinder", "ochre", [0.05, 0.2, 0], [0.14, 0.9, 0.14], 0, 1.4),
    part("box", "darkWood", [0.05, 0.2, -0.42], [0.2, 0.2, 0.08]),
  ];
}

// two cement silos with conical caps
function silos(): FarmPart[] {
  return [-0.3, 0].flatMap((z) => [
    part("cylinder", "concrete", [0.38, 0.25, z], [0.2, 0.5, 0.2]),
    part("cone", "stone", [0.38, 0.55, z], [0.22, 0.12, 0.22]),
  ]);
}

// the mixing tower with a green roof and a timber loading stage
function mixingTower(): FarmPart[] {
  return [
    part("box", "concrete", [0.35, 0.22, 0.33], [0.2, 0.44, 0.2]),
    part("prism", "moss", [0.35, 0.49, 0.33], [0.24, 0.1, 0.24]),
    part("box", "wood", [0.35, 0.05, 0.12], [0.2, 0.1, 0.16]),
  ];
}

// Parts of the concrete plant relative to its tile: a timber hall with a green
// roof and solar panels, a long electric rotary kiln, two silos and a mixing
// tower on a concrete apron. Pure and deterministic. hexSize is the side
// length of a hex; the parts are designed for 1.
export function getConcretePlantLayout(hexSize: number): FarmPart[] {
  return [
    part("box", "gravel", [0, 0.015, 0], [0.95, 0.03, 0.9]),
    ...hall(),
    ...kiln(),
    ...silos(),
    ...mixingTower(),
  ].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
