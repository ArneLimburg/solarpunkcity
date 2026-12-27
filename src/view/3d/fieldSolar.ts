import { part, ring, type FarmPart, type FarmType } from "./farms";
import { PANEL_TILT } from "./solarField";

// the field tiles that carry panels: the 6 fields of the farm and the 12 fields
// of the outer ring of the agro-industrial farm (ring distance); other farm
// types have no fields to cover
export const FIELD_SOLAR_RING: Partial<Record<FarmType, number>> = {
  Farm: 1,
  AgroIndustrial: 2,
};

export const FIELD_PANEL_ROWS_Z = [-0.36, 0, 0.36];
const ROW_LENGTH = 1.2; // along X, stays within the hex
const PANEL_SLOPE = 0.22;
const PANEL_THICKNESS = 0.02;
// the crop rows are 0.08 high; the panels stay well above them
export const FIELD_PANEL_LOWER_EDGE = 0.2;
const POST_SIZE = 0.03;
const POST_X = [-0.5, 0.5];

// Panels over the fields of a farm type, relative to its center tile: rows of
// panels tilted like those of the solar field and facing the same direction on
// the whole map (the tile is not turned like its crop rows), on slim timber
// posts. Empty for farm types without fields. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getFieldSolarLayout(
  type: FarmType,
  hexSize: number,
): FarmPart[] {
  const distance = FIELD_SOLAR_RING[type];
  if (distance === undefined) {
    return [];
  }
  const rise = PANEL_SLOPE * Math.sin(-PANEL_TILT);
  const panelY = FIELD_PANEL_LOWER_EDGE + rise / 2;
  const parts: FarmPart[] = [];
  for (const tile of ring(distance)) {
    for (const z of FIELD_PANEL_ROWS_Z) {
      parts.push(
        part(
          "box",
          "solar",
          [tile.x, panelY, tile.z + z],
          [ROW_LENGTH, PANEL_THICKNESS, PANEL_SLOPE],
          0,
          PANEL_TILT,
        ),
      );
      for (const x of POST_X) {
        parts.push(
          part(
            "box",
            "wood",
            [tile.x + x, panelY / 2, tile.z + z],
            [POST_SIZE, panelY, POST_SIZE],
          ),
        );
      }
    }
  }
  return parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
