import { expect, test } from "vitest";
import { BuildingDefinition } from "../../../src/engine/gameDefinitions";
import {
  getPlaceNameKey,
  getStaffingKind,
} from "../../../src/view/ui/staffingFormat";

const all = Object.values(BuildingDefinition);

test("a type with a place shows its place", () => {
  expect(getStaffingKind(BuildingDefinition.Mine, false)).toEqual({
    kind: "order",
    type: "Mine",
  });
  expect(getStaffingKind(BuildingDefinition.LargeSchool, false)).toEqual({
    kind: "order",
    type: "LargeSchool",
  });
});

test("a construction site shows the place of all construction sites", () => {
  expect(getStaffingKind(BuildingDefinition.Mine, true)).toEqual({
    kind: "order",
    type: "Construction",
  });
});

test("wells and waterworks are staffed before the first water consumer", () => {
  for (const type of ["Well", "Waterworks"] as const) {
    expect(getStaffingKind(BuildingDefinition[type], false)).toEqual({
      kind: "water",
    });
  }
});

test("buildings that are always staffed first show one line", () => {
  for (const type of ["HydrogenPowerPlant", "Supermarket"] as const) {
    expect(getStaffingKind(BuildingDefinition[type], false)).toEqual({
      kind: "always",
    });
  }
  const food = all.find((b) => b.produces.food > 0 && b.consumes.labor > 0)!;
  expect(getStaffingKind(food, false)).toEqual({ kind: "always" });
  const storage = all.find(
    (b) => b.energyStorage && b.consumes.labor > 0 && !b.produces.food,
  )!;
  expect(getStaffingKind(storage, false)).toEqual({ kind: "always" });
});

test("buildings without workers show nothing", () => {
  const apartment = all.find((b) => b.resident > 0 && b.consumes.labor === 0)!;
  expect(getStaffingKind(apartment, false)).toEqual({ kind: "none" });
});

test("place names", () => {
  expect(getPlaceNameKey("School")).toBe("staffing.schools");
  expect(getPlaceNameKey("Construction")).toBe("staffing.sites");
  expect(getPlaceNameKey("Sawmill")).toBe("building.Sawmill.name");
});
