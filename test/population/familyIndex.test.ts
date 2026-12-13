import { expect, test } from "vitest";
import { buildFamilyIndex } from "../../src/population/satisfaction";
import type { SatisfactionResident } from "../../src/population/satisfaction";

const resident = (
  id: number,
  stage: SatisfactionResident["stage"],
  parentIds: number[] = [],
): SatisfactionResident => ({
  id,
  parentIds,
  stage,
  schoolStatus: undefined,
  leisure: undefined,
  groceries: undefined,
});

test("the family index lists the minor children per parent in roster order", () => {
  const index = buildFamilyIndex([
    resident(1, "Adult"),
    resident(2, "Adult"),
    resident(5, "Child", [1, 2]),
    resident(4, "Child", [1, 1]),
    resident(6, "Adult", [1]),
  ]);
  expect(index.childrenOf.get(1)).toEqual([5, 4]);
  expect(index.childrenOf.get(2)).toEqual([5]);
  expect(index.childrenOf.has(3)).toBe(false);
});

test("the family index collects the retirees", () => {
  const index = buildFamilyIndex([
    resident(1, "Retired"),
    resident(2, "Adult"),
    resident(3, "Child", [1]),
  ]);
  expect([...index.retired]).toEqual([1]);
});
