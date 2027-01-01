import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../../src/engine/board";
import type { ExtensionType } from "../../../src/engine/extensions";
import type { BuildingType } from "../../../src/engine/gameDefinitions";
import { hexToPixel } from "../../../src/engine/hexGeometry";
import { getExtensionBlueprints } from "../../../src/view/3d/extensionBlueprints";
import { getFieldCenters } from "../../../src/view/3d/fieldSolar";

const host = (type: BuildingType, q: number, r: number) =>
  ({ center: { q, r }, building: { type } }) as unknown as PlacedBuilding;
const site = (
  hostBuilding: PlacedBuilding,
  extension: ExtensionType,
  tile?: number,
  percent = 0,
) =>
  ({
    host: hostBuilding,
    extension,
    tile,
    percent,
  }) as unknown as PlacedBuilding & { percent: number };

const percentOf = (placed: PlacedBuilding) =>
  (placed as unknown as { percent: number }).percent;

test.each(["Farm", "AgroIndustrial"] as const)(
  "the fields of a %s have independent blueprints on their own tile",
  (type) => {
    const farm = host(type, 6, -2);
    const blueprints = getExtensionBlueprints(
      [site(farm, "FieldSolar", 1, 30), site(farm, "FieldSolar", 4, 80)],
      percentOf,
      1,
    );
    const origin = hexToPixel(6, -2);
    const fields = getFieldCenters(type, 1);
    expect(blueprints).toEqual([
      {
        host: "6,-2",
        extension: "FieldSolar",
        tile: 1,
        type,
        skin: "field",
        center: { x: origin.x + fields[1].x, z: origin.z + fields[1].z },
        percent: 30,
      },
      {
        host: "6,-2",
        extension: "FieldSolar",
        tile: 4,
        type,
        skin: "field",
        center: { x: origin.x + fields[4].x, z: origin.z + fields[4].z },
        percent: 80,
      },
    ]);
  },
);

test("the large basin has one blueprint on the center tile of the plant", () => {
  const plant = host("PumpedStorage", 12, -32);
  expect(
    getExtensionBlueprints([site(plant, "LargeBasin", 0, 40)], percentOf, 1),
  ).toEqual([
    {
      host: "12,-32",
      extension: "LargeBasin",
      tile: 0,
      type: "PumpedStorage",
      skin: "basin",
      center: hexToPixel(12, -32),
      percent: 40,
    },
  ]);
});

test("other extensions have no blueprint", () => {
  const tower = host("HighRise", 0, 0);
  expect(
    getExtensionBlueprints(
      [site(tower, "Club", 2), site(tower, "ExtraFloors")],
      percentOf,
      1,
    ),
  ).toEqual([]);
});
