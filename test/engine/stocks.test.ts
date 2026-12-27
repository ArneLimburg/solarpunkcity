import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../src/engine/board";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import {
  addToStocks,
  getStock,
  getStorages,
  getTotalStock,
  relocateStock,
  takeFromStocks,
  trimStocks,
} from "../../src/engine/stocks";

function storage(q: number, sequence: number, wood = 0): PlacedBuilding {
  return {
    building: BuildingDefinition.WoodStorage,
    center: { q, r: 0 },
    sequence,
    ...(wood > 0 && { stock: { wood, planks: 0 } }),
  };
}

test("only buildings with a storage for the material are storages", () => {
  const house = {
    building: BuildingDefinition.WoodenHouse,
    center: { q: 0, r: 0 },
    sequence: 0,
  };
  const late = storage(5, 2);
  const early = storage(1, 1);
  expect(getStorages([house, late, early], "wood")).toEqual([early, late]);
  expect(getStorages([house, late, early], "planks")).toEqual([]);
});

test("the producer fills first, then the others in placement order", () => {
  const [a, b, c] = [storage(1, 1), storage(2, 2), storage(3, 3)];
  expect(addToStocks([a, b, c], "wood", 120, c)).toBe(0);
  expect([a, b, c].map((s) => getStock(s, "wood"))).toEqual([20, 0, 100]);
  expect(getStock(a, "planks")).toBe(0);
});

test("what fits nowhere is returned", () => {
  const a = storage(1, 1, 90);
  expect(addToStocks([a], "wood", 30)).toBe(20);
  expect(getTotalStock([a], "wood")).toBe(100);
});

test("a consumer takes from the nearest storage, ties in placement order", () => {
  const near = storage(2, 2, 10);
  const far = storage(8, 1, 50);
  const tie = storage(-2, 3, 10);
  expect(takeFromStocks([far, near, tie], "wood", 15, { q: 0, r: 0 })).toBe(15);
  expect(getStock(near, "wood")).toBe(0);
  expect(getStock(tie, "wood")).toBe(5);
  expect(getStock(far, "wood")).toBe(50);
  expect(takeFromStocks([far, near, tie], "wood", 100, { q: 0, r: 0 })).toBe(
    55,
  );
  expect(getTotalStock([far, near, tie], "wood")).toBe(0);
});

test("relocating fills the free space of the others and returns the rest", () => {
  const gone = storage(1, 1, 80);
  const other = storage(2, 2, 60);
  expect(relocateStock([gone], [other], "wood")).toBe(40);
  expect(getStock(other, "wood")).toBe(100);
  expect(getStock(gone, "wood")).toBe(0);
});

test("trimming removes the excess nearest to the place", () => {
  const near = storage(1, 1, 30);
  const far = storage(9, 2, 30);
  trimStocks([near, far], "wood", 40, { q: 0, r: 0 });
  expect(getStock(near, "wood")).toBe(10);
  expect(getStock(far, "wood")).toBe(30);
  trimStocks([near, far], "wood", 100, { q: 0, r: 0 });
  expect(getTotalStock([near, far], "wood")).toBe(40);
});
