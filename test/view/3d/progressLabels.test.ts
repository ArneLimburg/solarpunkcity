import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../../src/engine/board";
import type { ExtensionType } from "../../../src/engine/extensions";
import type { BuildingType } from "../../../src/engine/gameDefinitions";
import { HEX_SIZE, hexToPixel } from "../../../src/engine/hexGeometry";
import { getBarrierPlacements } from "../../../src/view/3d/barriers";
import { getFieldCenters } from "../../../src/view/3d/fieldSolar";
import {
  getConstructionLabel,
  getExtensionLabels,
} from "../../../src/view/3d/progressLabels";

const host = (type: BuildingType, q: number, r: number) =>
  ({
    center: { q, r },
    building: { type },
    sequence: 1,
  }) as unknown as PlacedBuilding;
const site = (
  hostBuilding: PlacedBuilding,
  extension: ExtensionType,
  tile: number | undefined,
  percent: number,
) =>
  ({
    host: hostBuilding,
    extension,
    tile,
    percent,
  }) as unknown as PlacedBuilding;
const percentOf = (placed: PlacedBuilding) =>
  (placed as unknown as { percent: number }).percent;

test("a construction site has one label above its center", () => {
  const { x, z } = hexToPixel(4, -1);
  expect(getConstructionLabel({ q: 4, r: -1 }, 35)).toEqual({
    key: "4,-1",
    x,
    y: 2,
    z,
    percent: 35,
  });
});

test("the fields of a farm have their own labels above their field", () => {
  const farm = host("Farm", 6, -2);
  const other = host("Farm", 9, 0);
  const labels = getExtensionLabels(
    farm,
    [
      site(farm, "FieldSolar", 1, 30),
      site(other, "FieldSolar", 2, 99),
      site(farm, "FieldSolar", 4, 80),
    ],
    percentOf,
  );
  const origin = hexToPixel(6, -2);
  const fields = getFieldCenters("Farm", HEX_SIZE);
  expect(labels).toEqual([
    {
      key: "6,-2/FieldSolar/1",
      x: origin.x + fields[1].x,
      y: 2,
      z: origin.z + fields[1].z,
      percent: 30,
    },
    {
      key: "6,-2/FieldSolar/4",
      x: origin.x + fields[4].x,
      y: 2,
      z: origin.z + fields[4].z,
      percent: 80,
    },
  ]);
});

test("the large basin and the extra floors are labeled above the center", () => {
  const plant = host("PumpedStorage", 12, -32);
  const farm = host("VerticalFarm", 3, 3);
  expect(
    getExtensionLabels(
      plant,
      [site(plant, "LargeBasin", undefined, 40)],
      percentOf,
    ),
  ).toEqual([
    {
      key: "12,-32/LargeBasin/0",
      ...{ x: hexToPixel(12, -32).x, z: hexToPixel(12, -32).z },
      y: 2,
      percent: 40,
    },
  ]);
  const [floors] = getExtensionLabels(
    farm,
    [site(farm, "ExtraFloors", undefined, 10)],
    percentOf,
  );
  expect(floors).toMatchObject({ ...hexToPixel(3, 3), percent: 10 });
});

test("the facilities of a high-rise have labels in front of their wings", () => {
  const tower = host("HighRise", 3, -2);
  const sites = [site(tower, "Supermarket", 0, 20), site(tower, "Club", 4, 70)];
  const labels = getExtensionLabels(tower, sites, percentOf);
  expect(labels.map(({ percent }) => percent)).toEqual([20, 70]);
  expect(labels[0].key).not.toBe(labels[1].key);
  const middle = hexToPixel(3, -2);
  getBarrierPlacements(sites).forEach((face, index) => {
    // in front of the wall, further out than the face of the wing
    const distance = (point: { x: number; z: number }) =>
      Math.hypot(point.x - middle.x, point.z - middle.z);
    expect(
      Math.hypot(labels[index].x - face.x, labels[index].z - face.z),
    ).toBeCloseTo(0.35 * HEX_SIZE);
    expect(distance(labels[index])).toBeGreaterThan(distance(face));
  });
});

test("the label of the apartment building stands above the center", () => {
  const house = host("AppartmentBuilding", 1, 1);
  const [label] = getExtensionLabels(
    house,
    [site(house, "Supermarket", 0, 55)],
    percentOf,
  );
  expect(label).toMatchObject({ ...hexToPixel(1, 1), y: 2, percent: 55 });
});
