import { expect, test } from "vitest";
import {
  resourceIcons,
  stockResources,
} from "../../../src/view/ui/resourceIcons";
import { emptyResources } from "../../../src/engine/resources";

test("every resource has an icon", () => {
  expect(Object.keys(resourceIcons).sort()).toEqual(
    Object.keys(emptyResources).sort(),
  );
  expect(resourceIcons.water).toBe("water_drop");
  expect(resourceIcons.energy).toBe("electric_bolt");
});

test("energy is not a stock", () => {
  expect(stockResources).not.toContain("energy");
});

test("stock resources have icons", () => {
  for (const name of stockResources) {
    expect(resourceIcons[name]).toBeTruthy();
  }
});
