import {
  getPlacedFootprint,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";

// the tile offsets (axial) of the wings of the ground floor of a high-rise and
// a skyscraper, by tile index: west, east, then the four diagonal ones (the
// order of the wings of the models in `highRise.ts`)
const HIGH_RISE_WINGS: readonly { dq: number; dr: number }[] = [
  { dq: -1, dr: 0 },
  { dq: 1, dr: 0 },
  { dq: 0, dr: -1 },
  { dq: -1, dr: 1 },
  { dq: 1, dr: -1 },
  { dq: 0, dr: 1 },
];

// the tile index of the wing on a tile of a house (the tile index of
// `PlacedBuilding.tile`): the outer tile of a high-rise or skyscraper, the tile
// of a residential tower. Undefined where no wing stands: on the center tile of
// a high-rise and everywhere on other buildings.
export function getWingIndex(
  host: PlacedBuilding,
  coords: HexCoordinates,
): number | undefined {
  const { type } = host.building;
  if (type === "HighRise" || type === "Skyscraper") {
    const index = HIGH_RISE_WINGS.findIndex(
      ({ dq, dr }) =>
        host.center.q + dq === coords.q && host.center.r + dr === coords.r,
    );
    return index < 0 ? undefined : index;
  }
  if (type === "ResidentialTower") {
    const index = getPlacedFootprint(host).findIndex(
      ({ q, r }) => q === coords.q && r === coords.r,
    );
    // the model of a triangle pointing up is turned by half a circle, which
    // swaps its first two tiles
    const swapped = host.orientation === "up" ? [1, 0, 2] : [0, 1, 2];
    return index < 0 ? undefined : swapped[index];
  }
  return undefined;
}
