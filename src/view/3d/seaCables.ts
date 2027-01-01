import {
  PYLON_REACH,
  SEA_CABLE_LAND_REACH,
  SEA_CABLE_REACH,
} from "../../engine/powerNetwork";
import { WATER_DEPTH, hexDistance, hexToPixel } from "../../engine/hexGeometry";
import { getSeaFraction } from "../../engine/sea";
import type { Cable, Point } from "./cables";
import { PYLON_ARM_Y } from "./pylon";

type Tile = { q: number; r: number };

// a cable to a pylon says which end the pylon is
export type SeaCable = Cable & { pylon?: "from" | "to" };

// radius of a sea cable and the pieces it is cut into (the shoreline is
// resolved by an extra point on each side)
export const SEA_CABLE_RADIUS = 0.04;
export const SEA_CABLE_PIECES = 96;
// y (from the top of the tiles) of the center in the water (its top just
// above the surface) and on land (it lies on the ground)
const SEA_CABLE_WATER_Y = -WATER_DEPTH + 0.005;
const SEA_CABLE_LAND_Y = SEA_CABLE_RADIUS;
// the cable leaves the ground this far before the mast and rises to the arm
const SEA_CABLE_RISE = 0.5;
// distance of the points on both sides of the shoreline from it
const SEA_CABLE_SEAM = 0.005;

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
export function getSeaCables(turbines: Tile[], pylons: Tile[]): SeaCable[] {
  const nodes: Node[] = [
    ...turbines.map((tile) => ({ tile, kind: "turbine" as const })),
    ...pylons.map((tile) => ({ tile, kind: "pylon" as const })),
  ];
  const cables: SeaCable[] = [];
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
        const cable: SeaCable = { from: from.tile, to: to.tile };
        // the turbines come first, so a pylon is always the end
        if (to.kind === "pylon") {
          cable.pylon = "to";
        }
        cables.push(cable);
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
): SeaCable[] {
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

// RGB of a sea cable in the water (shining through) and on land
const WATER_COLOR: [number, number, number] = [0.02, 0.2, 0.34];
const LAND_COLOR: [number, number, number] = [0.12, 0.12, 0.14];

// the color of a point of a sea cable: water below the surface of the tiles
export const getSeaCableColor = (point: Point) =>
  point[1] < 0 ? WATER_COLOR : LAND_COLOR;

// The points of a sea cable: a straight line from tile center to tile center,
// at the water surface in the drawn sea and on the ground on land, with a
// point on each side of the shoreline. A cable to a pylon rises to the cross
// arm over the last SEA_CABLE_RISE. `raised` keeps it above the water
// everywhere (the preview).
export function getSeaCablePoints(
  cable: SeaCable,
  edgeExtension = 0,
  raised = false,
): Point[] {
  const a = hexToPixel(cable.from.q, cable.from.r);
  const b = hexToPixel(cable.to.q, cable.to.r);
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const at = (t: number) => ({
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
  });
  const isWater = (t: number) => {
    const { x, z } = at(t);
    return !raised && getSeaFraction(x, z, edgeExtension) <= 1;
  };
  const rise = Math.min(SEA_CABLE_RISE / length, 1);
  const base = Array.from({ length: SEA_CABLE_PIECES + 1 }, (_, i) => {
    return i / SEA_CABLE_PIECES;
  });
  if (cable.pylon) {
    base.push(cable.pylon === "to" ? 1 - rise : rise);
    base.sort((x, y) => x - y);
  }
  const seam = SEA_CABLE_SEAM / length;
  const ts = base.flatMap((t, i) => {
    if (i === 0 || isWater(base[i - 1]) === isWater(t)) {
      return [t];
    }
    // the shoreline lies between the two: bisect, then a point on each side
    const water = isWater(base[i - 1]);
    let [low, high] = [base[i - 1], t];
    for (let n = 0; n < 40; n++) {
      const middle = (low + high) / 2;
      if (isWater(middle) === water) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return [low - seam, high + seam, t].map((value) =>
      Math.min(Math.max(value, base[i - 1]), t),
    );
  });
  return ts.map((t): Point => {
    const { x, z } = at(t);
    const y = isWater(t) ? SEA_CABLE_WATER_Y : SEA_CABLE_LAND_Y;
    // the distance to the pylon at its end
    const distance = (cable.pylon === "to" ? 1 - t : t) * length;
    if (cable.pylon && distance < SEA_CABLE_RISE) {
      const share = 1 - distance / SEA_CABLE_RISE;
      return [
        x,
        SEA_CABLE_LAND_Y + (PYLON_ARM_Y - SEA_CABLE_LAND_Y) * share,
        z,
      ];
    }
    return [x, y, z];
  });
}
