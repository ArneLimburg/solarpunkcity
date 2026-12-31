import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import {
  placementReason,
  placementTitle,
} from "../../../src/view/ui/placementText";

// echoes the key and the options
const t = ((key: string, options?: Record<string, unknown>) =>
  options
    ? `${key}(${Object.entries(options)
        .map(([name, value]) => `${name}=${String(value)}`)
        .join(",")})`
    : key) as unknown as TFunction;

test("the title names the building", () => {
  expect(placementTitle(t, "Well")).toBe(
    "placement.title(building=building.Well.name)",
  );
});

test("every kind of obstacle has its text", () => {
  expect(
    placementReason(t, "Well", { kind: "area", area: "land", count: 7 }),
  ).toBe("placement.area.land(count=7)");
  expect(
    placementReason(t, "Mine", { kind: "area", area: "mountain", count: 1 }),
  ).toBe("placement.area.mountain(count=1)");
  expect(placementReason(t, "Well", { kind: "riverOnly" })).toBe(
    "buildingDetails.riverOnly",
  );
  expect(placementReason(t, "Bridge", { kind: "bridgeSite" })).toBe(
    "buildingDetails.bridgeSite",
  );
  expect(placementReason(t, "Mine", { kind: "mineSite", type: "Mine" })).toBe(
    "buildingDetails.mineSite",
  );
  expect(
    placementReason(t, "Quarry", { kind: "mineSite", type: "Quarry" }),
  ).toBe("buildingDetails.quarrySite");
  expect(placementReason(t, "Waterworks", { kind: "waterworksSite" })).toBe(
    "placement.waterworksSite",
  );
  expect(placementReason(t, "Well", { kind: "river" })).toBe("placement.river");
  expect(
    placementReason(t, "LargeWindTurbine", { kind: "distance", distance: 6 }),
  ).toBe(
    "placement.distance(distance=6,building=building.LargeWindTurbine.name)",
  );
  expect(
    placementReason(t, "SolarField", { kind: "extension", reason: "taken" }),
  ).toBe("placement.extension.taken");
});

test("the blocking buildings are listed, sites with the suffix", () => {
  expect(
    placementReason(t, "Well", {
      kind: "occupied",
      buildings: [
        { type: "Bridge", site: false },
        { type: "Mine", site: true },
      ],
    }),
  ).toBe(
    "placement.occupied(names=building.Bridge.name, building.Mine.name placement.siteSuffix)",
  );
});
