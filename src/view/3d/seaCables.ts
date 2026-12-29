import {
  PYLON_REACH,
  SEA_CABLE_LAND_REACH,
  SEA_CABLE_REACH,
} from "../../engine/powerNetwork";
import {
  WATER_DEPTH,
  hexDistance,
  hexToPixel,
  pixelToHex,
} from "../../engine/hexGeometry";
import { CABLE_RADIUS, type Cable, type Point } from "./cables";

type Tile = { q: number; r: number };

// the pieces of a sea cable; the beach has to be resolved
export const SEA_CABLE_SEGMENTS = 24;
// a sea cable lies this deep below the water surface (y from the top of the tiles)
const SEA_CABLE_Y = -WATER_DEPTH - 2 * CABLE_RADIUS;

type Kind = "turbine" | "pylon";
type Node = { tile: Tile; kind: Kind };

// how far two nodes are connected by the rules (see powerNetwork.ts)
const getReach = (a: Kind, b: Kind) =>
  a === "turbine" && b === "turbine"
    ? SEA_CABLE_REACH
    : a === "pylon" && b === "pylon"
      ? PYLON_REACH
      : SEA_CABLE_LAND_REACH;

// The sea cables to draw: every pair of finished turbines and every pair of a
// turbine and a pylon within reach, except a pair with a third node that is
// connected to both and closer to both (the rules connect them anyway, through
// that node). Each pair is drawn once; pylons among each other have their own
// cables (getCables).
export function getSeaCables(turbines: Tile[], pylons: Tile[]): Cable[] {
  const nodes: Node[] = [
    ...turbines.map((tile) => ({ tile, kind: "turbine" as const })),
    ...pylons.map((tile) => ({ tile, kind: "pylon" as const })),
  ];
  const cables: Cable[] = [];
  for (const [i, from] of nodes.entries()) {
    for (const to of nodes.slice(i + 1)) {
      const distance = hexDistance(from.tile, to.tile);
      if (
        (from.kind === "pylon" && to.kind === "pylon") ||
        distance > getReach(from.kind, to.kind)
      ) {
        continue;
      }
      const shortcut = nodes.some((other) => {
        const toFrom = hexDistance(from.tile, other.tile);
        const toTo = hexDistance(to.tile, other.tile);
        return (
          toFrom < distance &&
          toTo < distance &&
          toFrom <= getReach(from.kind, other.kind) &&
          toTo <= getReach(to.kind, other.kind)
        );
      });
      if (!shortcut) {
        cables.push({ from: from.tile, to: to.tile });
      }
    }
  }
  return cables;
}

// The sea cables that a new turbine or pylon on the tile would create: the
// cables with the new one that end at it (a building already on the tile adds
// none).
export function getPreviewSeaCables(
  turbines: Tile[],
  pylons: Tile[],
  tile: Tile,
  kind: Kind,
): Cable[] {
  const same = (other: Tile) => other.q === tile.q && other.r === tile.r;
  if (turbines.some(same) || pylons.some(same)) {
    return [];
  }
  const cables =
    kind === "turbine"
      ? getSeaCables([...turbines, tile], pylons)
      : getSeaCables(turbines, [...pylons, tile]);
  return cables.filter(({ from, to }) => from === tile || to === tile);
}

// The points of a sea cable: a straight line from tile center to tile center,
// just below the water surface and on the surface of the land along the beach.
// `raised` keeps it above the water everywhere (the preview).
export function getSeaCablePoints(
  cable: Cable,
  isSea: (tile: Tile) => boolean,
  raised = false,
): Point[] {
  const a = hexToPixel(cable.from.q, cable.from.r);
  const b = hexToPixel(cable.to.q, cable.to.r);
  return Array.from({ length: SEA_CABLE_SEGMENTS + 1 }, (_, i) => {
    const t = i / SEA_CABLE_SEGMENTS;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    return [
      x,
      !raised && isSea(pixelToHex({ x, z })) ? SEA_CABLE_Y : CABLE_RADIUS,
      z,
    ];
  });
}
