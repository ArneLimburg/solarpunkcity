import type { PlacedBuilding } from "../../engine/board";
import { getPlacedFootprint } from "../../engine/board";
import { isGroundFloorExtension } from "../../engine/extensions";
import { HEX_SIZE, hexToPixel, tileKey } from "../../engine/hexGeometry";
import { part, rotateY, type FarmPart } from "./farms";
import { getHighRiseFrontPlacement } from "./highRise";
import {
  getResidentialTowerRotation,
  getTowerFrontPlacement,
} from "./residentialTower";

// How far the boards stand in front of the outer wall (hexSize 1): outside
// the walls and the balconies, inside the tile, in front of the visitor spots.
const BOARD_GAP = 0.14;
// the outer wall of the ground floor of the apartment building (hexSize 1)
const APARTMENT_WALL = 0.4;

// Barrier boards: two red-and-white striped boards on two posts, the same for
// every facility and every house, built once relative to the outer face of a
// wall (+Z outwards, hexSize 1 scaled by hexSize). 8 boxes, 96 triangles.
export function getBarrierLayout(hexSize: number): FarmPart[] {
  const boardHeight = 0.07;
  const segment = 0.2;
  const parts: FarmPart[] = [
    part("box", "white", [-0.31, 0.13, BOARD_GAP], [0.03, 0.26, 0.03]),
    part("box", "white", [0.31, 0.13, BOARD_GAP], [0.03, 0.26, 0.03]),
  ];
  [0.1, 0.2].forEach((y, row) => {
    [-1, 0, 1].forEach((index) => {
      parts.push(
        part(
          "box",
          (index + row) % 2 === 0 ? "awning" : "white",
          [index * segment, y, BOARD_GAP + 0.02],
          [segment, boardHeight, 0.02],
        ),
      );
    });
  });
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

// a set of boards on the map
export type BarrierPlacement = {
  // unique per order: host tile, extension and wing
  key: string;
  // the host house ("q,r")
  host: string;
  extension: string;
  // the wing (0 for the apartment building)
  tile: number;
  // the point on the outer face of the wing and the turn of "outwards"
  x: number;
  z: number;
  angle: number;
};

// the point on the outer face of the wing of a facility in the world and the
// turn that puts "outwards" on it
export function getFacePlacement(host: PlacedBuilding, tile: number) {
  const middle = hexToPixel(host.center.q, host.center.r);
  const type = host.building.type;
  if (type === "ResidentialTower") {
    // the model stands on the corner shared by its three tiles
    const points = getPlacedFootprint(host).map((t) => hexToPixel(t.q, t.r));
    const corner = {
      x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
      z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
    };
    const rotation = getResidentialTowerRotation(host.orientation);
    const { x, z, angle } = getTowerFrontPlacement(tile);
    const moved = rotateY({ x, z }, rotation);
    return {
      x: corner.x + moved.x,
      z: corner.z + moved.z,
      angle: rotation + angle,
    };
  }
  if (type === "AppartmentBuilding") {
    return { x: middle.x, z: middle.z + APARTMENT_WALL * HEX_SIZE, angle: 0 };
  }
  const { x, z, angle } = getHighRiseFrontPlacement(tile);
  return { x: middle.x + x * HEX_SIZE, z: middle.z + z * HEX_SIZE, angle };
}

// The boards of the ground-floor facilities under construction: one set per
// site, in front of the wing it is built in, on the side where its front will
// appear. Other extension sites have none. Pure.
export function getBarrierPlacements(
  sites: readonly PlacedBuilding[],
): BarrierPlacement[] {
  return sites
    .filter((site) => isGroundFloorExtension(site.extension!))
    .map((site) => {
      const host = site.host!;
      const tile = site.tile!;
      return {
        key: `${tileKey(host.center)}/${site.extension}/${tile}`,
        host: tileKey(host.center),
        extension: site.extension!,
        tile,
        ...getFacePlacement(host, tile),
      };
    });
}
