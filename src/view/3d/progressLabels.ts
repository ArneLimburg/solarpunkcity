import type { PlacedBuilding } from "../../engine/board";
import { isGroundFloorExtension } from "../../engine/extensions";
import { HEX_SIZE, hexToPixel, tileKey } from "../../engine/hexGeometry";
import { getFacePlacement } from "./barriers";
import { getFieldCenters } from "./fieldSolar";
import type { FarmType } from "./farms";

// a percentage label on the map: a world position and how far the site is
export type ProgressLabel = {
  // unique per site: center tile, extension and wing or field
  key: string;
  x: number;
  y: number;
  z: number;
  percent: number;
};

// the height of a label above the ground
const LABEL_HEIGHT = 2;
// how far in front of the wing of a ground-floor facility its label stands, so
// that the tower does not cover it (hexSize 1)
const FRONT_DISTANCE = 0.35;

// the label of a construction site of a building: above its center
export function getConstructionLabel(
  center: { q: number; r: number },
  percent: number,
): ProgressLabel {
  const { x, z } = hexToPixel(center.q, center.r);
  return { key: tileKey(center), x, y: LABEL_HEIGHT, z, percent };
}

// The labels of the extension sites of a selected building, one per site: above
// the field of field solar, above the center for the large basin, the extra
// floors and in the apartment building, in front of the wing for a
// ground-floor facility of the other houses. Sites of other buildings are left
// out. getPercent tells how far a site is. Pure.
export function getExtensionLabels(
  host: PlacedBuilding,
  sites: readonly PlacedBuilding[],
  getPercent: (site: PlacedBuilding) => number,
): ProgressLabel[] {
  const middle = hexToPixel(host.center.q, host.center.r);
  const type = host.building.type;
  return sites
    .filter((site) => site.host === host)
    .map((site) => {
      const extension = site.extension!;
      const tile = site.tile ?? 0;
      const common = {
        key: `${tileKey(host.center)}/${extension}/${tile}`,
        percent: getPercent(site),
        y: LABEL_HEIGHT,
      };
      if (extension === "FieldSolar") {
        const field = getFieldCenters(type as FarmType, HEX_SIZE)[tile];
        return { ...common, x: middle.x + field.x, z: middle.z + field.z };
      }
      if (!isGroundFloorExtension(extension) || type === "AppartmentBuilding") {
        return { ...common, x: middle.x, z: middle.z };
      }
      const { x, z, angle } = getFacePlacement(host, tile);
      return {
        ...common,
        x: x + Math.sin(angle) * FRONT_DISTANCE * HEX_SIZE,
        z: z + Math.cos(angle) * FRONT_DISTANCE * HEX_SIZE,
      };
    });
}
