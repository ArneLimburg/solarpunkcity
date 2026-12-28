import { TILE_TOP } from "../../engine/hexGeometry";
import { FLOOR_HEIGHT } from "./highRise";
import { SKYSCRAPER_SECTIONS } from "./skyscraper";

type Vec = { x: number; y: number; z: number };

// Building models are not pickable, so a tap on the upper part of a tall tower
// would pass it and hit the ground far behind. This resolves a pointer ray
// against the boxes of the tower sections instead: the index of the nearest
// tower (centers are the ground positions of the towers) or -1.
export function pickTower(origin: Vec, direction: Vec, centers: Vec[]): number {
  let best = -1;
  let bestDistance = Infinity;
  centers.forEach((center, index) => {
    for (const { from, to, width } of SKYSCRAPER_SECTIONS) {
      const half = width / 2;
      const min = {
        x: center.x - half,
        y: TILE_TOP + from * FLOOR_HEIGHT,
        z: center.z - half,
      };
      const max = {
        x: center.x + half,
        y: TILE_TOP + to * FLOOR_HEIGHT,
        z: center.z + half,
      };
      // slab method
      let near = 0;
      let far = Infinity;
      for (const axis of ["x", "y", "z"] as const) {
        if (direction[axis] === 0) {
          // parallel to the slab: inside it or never hits
          if (origin[axis] < min[axis] || origin[axis] > max[axis]) {
            far = -Infinity;
          }
          continue;
        }
        const a = (min[axis] - origin[axis]) / direction[axis];
        const b = (max[axis] - origin[axis]) / direction[axis];
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      if (near <= far && near < bestDistance) {
        bestDistance = near;
        best = index;
      }
    }
  });
  return best;
}
