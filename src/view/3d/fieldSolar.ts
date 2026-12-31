import { FIELD_SOLAR_RING } from "../../engine/extensions";
import { part, ring, type FarmPart, type FarmType } from "./farms";
import { PANEL_TILT } from "./solarField";

// the field tiles that carry panels are known to the rules
export { FIELD_SOLAR_RING };

export const FIELD_PANEL_ROWS_Z = [-0.36, 0, 0.36];
const ROW_LENGTH = 1.2; // along X, stays within the hex
const PANEL_SLOPE = 0.22;
const PANEL_THICKNESS = 0.02;
// the crop rows are 0.08 high; the panels stay well above them
export const FIELD_PANEL_LOWER_EDGE = 0.2;
const POST_SIZE = 0.03;
const POST_X = [-0.5, 0.5];

// Panels over one field, relative to the center of its tile: rows of panels
// tilted like those of the solar field and facing the same direction on the
// whole map (the tile is not turned like its crop rows), on slim timber posts.
// The same for every field of every farm type. Pure and deterministic.
// hexSize is the side length of a hex; the parts are designed for 1.
export function getFieldPanelLayout(hexSize: number): FarmPart[] {
  const rise = PANEL_SLOPE * Math.sin(-PANEL_TILT);
  const panelY = FIELD_PANEL_LOWER_EDGE + rise / 2;
  const parts: FarmPart[] = [];
  for (const z of FIELD_PANEL_ROWS_Z) {
    parts.push(
      part(
        "box",
        "solar",
        [0, panelY, z],
        [ROW_LENGTH, PANEL_THICKNESS, PANEL_SLOPE],
        0,
        PANEL_TILT,
      ),
    );
    for (const x of POST_X) {
      parts.push(
        part("box", "wood", [x, panelY / 2, z], [POST_SIZE, panelY, POST_SIZE]),
      );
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

// The centers of the fields of a farm type relative to its center tile, by
// field index (empty for farm types without fields).
export function getFieldCenters(
  type: FarmType,
  hexSize: number,
): { x: number; z: number }[] {
  const distance = FIELD_SOLAR_RING[type];
  return distance === undefined
    ? []
    : ring(distance).map((tile) => ({
        x: tile.x * hexSize,
        z: tile.z * hexSize,
      }));
}

// Panels over all fields of a farm type, relative to its center tile: the
// panels of one field on every field center.
export function getFieldSolarLayout(
  type: FarmType,
  hexSize: number,
): FarmPart[] {
  const panels = getFieldPanelLayout(hexSize);
  return getFieldCenters(type, hexSize).flatMap((center) =>
    panels.map((p) => ({ ...p, x: p.x + center.x, z: p.z + center.z })),
  );
}
