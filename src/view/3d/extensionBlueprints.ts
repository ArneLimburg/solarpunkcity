import type { PlacedBuilding } from "../../engine/board";
import { hexToPixel, tileKey } from "../../engine/hexGeometry";
import { getFieldCenters } from "./fieldSolar";
import type { ExtensionType } from "../../engine/extensions";
import type { FarmType } from "./farms";

// the blueprint of an extension under construction that changes the look of
// its building: the panels over one field of a farm or what the large basin
// adds to a pumped storage plant
export type ExtensionBlueprint = {
  // the host building (center tile, "q,r")
  host: string;
  extension: ExtensionType;
  // the field index of field solar, 0 for the others
  tile: number;
  type: FarmType | "PumpedStorage";
  skin: "field" | "basin";
  center: { x: number; z: number };
  // how far the site is (0 to 100)
  percent: number;
};

// The blueprints of the extension sites that change the look of their building:
// the panels over the field of a site of field solar (on the tile of that
// field) and what the large basin adds to the pumped storage plant (on its
// center tile). Other extensions have no blueprint. getPercent tells how far a
// site is. Pure; the models of farms and pumped storage plants are not turned.
export function getExtensionBlueprints(
  sites: readonly PlacedBuilding[],
  getPercent: (site: PlacedBuilding) => number,
  hexSize: number,
): ExtensionBlueprint[] {
  const blueprints: ExtensionBlueprint[] = [];
  for (const site of sites) {
    const host = site.host!;
    const type = host.building.type;
    const origin = hexToPixel(host.center.q, host.center.r);
    const common = {
      host: tileKey(host.center),
      extension: site.extension!,
      percent: getPercent(site),
    };
    if (site.extension === "FieldSolar") {
      const field = getFieldCenters(type as FarmType, hexSize)[site.tile!];
      blueprints.push({
        ...common,
        tile: site.tile!,
        type: type as FarmType,
        skin: "field",
        center: { x: origin.x + field.x, z: origin.z + field.z },
      });
    } else if (site.extension === "LargeBasin") {
      blueprints.push({
        ...common,
        tile: 0,
        type: "PumpedStorage",
        skin: "basin",
        center: origin,
      });
    }
  }
  return blueprints;
}
