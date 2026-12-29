import { describe, expect, test } from "vitest";
import {
  chipClassName,
  formatEcology,
  formatEnergy,
  formatMissing,
  formatMissingNamed,
  getFarmLimitKey,
  nonZeroResources,
  planksPerBuilderWeek,
  unaffordableCosts,
  woodPerBuilderWeek,
} from "../../../src/view/ui/buildingDetails";
import { BuildingDefinition } from "../../../src/engine/gameDefinitions";
import { emptyResources } from "../../../src/engine/resources";
import en from "../../../src/view/ui/locales/en.json";
import de from "../../../src/view/ui/locales/de.json";

test("nonZeroResources lists only non-zero values", () => {
  expect(nonZeroResources(emptyResources)).toEqual([]);
  expect(nonZeroResources({ ...emptyResources, wood: 4, labor: 2 })).toEqual([
    ["labor", 2],
    ["wood", 4],
  ]);
});

test("getFarmLimitKey names the limit of a vertical farm or that it is not needed", () => {
  expect(getFarmLimitKey({ farmLimit: "energy" })).toBe(
    "buildingInfo.farmLimitEnergy",
  );
  expect(getFarmLimitKey({ farmLimit: "water" })).toBe(
    "buildingInfo.farmLimitWater",
  );
  expect(getFarmLimitKey({ farmLimit: "workers" })).toBe(
    "buildingInfo.farmLimitWorkers",
  );
  expect(getFarmLimitKey({ status: "not-needed" })).toBe(
    "buildingInfo.farmNotNeeded",
  );
  expect(getFarmLimitKey({})).toBeUndefined();
});

test("the texts of the limits are translated", () => {
  for (const locale of [en, de]) {
    expect(locale.buildingInfo.farmLimitEnergy).toMatch(/\S/);
    expect(locale.buildingInfo.farmLimitWater).toMatch(/\S/);
    expect(locale.buildingInfo.farmLimitWorkers).toMatch(/\S/);
    expect(locale.buildingInfo.farmNotNeeded).toMatch(/\S/);
  }
});

test("formatEcology adds a sign", () => {
  expect(formatEcology(0.5)).toBe("+0.5");
  expect(formatEcology(-5)).toBe("−5");
  expect(formatEcology(0)).toBe("0");
});

test("chipClassName marks errors", () => {
  expect(chipClassName(true)).toBe("chip no-margin error");
  expect(chipClassName(false)).toBe("chip no-margin");
  expect(chipClassName(undefined)).toBe("chip no-margin");
});

test("formatEnergy shows three decimals", () => {
  expect(formatEnergy(0.335)).toBe("0.335");
  expect(formatEnergy(0)).toBe("0.000");
  expect(formatEnergy(0.05)).toBe("0.050");
});

test("unaffordableCosts accounts for the best-case recycling", () => {
  const wood = (amount: number) => ({ ...emptyResources, wood: amount });
  // a building without construction work is paid in full when placed
  const storage = BuildingDefinition.WoodStorage;
  // the sawmill recycles the most wood: 7 per tile
  storage.cost = { ...emptyResources, wood: 8 };
  expect([...unaffordableCosts("WoodStorage", wood(0))]).toEqual(["wood"]);
  expect(unaffordableCosts("WoodStorage", wood(1)).size).toBe(0);
  storage.cost = { ...emptyResources, wood: 65 };
  expect([...unaffordableCosts("WoodStorage", wood(57))]).toEqual(["wood"]);
  expect(unaffordableCosts("WoodStorage", wood(58)).size).toBe(0);
});

test("unaffordableCosts never reports the materials of a construction site", () => {
  for (const type of [
    "Farm",
    "AgroIndustrial",
    "HydrogenStorage",
    "PumpedStorage",
    "AppartmentBuilding",
    "Sawmill",
  ] as const) {
    expect(unaffordableCosts(type, emptyResources).size).toBe(0);
  }
});

test("planksPerBuilderWeek is the plank cost per work", () => {
  expect(planksPerBuilderWeek("AppartmentBuilding")).toBeCloseTo(6 / 240);
  expect(planksPerBuilderWeek("AgroIndustrial")).toBeCloseTo(40 / 520);
  expect(planksPerBuilderWeek("Farm")).toBeCloseTo(12 / 156);
  expect(planksPerBuilderWeek("WoodStorage")).toBe(0);
});

test("woodPerBuilderWeek is the wood cost per work", () => {
  expect(woodPerBuilderWeek("Sawmill")).toBeCloseTo(15 / 52);
  expect(woodPerBuilderWeek("Farm")).toBe(0);
  expect(woodPerBuilderWeek("WoodStorage")).toBe(0);
});

test("formatMissingNamed names the resources with the translation", () => {
  expect(
    formatMissingNamed([{ resource: "wood", amount: 5 }], (key) => `t(${key})`),
  ).toBe("5 t(demolish.resources.wood)");
});

describe("formatMissing", () => {
  const name = (resource: string) => `<${resource}>`;

  test("names one entry", () => {
    expect(formatMissing([{ resource: "wood", amount: 5 }], name)).toBe(
      "5 <wood>",
    );
  });

  test("lists several entries in the given order", () => {
    expect(
      formatMissing(
        [
          { resource: "wood", amount: 5 },
          { resource: "energy", amount: 2 },
        ],
        name,
      ),
    ).toBe("5 <wood>, 2 <energy>");
  });

  test("rounds up to one decimal, so that nothing shows as 0", () => {
    expect(
      formatMissing(
        [
          { resource: "water", amount: 10.81 },
          { resource: "energy", amount: 0.001 },
          { resource: "wood", amount: 2.3 },
        ],
        name,
      ),
    ).toBe("10.9 <water>, 0.1 <energy>, 2.3 <wood>");
  });

  test("leaves out entries of 0 and returns undefined for an empty list", () => {
    expect(
      formatMissing(
        [
          { resource: "wood", amount: 0 },
          { resource: "steel", amount: 4 },
        ],
        name,
      ),
    ).toBe("4 <steel>");
    expect(
      formatMissing([{ resource: "wood", amount: 0 }], name),
    ).toBeUndefined();
    expect(formatMissing([], name)).toBeUndefined();
    expect(formatMissing(undefined, name)).toBeUndefined();
  });
});

test("unaffordableCosts never reports the construction work", () => {
  expect(unaffordableCosts("Farm", { ...emptyResources, wood: 100 }).size).toBe(
    0,
  );
});
