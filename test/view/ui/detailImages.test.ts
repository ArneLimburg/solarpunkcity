import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { getDetailImage } from "../../../src/view/ui/detailImages";
import type { BuildingType } from "../../../src/engine/gameDefinitions";

const withImage: BuildingType[] = [
  "OrganicHomestead",
  "Farm",
  "AgroIndustrial",
  "WoodenHouse",
  "AppartmentBuilding",
  "WoodStorage",
  "Supermarket",
  "Sawmill",
  "SolarField",
  "WindTurbine",
  "HydroPowerPlant",
  "CommunityGarden",
  "SettlersCamp",
  "Forest",
  "River",
  "Pylon",
];

test("getDetailImage returns an existing file for the 16 illustrated types", () => {
  for (const type of withImage) {
    const path = getDetailImage(type);
    expect(path).toMatch(/^details\/[a-z-]+\.(png|svg)$/);
    expect(existsSync(`public/${path}`)).toBe(true);
  }
  expect(new Set(withImage.map(getDetailImage)).size).toBe(16);
});

test("getDetailImage returns undefined for the woodcutter", () => {
  expect(getDetailImage("Woodcutter")).toBeUndefined();
});
