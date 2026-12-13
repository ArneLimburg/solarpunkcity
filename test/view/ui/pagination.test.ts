import { expect, test } from "vitest";
import {
  clampPage,
  pageCount,
  pageSlice,
  PAGE_SIZE,
} from "../../../src/view/ui/pagination";

test("page count rounds up and is at least 1", () => {
  expect(PAGE_SIZE).toBe(6);
  expect(pageCount(0)).toBe(1);
  expect(pageCount(6)).toBe(1);
  expect(pageCount(7)).toBe(2);
  expect(pageCount(15)).toBe(3);
  expect(pageCount(10, 5)).toBe(2);
});

test("page is clamped to the last page", () => {
  expect(clampPage(0, 15)).toBe(1);
  expect(clampPage(2, 15)).toBe(2);
  expect(clampPage(5, 15)).toBe(3);
  expect(clampPage(3, 0)).toBe(1);
});

test("page slice returns the items of a page", () => {
  const items = Array.from({ length: 15 }, (_, i) => i);
  expect(pageSlice(items, 1)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(pageSlice(items, 3)).toEqual([12, 13, 14]);
  expect(pageSlice(items, 9)).toEqual([12, 13, 14]);
  expect(pageSlice([], 1)).toEqual([]);
  expect(pageSlice(items, 2, 4)).toEqual([4, 5, 6, 7]);
});
