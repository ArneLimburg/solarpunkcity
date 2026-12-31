import { expect, test } from "vitest";
import {
  INITIAL_ACHIEVED,
  getMenuRows,
  type Resource,
} from "../../src/engine/achievements";
import {
  BuildMenuCategories,
  BuildingTypes,
  type BuildingType,
} from "../../src/engine/gameDefinitions";
import {
  MENU_ORDER,
  getCategoryOrder,
  sortByMenuOrder,
} from "../../src/engine/menuOrder";

const start = new Set<Resource>(INITIAL_ACHIEVED);

test("every building type of a menu category is in the fixed order exactly once", () => {
  for (const { name } of BuildMenuCategories) {
    const inCategory = (Object.keys(BuildingTypes) as BuildingType[])
      .filter((type) => BuildingTypes[type].category === name)
      .sort();
    expect([...(MENU_ORDER[name] ?? [])].sort()).toEqual(inCategory);
  }
});

test("unlocked rows come first, each group in the fixed order", () => {
  const rows = getMenuRows("MATERIALS", start, false);
  expect(rows.slice(0, 2)).toEqual(["Woodcutter", "WoodStorage"]);
  expect(rows.slice(2)).toEqual([
    "Sawmill",
    "Quarry",
    "ConcretePlant",
    "Mine",
    "Steelworks",
    "RecyclingYard",
  ]);
  const withPlanks = new Set<Resource>([...start, "energy", "planks"]);
  expect(getMenuRows("MATERIALS", withPlanks, false).slice(0, 5)).toEqual([
    "Woodcutter",
    "WoodStorage",
    "Sawmill",
    "Quarry",
    "Mine",
  ]);
});

test("a building that is only too expensive stays among the unlocked ones", () => {
  // cost is not part of the lock: the wooden house is unlocked without any wood
  expect(getMenuRows("RESIDENTIAL", start, false)[0]).toBe("WoodenHouse");
});

test("the stadium without audience is among the locked ones", () => {
  const all = new Set<Resource>([
    ...start,
    "energy",
    "planks",
    "concrete",
    "steel",
  ]);
  const without = getMenuRows("SPORTS", all, false);
  expect(without[without.length - 1]).toBe("Stadium");
  expect(getMenuRows("SPORTS", all, true).slice(-1)).toEqual(["Stadium"]);
  expect(without.indexOf("Stadium")).toBeGreaterThanOrEqual(0);
});

test("the menu lists Track under Mobility but not RailBridge", () => {
  const rows = getMenuRows("MOBILITY", start, true);
  expect(rows).toContain("Track");
  expect(rows).not.toContain("RailBridge");
});

test("types missing in the order go to the end of their category", () => {
  expect(getCategoryOrder("MOBILITY", {})).toHaveLength(5);
  expect(getCategoryOrder("MOBILITY", { MOBILITY: ["Bridge"] })[0]).toBe(
    "Bridge",
  );
  expect(
    getMenuRows("SPORTS", new Set(), true, { SPORTS: ["Playground"] })[0],
  ).toBe("Playground");
});

test("sortByMenuOrder sorts category by category", () => {
  expect(sortByMenuOrder(["Bridge", "Pylon", "Farm", "Sawmill"])).toEqual([
    "Farm",
    "Sawmill",
    "Pylon",
    "Bridge",
  ]);
});
